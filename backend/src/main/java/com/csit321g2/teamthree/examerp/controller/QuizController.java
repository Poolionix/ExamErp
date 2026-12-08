package com.csit321g2.teamthree.examerp.controller;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.apache.tika.exception.TikaException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.csit321g2.teamthree.examerp.model.QuizGenerationLog;
import com.csit321g2.teamthree.examerp.model.StudyMaterial;
import com.csit321g2.teamthree.examerp.repository.QuizGenerationLogRepository;
import com.csit321g2.teamthree.examerp.service.MaterialExtractorService;
import com.csit321g2.teamthree.examerp.service.QuizGeneratorService;
import com.csit321g2.teamthree.examerp.service.QuizGeneratorService.QuizGenerationResult;
import com.csit321g2.teamthree.examerp.service.StudyMaterialService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

@RestController
@RequestMapping("/api/quiz")
public class QuizController {

    private static final Logger log = LoggerFactory.getLogger(QuizController.class);
    private static final TypeReference<LinkedHashMap<String, Object>> MAP_TYPE = new TypeReference<>() {};

    private final MaterialExtractorService extractorService;
    private final QuizGeneratorService quizGeneratorService;
    private final StudyMaterialService studyMaterialService;
    private final QuizGenerationLogRepository quizGenerationLogRepository;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public QuizController(
            MaterialExtractorService extractorService,
            QuizGeneratorService quizGeneratorService,
            StudyMaterialService studyMaterialService,
            QuizGenerationLogRepository quizGenerationLogRepository) {
        this.extractorService = extractorService;
        this.quizGeneratorService = quizGeneratorService;
        this.studyMaterialService = studyMaterialService;
        this.quizGenerationLogRepository = quizGenerationLogRepository;
    }

    @PostMapping("/generate-from-file")
    public ResponseEntity<?> generateFromFile(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "numQuestions", defaultValue = "5") int numQuestions,
            @RequestParam(value = "difficulty", defaultValue = "Medium") String difficulty) {
        try {
            if (file == null || file.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("message", "Please upload a file."));
            }

            String fileName = file.getOriginalFilename();
            boolean isPdf = isPdfFile(fileName, file.getContentType());
            String text = extractorService.extractText(file);

            if ((text == null || text.isBlank()) && !isPdf) {
                return ResponseEntity.badRequest()
                        .body(Map.of("message", "No readable text found in the uploaded file."));
            }

            byte[] pdfBytes = null;
            if (isPdf && (text == null || text.trim().length() < 40)) {
                pdfBytes = file.getBytes();
                log.info("PDF '{}' has {} extracted chars; attaching PDF inline_data for Gemini.",
                        fileName, text == null ? 0 : text.trim().length());
            }

            return ResponseEntity.ok(
                    buildQuizResponse(fileName, null, text, pdfBytes, clampQuestionCount(numQuestions), difficulty));
        } catch (IOException | TikaException | IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("message", "Quiz generation failed: " + e.getMessage()));
        }
    }

    @PostMapping("/generate-from-material/{id}")
    public ResponseEntity<?> generateFromMaterial(
            @PathVariable("id") Long id,
            @RequestParam(value = "numQuestions", defaultValue = "5") int numQuestions,
            @RequestParam(value = "difficulty", defaultValue = "Medium") String difficulty) {
        try {
            StudyMaterial material = studyMaterialService.getMaterialById(id);
            if (material == null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("message", "Study material not found."));
            }

            String text = material.getExtractedText();
            boolean isPdf = isPdfFile(material.getFileName(), material.getMimeType());
            byte[] pdfBytes = null;
            if (isPdf && (text == null || text.trim().length() < 40)
                    && material.getStoredFilePath() != null && !material.getStoredFilePath().isBlank()) {
                Path storedPath = Paths.get(material.getStoredFilePath()).toAbsolutePath().normalize();
                if (Files.exists(storedPath) && Files.isRegularFile(storedPath)) {
                    try {
                        pdfBytes = Files.readAllBytes(storedPath);
                        log.info("Stored PDF '{}' has {} extracted chars; attaching PDF inline_data for Gemini.",
                                material.getFileName(), text == null ? 0 : text.trim().length());
                    } catch (IOException ioEx) {
                        log.warn("Failed to read stored PDF '{}': {}", storedPath, ioEx.getMessage());
                    }
                }
            }

            if ((text == null || text.isBlank()) && (pdfBytes == null || pdfBytes.length == 0)) {
                return ResponseEntity.badRequest()
                        .body(Map.of("message", "No readable text found in this study material."));
            }

            return ResponseEntity.ok(
                    buildQuizResponse(material.getFileName(), material.getMaterialId(), text, pdfBytes, clampQuestionCount(numQuestions), difficulty));
        } catch (DataAccessException | IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("message", "Quiz generation failed: " + e.getMessage()));
        }
    }

    private boolean isPdfFile(String fileName, String contentType) {
        if (contentType != null && contentType.toLowerCase().contains("application/pdf")) {
            return true;
        }
        return fileName != null && fileName.trim().toLowerCase().endsWith(".pdf");
    }

    private int clampQuestionCount(int numQuestions) {
        return Math.min(Math.max(numQuestions, 1), 15);
    }

    private Map<String, Object> buildQuizResponse(
            String fileName,
            Long materialId,
            String text,
            byte[] pdfBytes,
            int safeCount,
            String difficulty) {
        ArrayNode validQuestions;
        boolean usedFallback;
        String fallbackReason = null;

        try {
            QuizGenerationResult result = pdfBytes != null
                    ? quizGeneratorService.generateQuizResultFromPdf(pdfBytes, text, safeCount, difficulty)
                    : quizGeneratorService.generateQuizResult(text, safeCount, difficulty);
            validQuestions = extractValidQuestions(result.quizJson(), safeCount);
            usedFallback = result.fallback();
            fallbackReason = result.fallbackReason();
        } catch (IllegalArgumentException | IllegalStateException ex) {
            fallbackReason = ex.getMessage();
            log.warn("Quiz service generation failed ({}), falling back to {}", fallbackReason, QuizGeneratorService.SOURCE_LOCAL_FALLBACK);
            validQuestions = objectMapper.createArrayNode();
            usedFallback = true;
        }

        if (validQuestions.isEmpty()) {
            if (fallbackReason == null || fallbackReason.isBlank()) {
                fallbackReason = "NO_VALID_QUESTIONS_AFTER_NORMALIZATION";
            }
            log.warn("No valid questions extracted for '{}'; generating {} [reason={}]",
                    fileName, QuizGeneratorService.SOURCE_LOCAL_FALLBACK, fallbackReason);
            JsonNode fallbackJson = quizGeneratorService.generateLocalFallbackQuiz(text, safeCount);
            validQuestions = extractValidQuestions(fallbackJson, safeCount);
            usedFallback = true;
        } else if (validQuestions.size() < safeCount) {
            JsonNode extraJson = quizGeneratorService.generateLocalFallbackQuiz(text, safeCount);
            ArrayNode extraQuestions = extractValidQuestions(extraJson, safeCount);
            int nextId = validQuestions.size() + 1;
            for (JsonNode extraItem : extraQuestions) {
                if (validQuestions.size() >= safeCount) {
                    break;
                }
                ObjectNode copy = extraItem.deepCopy();
                copy.put("id", nextId++);
                validQuestions.add(copy);
            }
        }

        String source = usedFallback ? QuizGeneratorService.SOURCE_LOCAL_FALLBACK : QuizGeneratorService.SOURCE_GEMINI;
        saveGenerationLog(fileName, materialId, source, difficulty, validQuestions);

        ObjectNode quizNode = objectMapper.createObjectNode();
        quizNode.set("questions", validQuestions);

        Map<String, Object> quizMap = objectMapper.convertValue(quizNode, MAP_TYPE);
        Map<String, Object> responseBody = new LinkedHashMap<>();
        responseBody.put("fileName", fileName);
        responseBody.put("difficulty", difficulty);
        responseBody.put("source", source);
        if (usedFallback && fallbackReason != null && !fallbackReason.isBlank()) {
            responseBody.put("fallbackReason", fallbackReason);
        }
        responseBody.put("quiz", quizMap);
        return responseBody;
    }

    private void saveGenerationLog(
            String fileName,
            Long materialId,
            String source,
            String difficulty,
            ArrayNode validQuestions) {
        try {
            int totalQuestions = validQuestions != null ? validQuestions.size() : 0;
            int groundedCount = 0;
            if (validQuestions != null) {
                for (JsonNode qNode : validQuestions) {
                    String quote = qNode.path("sourceQuote").asText("").trim();
                    if (!quote.isEmpty()) {
                        groundedCount++;
                    }
                }
            }
            if (groundedCount == 0 && totalQuestions > 0 && QuizGeneratorService.SOURCE_GEMINI.equalsIgnoreCase(source)) {
                groundedCount = totalQuestions;
            }
            QuizGenerationLog entry = new QuizGenerationLog();
            entry.setFileName(fileName == null || fileName.isBlank() ? "Uploaded file" : fileName);
            entry.setMaterialId(materialId);
            entry.setSource(source);
            entry.setDifficulty(difficulty);
            entry.setQuestionCount(totalQuestions);
            entry.setGroundedCount(groundedCount);
            quizGenerationLogRepository.save(entry);
        } catch (DataAccessException ex) {
            log.warn("Could not persist quiz generation log: {}", ex.getMessage());
        }
    }

    private ArrayNode extractValidQuestions(JsonNode node, int maxCount) {
        ArrayNode result = objectMapper.createArrayNode();
        if (node == null || !node.has("questions") || !node.path("questions").isArray()) {
            return result;
        }

        int idx = 1;
        for (JsonNode qNode : node.path("questions")) {
            if (result.size() >= maxCount) {
                break;
            }
            String qText = qNode.path("question").asText("").trim();
            String rawAnswer = qNode.path("answer").asText("").trim();
            if (qText.isEmpty() || rawAnswer.isEmpty()) {
                continue;
            }

            List<String> optionValues = new ArrayList<>();
            if (qNode.has("options") && qNode.path("options").isArray()) {
                for (JsonNode optNode : qNode.path("options")) {
                    String optVal = optNode.asText("").trim();
                    if (!optVal.isEmpty() && !containsIgnoreCase(optionValues, optVal)) {
                        optionValues.add(optVal);
                    }
                }
            }
            if (optionValues.size() < 2) {
                continue;
            }

            String resolvedAnswer = resolveMatchingOption(rawAnswer, optionValues);
            if (resolvedAnswer == null) {
                continue;
            }

            Collections.shuffle(optionValues);
            ArrayNode optsNode = objectMapper.createArrayNode();
            for (String optVal : optionValues) {
                optsNode.add(optVal);
            }

            ObjectNode item = objectMapper.createObjectNode();
            item.put("id", idx);
            item.put("question", qText);
            item.set("options", optsNode);
            item.put("answer", resolvedAnswer);
            item.put("explanation", qNode.path("explanation").asText(""));
            item.put("sourceQuote", qNode.path("sourceQuote").asText(""));
            result.add(item);
            idx++;
        }
        return result;
    }

    private boolean containsIgnoreCase(List<String> items, String candidate) {
        for (String item : items) {
            if (item.equalsIgnoreCase(candidate)) {
                return true;
            }
        }
        return false;
    }

    private String resolveMatchingOption(String rawAnswer, List<String> optionValues) {
        String cleanAnswer = rawAnswer.trim();
        for (String opt : optionValues) {
            if (opt.equalsIgnoreCase(cleanAnswer)) {
                return opt;
            }
        }

        String strippedAnswer = cleanAnswer.replaceFirst("^(?i)(option\\s+)?[A-F][\\).:\\-\\s]+", "").trim();
        if (!strippedAnswer.isEmpty()) {
            for (String opt : optionValues) {
                String strippedOpt = opt.replaceFirst("^(?i)(option\\s+)?[A-F][\\).:\\-\\s]+", "").trim();
                if (opt.equalsIgnoreCase(strippedAnswer) || strippedOpt.equalsIgnoreCase(strippedAnswer)) {
                    return opt;
                }
            }
        }

        String upper = cleanAnswer.toUpperCase();
        String letterOnly = upper.replaceFirst("^(OPTION\\s+)?([A-F])[\\).:\\-]?$", "$2");
        if (letterOnly.length() == 1) {
            int letterIndex = letterOnly.charAt(0) - 'A';
            if (letterIndex >= 0 && letterIndex < optionValues.size()) {
                return optionValues.get(letterIndex);
            }
        }

        return null;
    }
}