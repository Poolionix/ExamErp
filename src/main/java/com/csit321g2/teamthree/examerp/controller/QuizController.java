package com.csit321g2.teamthree.examerp.controller;

import java.io.IOException;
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

import com.csit321g2.teamthree.examerp.model.StudyMaterial;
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
    private final ObjectMapper objectMapper = new ObjectMapper();

    public QuizController(
            MaterialExtractorService extractorService,
            QuizGeneratorService quizGeneratorService,
            StudyMaterialService studyMaterialService) {
        this.extractorService = extractorService;
        this.quizGeneratorService = quizGeneratorService;
        this.studyMaterialService = studyMaterialService;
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

            String text = extractorService.extractText(file);
            if (text == null || text.isBlank()) {
                return ResponseEntity.badRequest()
                        .body(Map.of("message", "No readable text found in the uploaded file."));
            }

            return ResponseEntity.ok(
                    buildQuizResponse(file.getOriginalFilename(), text, clampQuestionCount(numQuestions), difficulty));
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
            if (text == null || text.isBlank()) {
                return ResponseEntity.badRequest()
                        .body(Map.of("message", "No readable text found in this study material."));
            }

            return ResponseEntity.ok(
                    buildQuizResponse(material.getFileName(), text, clampQuestionCount(numQuestions), difficulty));
        } catch (DataAccessException | IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("message", "Quiz generation failed: " + e.getMessage()));
        }
    }

    private int clampQuestionCount(int numQuestions) {
        return Math.min(Math.max(numQuestions, 1), 15);
    }

    private Map<String, Object> buildQuizResponse(String fileName, String text, int safeCount, String difficulty) {
        ArrayNode validQuestions;
        boolean usedFallback;
        

        try {
            QuizGenerationResult result = quizGeneratorService.generateQuizResult(text, safeCount, difficulty);
            validQuestions = extractValidQuestions(result.quizJson());
            usedFallback = result.fallback();
        } catch (IllegalArgumentException | IllegalStateException ex) {
            log.warn("Quiz service generation failed, falling back to local questions: {}", ex.getMessage());
            validQuestions = objectMapper.createArrayNode();
            usedFallback = true;
        }

        if (validQuestions.isEmpty()) {
            JsonNode fallbackJson = quizGeneratorService.generateLocalFallbackQuiz(text, safeCount);
            validQuestions = extractValidQuestions(fallbackJson);
            usedFallback = true;
        }

        ObjectNode quizNode = objectMapper.createObjectNode();
        quizNode.set("questions", validQuestions);

        Map<String, Object> quizMap = objectMapper.convertValue(quizNode, MAP_TYPE);
        Map<String, Object> responseBody = new LinkedHashMap<>();
        responseBody.put("fileName", fileName);
        responseBody.put("difficulty", difficulty);
        responseBody.put("source", usedFallback ? "fallback" : "gemini");
        responseBody.put("quiz", quizMap);
        return responseBody;
    }

    private ArrayNode extractValidQuestions(JsonNode node) {
        ArrayNode result = objectMapper.createArrayNode();
        if (node == null || !node.has("questions") || !node.path("questions").isArray()) {
            return result;
        }

        int idx = 1;
        for (JsonNode qNode : node.path("questions")) {
            String qText = qNode.path("question").asText("").trim();
            String answer = qNode.path("answer").asText("").trim();
            if (qText.isEmpty() || answer.isEmpty()) {
                continue;
            }

            List<String> optionValues = new ArrayList<>();
            if (qNode.has("options") && qNode.path("options").isArray()) {
                for (JsonNode optNode : qNode.path("options")) {
                    String optVal = optNode.asText("").trim();
                    if (!optVal.isEmpty() && !optionValues.contains(optVal)) {
                        optionValues.add(optVal);
                    }
                }
            }
            if (optionValues.size() < 2) {
                continue;
            }

            Collections.shuffle(optionValues);
            ArrayNode optsNode = objectMapper.createArrayNode();
            for (String optVal : optionValues) {
                optsNode.add(optVal);
            }

            ObjectNode item = objectMapper.createObjectNode();
            item.put("id", qNode.path("id").asInt(idx));
            item.put("question", qText);
            item.set("options", optsNode);
            item.put("answer", answer);
            item.put("explanation", qNode.path("explanation").asText(""));
            item.put("sourceQuote", qNode.path("sourceQuote").asText(""));
            result.add(item);
            idx++;
        }
        return result;
    }
}