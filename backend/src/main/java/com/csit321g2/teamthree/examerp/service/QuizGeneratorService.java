package com.csit321g2.teamthree.examerp.service;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletionService;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorCompletionService;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

@Service
public class QuizGeneratorService {

    public static final String SOURCE_GEMINI = "GEMINI";
    public static final String SOURCE_LOCAL_FALLBACK = "LOCAL_FALLBACK";

    public record QuizGenerationResult(JsonNode quizJson, boolean fallback, String source, String fallbackReason) {}

    private static final class MalformedGeminiResponseException extends RuntimeException {
        private static final long serialVersionUID = 1L;

        private MalformedGeminiResponseException(String message) {
            super(message);
        }

        private MalformedGeminiResponseException(String message, Throwable cause) {
            super(message, cause);
        }
    }

    private static final Logger log = LoggerFactory.getLogger(QuizGeneratorService.class);
    private static final int MAX_TEXT_LENGTH = 4500;
    private static final int MAX_PDF_INLINE_BYTES = 15 * 1024 * 1024;
    private static final Pattern WORD_PATTERN = Pattern.compile("[A-Za-z][A-Za-z0-9'-]{3,}");
    private static final Pattern WHITESPACE_PATTERN = Pattern.compile("\\s+");
    private static final Pattern SENTENCE_SPLIT_PATTERN = Pattern.compile("(?<=[.!?])\\s+");
    private static final Pattern MARKDOWN_FENCE_START = Pattern.compile("^```[a-zA-Z]*\\s*");
    private static final Pattern MARKDOWN_FENCE_END = Pattern.compile("\\s*```$");

    private static final List<String> DEFAULT_FREE_MODELS = List.of(
            "gemini-3.5-flash-lite",
            "gemini-flash-lite-latest",
            "gemini-flash-latest",
            "gemini-3.1-flash-lite-preview"
    );

    private static final Set<String> STOP_WORDS = Set.of(
            "this", "that", "with", "from", "have", "were", "been", "their", "there",
            "which", "would", "could", "should", "about", "after", "before", "into",
            "than", "then", "them", "they", "what", "when", "where", "while", "your",
            "also", "each", "some", "such", "only", "over", "very", "just", "more",
            "most", "many", "much", "both", "even", "made", "make", "used", "using"
    );

    private static final List<String> FALLBACK_TERMS = List.of(
            "Concept", "Definition", "Process", "Summary",
            "Analysis", "Principle", "Example", "Context"
    );

    private static final List<String> EXTRA_DISTRACTORS = List.of(
            "Alternative A", "Alternative B", "Alternative C"
    );

    private final RestClient restClient;
    private final ObjectMapper objectMapper;

    @Value("${gemini.api.key:}")
    private String apiKey;

    @Value("${gemini.model:gemini-3.5-flash-lite}")
    private String model;

    public QuizGeneratorService() {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(4));
        requestFactory.setReadTimeout(Duration.ofSeconds(14));
        this.restClient = RestClient.builder()
                .requestFactory(requestFactory)
                .build();
        this.objectMapper = new ObjectMapper();
    }

    public boolean isApiKeyConfigured() {
        return apiKey != null && !apiKey.isBlank();
    }

    public String getConfiguredModel() {
        return model == null || model.isBlank() ? "gemini-3.5-flash-lite" : model.trim();
    }

    public JsonNode generateQuizFromText(String extractedText, int numQuestions) {
        return generateQuizResult(extractedText, numQuestions, "Medium").quizJson();
    }

    public JsonNode generateQuizFromText(String extractedText, int numQuestions, String difficulty) {
        return generateQuizResult(extractedText, numQuestions, difficulty).quizJson();
    }

    public QuizGenerationResult generateQuizResult(String extractedText, int numQuestions, String difficulty) {
        return generateQuizResultInternal(extractedText, null, numQuestions, difficulty);
    }

    public QuizGenerationResult generateQuizResultFromPdf(
            byte[] pdfBytes,
            String extractedText,
            int numQuestions,
            String difficulty) {
        return generateQuizResultInternal(extractedText, pdfBytes, numQuestions, difficulty);
    }

    private QuizGenerationResult generateQuizResultInternal(
            String extractedText,
            byte[] pdfBytes,
            int numQuestions,
            String difficulty) {
        int safeCount = Math.min(Math.max(numQuestions, 1), 15);
        String safeDifficulty = normalizeDifficulty(difficulty);
        String cleanText = sampleTextCoverage(extractedText);
        boolean hasPdfBytes = pdfBytes != null && pdfBytes.length > 0 && pdfBytes.length <= MAX_PDF_INLINE_BYTES;

        if (!isApiKeyConfigured()) {
            String reason = "MISSING_API_KEY: gemini.api.key is blank or not configured";
            log.warn("Quiz generation using {} [{}]", SOURCE_LOCAL_FALLBACK, reason);
            return new QuizGenerationResult(
                    generateLocalFallbackQuiz(cleanText, safeCount),
                    true,
                    SOURCE_LOCAL_FALLBACK,
                    reason);
        }

        if (cleanText.isBlank() && !hasPdfBytes) {
            String reason = pdfBytes != null && pdfBytes.length > MAX_PDF_INLINE_BYTES
                    ? "PDF_TOO_LARGE_WITHOUT_TEXT: PDF exceeds inline_data limit with no extracted text"
                    : "EMPTY_INPUT: no readable text or PDF bytes provided";
            log.warn("Quiz generation using {} [{}]", SOURCE_LOCAL_FALLBACK, reason);
            return new QuizGenerationResult(
                    generateLocalFallbackQuiz(cleanText, safeCount),
                    true,
                    SOURCE_LOCAL_FALLBACK,
                    reason);
        }

        String lastFailureReason = null;
        for (int pass = 0; pass < 2; pass++) {
            boolean strictJsonRetry = pass == 1;
            try {
                JsonNode parsed = callGeminiAcrossModels(cleanText, hasPdfBytes ? pdfBytes : null, safeCount, safeDifficulty, strictJsonRetry);
                JsonNode questionsNode = parsed.path("questions");
                if (questionsNode.isArray() && !questionsNode.isEmpty()) {
                    log.info("Quiz generation succeeded via {} ({} items, difficulty={}, pdfInline={}, retry={})",
                            SOURCE_GEMINI, questionsNode.size(), safeDifficulty, hasPdfBytes, strictJsonRetry);
                    return new QuizGenerationResult(parsed, false, SOURCE_GEMINI, null);
                }
                lastFailureReason = "EMPTY_GEMINI_QUESTIONS: normalized questions array was empty";
                log.warn("Gemini attempt {} produced empty questions; {}", pass + 1,
                        pass == 0 ? "retrying once..." : "exhausted retries.");
            } catch (MalformedGeminiResponseException ex) {
                lastFailureReason = ex.getMessage();
                log.warn("Gemini attempt {} returned malformed response ({}); {}", pass + 1, lastFailureReason,
                        pass == 0 ? "retrying once..." : "exhausted retries.");
            } catch (RestClientException | IllegalStateException ex) {
                lastFailureReason = ex.getMessage();
                log.warn("Gemini API unavailable during quiz generation ({})", lastFailureReason);
                break;
            }
        }

        String fallbackReason = lastFailureReason == null || lastFailureReason.isBlank()
                ? "UNKNOWN_GEMINI_FAILURE"
                : lastFailureReason;
        log.warn("Quiz generation falling back to {} [reason={}]", SOURCE_LOCAL_FALLBACK, fallbackReason);
        return new QuizGenerationResult(
                generateLocalFallbackQuiz(cleanText, safeCount),
                true,
                SOURCE_LOCAL_FALLBACK,
                fallbackReason);
    }

    private String normalizeDifficulty(String difficulty) {
        if (difficulty == null) return "Medium";
        String trimmed = difficulty.trim().toLowerCase(Locale.ROOT);
        if (trimmed.equals("easy")) return "Easy";
        if (trimmed.equals("hard")) return "Hard";
        return "Medium";
    }

    private String sampleTextCoverage(String extractedText) {
        String cleanText = extractedText == null ? "" : extractedText.trim();
        if (cleanText.length() <= MAX_TEXT_LENGTH) {
            return cleanText;
        }
        int partSize = MAX_TEXT_LENGTH / 3;
        String start = cleanText.substring(0, partSize);
        int midStart = (cleanText.length() - partSize) / 2;
        String middle = cleanText.substring(midStart, midStart + partSize);
        String end = cleanText.substring(cleanText.length() - partSize);
        return start + "\n\n" + middle + "\n\n" + end;
    }

    private String buildDifficultyGuidance(String difficulty) {
        if ("Easy".equals(difficulty)) {
            return "Easy: focus on key definitions, core facts, and direct recall clearly stated in the material.";
        }
        if ("Hard".equals(difficulty)) {
            return "Hard: focus on deeper analysis, cause-and-effect, comparing concepts, or applying ideas from the material to scenarios.";
        }
        return "Medium: focus on conceptual understanding, relationships between ideas, and practical comprehension of the material.";
    }

    private List<String> buildCandidateModels() {
        Set<String> ordered = new LinkedHashSet<>();
        if (model != null && !model.isBlank()
                && !"gemini-4-argon".equalsIgnoreCase(model.trim())
                && !"gemini-3.8-flash".equalsIgnoreCase(model.trim())) {
            ordered.add(model.trim());
        }
        ordered.addAll(DEFAULT_FREE_MODELS);
        return new ArrayList<>(ordered);
    }

    private String decodeResponseBytes(byte[] rawBytes) {
        if (rawBytes == null || rawBytes.length == 0) {
            return "";
        }
        if (rawBytes.length >= 2 && rawBytes[0] == (byte) 0x1f && rawBytes[1] == (byte) 0x8b) {
            try (GZIPInputStream gzip = new GZIPInputStream(new ByteArrayInputStream(rawBytes))) {
                return new String(gzip.readAllBytes(), StandardCharsets.UTF_8);
            } catch (IOException ex) {
                throw new IllegalStateException("Failed to decompress Gemini API response", ex);
            }
        }
        return new String(rawBytes, StandardCharsets.UTF_8);
    }

    private Map<String, Object> buildQuizResponseSchema() {
        Map<String, Object> questionProperties = Map.of(
                "id", Map.of("type", "INTEGER"),
                "sourceQuote", Map.of("type", "STRING"),
                "question", Map.of("type", "STRING"),
                "options", Map.of(
                        "type", "ARRAY",
                        "items", Map.of("type", "STRING")
                ),
                "answer", Map.of("type", "STRING"),
                "explanation", Map.of("type", "STRING")
        );

        Map<String, Object> questionSchema = Map.of(
                "type", "OBJECT",
                "properties", questionProperties,
                "required", List.of("id", "sourceQuote", "question", "options", "answer", "explanation")
        );

        return Map.of(
                "type", "OBJECT",
                "properties", Map.of(
                        "questions", Map.of(
                                "type", "ARRAY",
                                "items", questionSchema
                        )
                ),
                "required", List.of("questions")
        );
    }

    private JsonNode callGeminiAcrossModels(
            String extractedText,
            byte[] pdfBytes,
            int safeCount,
            String safeDifficulty,
            boolean strictJsonRetry) {
        String difficultyGuidance = buildDifficultyGuidance(safeDifficulty);
        String retryReminder = strictJsonRetry
                ? "\nIMPORTANT: Your previous output was malformed. Return strictly valid JSON matching the schema with no extra text.\n"
                : "";

        String promptHeader = """
                Create EXACTLY %d multiple-choice questions at %s difficulty using ONLY the study material provided.
                %s%s
                Rules:
                - Output exactly %d items numbered 1 to %d.
                - Each item must have 4 distinct, concise options with exactly 1 correct answer.
                - "answer" MUST exactly match one string in "options".
                - "sourceQuote" must be a short 5-10 word quote or section reference from the material.
                - "explanation" must be 1 brief sentence (under 18 words).
                - Skip cover pages, author credits, and page numbers.
                """.formatted(safeCount, safeDifficulty, difficultyGuidance, retryReminder, safeCount, safeCount);

        List<Map<String, Object>> parts = new ArrayList<>();
        if (pdfBytes != null && pdfBytes.length > 0) {
            parts.add(Map.of(
                    "inline_data", Map.of(
                            "mime_type", "application/pdf",
                            "data", Base64.getEncoder().encodeToString(pdfBytes)
                    )
            ));
            String noteText = !extractedText.isBlank()
                    ? promptHeader + "\nAdditional extracted text:\n\"\"\"" + extractedText + "\"\"\""
                    : promptHeader + "\nRead the attached PDF document directly to create the questions.";
            parts.add(Map.of("text", noteText));
        } else {
            parts.add(Map.of("text", promptHeader + "\nMaterial:\n\"\"\"" + extractedText + "\"\"\""));
        }

        int maxOutputTokens = Math.max(2048, safeCount * 360);
        Map<String, Object> requestBody = Map.of(
                "contents", List.of(Map.of("parts", parts)),
                "generationConfig", Map.of(
                        "responseMimeType", "application/json",
                        "responseSchema", buildQuizResponseSchema(),
                        "temperature", strictJsonRetry ? 0.1 : 0.2,
                        "maxOutputTokens", maxOutputTokens
                )
        );

        List<String> candidateModels = buildCandidateModels();
        RuntimeException lastException = null;
        long timeoutSeconds = pdfBytes != null ? 22L : 15L;
        long deadlineNanos = System.nanoTime() + TimeUnit.SECONDS.toNanos(timeoutSeconds);

        try (ExecutorService executor = Executors.newFixedThreadPool(candidateModels.size())) {
            CompletionService<JsonNode> completionService = new ExecutorCompletionService<>(executor);
            List<Future<JsonNode>> futures = new ArrayList<>(candidateModels.size());

            for (String targetModel : candidateModels) {
                futures.add(completionService.submit(() -> invokeSingleModel(targetModel, requestBody)));
            }

            try {
                int remainingTasks = futures.size();
                while (remainingTasks-- > 0) {
                    long remainingMs = Math.max(1L, TimeUnit.NANOSECONDS.toMillis(deadlineNanos - System.nanoTime()));
                    Future<JsonNode> completed = completionService.poll(remainingMs, TimeUnit.MILLISECONDS);
                    if (completed == null) {
                        lastException = new IllegalStateException("TIMEOUT: Gemini API exceeded " + timeoutSeconds + "s");
                        break;
                    }
                    try {
                        JsonNode result = completed.get();
                        if (result != null) {
                            return result;
                        }
                    } catch (ExecutionException ex) {
                        Throwable cause = ex.getCause();
                        lastException = cause instanceof RuntimeException
                                ? (RuntimeException) cause
                                : new IllegalStateException(cause != null ? cause.getMessage() : "Gemini request failed", cause);
                    }
                }
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("INTERRUPTED: waited for Gemini quiz response", ex);
            } finally {
                for (Future<JsonNode> future : futures) {
                    future.cancel(true);
                }
                executor.shutdownNow();
            }
        }

        if (lastException != null) {
            throw lastException;
        }
        throw new IllegalStateException("EXHAUSTED_MODELS: no Gemini model returned valid quiz data");
    }

    private JsonNode invokeSingleModel(String targetModel, Map<String, Object> requestBody) {
        try {
            byte[] rawBytes = restClient.post()
                    .uri(uriBuilder -> uriBuilder
                            .scheme("https")
                            .host("generativelanguage.googleapis.com")
                            .path("/v1beta/models/{model}:generateContent")
                            .queryParam("key", apiKey)
                            .build(targetModel))
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(requestBody)
                    .retrieve()
                    .body(byte[].class);

            String rawResponse = decodeResponseBytes(rawBytes);
            if (rawResponse.isBlank()) {
                throw new MalformedGeminiResponseException("EMPTY_RESPONSE from " + targetModel);
            }

            JsonNode root = objectMapper.readTree(rawResponse);
            String text = extractCandidateText(root);
            if (text.isBlank()) {
                throw new MalformedGeminiResponseException("EMPTY_CANDIDATE_TEXT from " + targetModel);
            }

            JsonNode parsedQuiz = parseAndNormalizeGeminiJson(text);
            JsonNode questionsNode = parsedQuiz.path("questions");
            if (!questionsNode.isArray() || questionsNode.isEmpty()) {
                throw new MalformedGeminiResponseException("NO_VALID_QUESTIONS from " + targetModel);
            }
            return parsedQuiz;
        } catch (RestClientResponseException ex) {
            String bodySnippet = truncateForLog(ex.getResponseBodyAsString(), 220);
            log.warn("Model {} failed with HTTP {}: {}", targetModel, ex.getStatusCode().value(), bodySnippet);
            throw new IllegalStateException("HTTP_" + ex.getStatusCode().value() + " from " + targetModel + ": " + bodySnippet, ex);
        } catch (RestClientException ex) {
            log.warn("Model {} network/client error: {}", targetModel, ex.getMessage());
            throw ex;
        } catch (JsonProcessingException ex) {
            log.warn("Model {} returned invalid JSON: {}", targetModel, ex.getMessage());
            throw new MalformedGeminiResponseException("JSON_PARSE_ERROR from " + targetModel + ": " + ex.getMessage(), ex);
        }
    }

    private String extractCandidateText(JsonNode root) {
        JsonNode partsNode = root.path("candidates").path(0).path("content").path("parts");
        if (!partsNode.isArray()) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (JsonNode part : partsNode) {
            String partText = part.path("text").asText("");
            if (!partText.isBlank()) {
                if (sb.length() > 0) {
                    sb.append('\n');
                }
                sb.append(partText);
            }
        }
        return sb.toString().trim();
    }

    private JsonNode parseAndNormalizeGeminiJson(String jsonText) throws JsonProcessingException {
        String cleaned = cleanJsonPayload(jsonText);
        JsonNode parsed = objectMapper.readTree(cleaned);

        JsonNode rawQuestions = null;
        if (parsed.isArray()) {
            rawQuestions = parsed;
        } else if (parsed.has("questions") && parsed.path("questions").isArray()) {
            rawQuestions = parsed.path("questions");
        } else if (parsed.has("quiz") && parsed.path("quiz").path("questions").isArray()) {
            rawQuestions = parsed.path("quiz").path("questions");
        } else if (parsed.has("items") && parsed.path("items").isArray()) {
            rawQuestions = parsed.path("items");
        }

        ArrayNode normalizedArray = objectMapper.createArrayNode();
        if (rawQuestions != null) {
            int nextId = 1;
            for (JsonNode item : rawQuestions) {
                ObjectNode normalizedItem = normalizeQuestionNode(item, nextId);
                if (normalizedItem != null) {
                    normalizedArray.add(normalizedItem);
                    nextId++;
                }
            }
        }

        ObjectNode wrapper = objectMapper.createObjectNode();
        wrapper.set("questions", normalizedArray);
        return wrapper;
    }

    private String cleanJsonPayload(String jsonText) {
        String trimmed = jsonText == null ? "" : jsonText.trim();
        trimmed = MARKDOWN_FENCE_START.matcher(trimmed).replaceFirst("");
        trimmed = MARKDOWN_FENCE_END.matcher(trimmed).replaceFirst("").trim();

        if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
            int firstObj = trimmed.indexOf('{');
            int lastObj = trimmed.lastIndexOf('}');
            int firstArr = trimmed.indexOf('[');
            int lastArr = trimmed.lastIndexOf(']');

            if (firstObj >= 0 && lastObj > firstObj && (firstArr < 0 || firstObj < firstArr)) {
                trimmed = trimmed.substring(firstObj, lastObj + 1);
            } else if (firstArr >= 0 && lastArr > firstArr) {
                trimmed = trimmed.substring(firstArr, lastArr + 1);
            }
        }
        return trimmed.trim();
    }

    private ObjectNode normalizeQuestionNode(JsonNode item, int fallbackId) {
        if (item == null || !item.isObject()) {
            return null;
        }

        String question = firstNonBlankText(item, "question", "prompt", "stem", "text");
        if (question.isEmpty()) {
            return null;
        }

        List<String> optionValues = extractOptionValues(item);
        if (optionValues.size() < 2) {
            return null;
        }

        String rawAnswer = firstNonBlankText(item, "answer", "correctAnswer", "correct_answer", "answerKey", "correctOption");
        String resolvedAnswer = resolveMatchingOption(rawAnswer, optionValues);
        if (resolvedAnswer == null) {
            return null;
        }

        String explanation = firstNonBlankText(item, "explanation", "rationale", "reason");
        String sourceQuote = firstNonBlankText(item, "sourceQuote", "source_quote", "quote", "reference");

        ArrayNode optionsNode = objectMapper.createArrayNode();
        for (String opt : optionValues) {
            optionsNode.add(opt);
        }

        ObjectNode normalized = objectMapper.createObjectNode();
        normalized.put("id", item.path("id").asInt(fallbackId));
        normalized.put("question", normalizeQuotesAndSpacing(question));
        normalized.set("options", optionsNode);
        normalized.put("answer", resolvedAnswer);
        normalized.put("explanation", normalizeQuotesAndSpacing(explanation));
        normalized.put("sourceQuote", normalizeQuotesAndSpacing(sourceQuote));
        return normalized;
    }

    private List<String> extractOptionValues(JsonNode item) {
        JsonNode optionsNode = item.has("options") ? item.path("options") : item.path("choices");
        List<String> values = new ArrayList<>();
        if (optionsNode.isArray()) {
            for (JsonNode opt : optionsNode) {
                String val;
                if (opt.isObject()) {
                    val = firstNonBlankText(opt, "text", "label", "value", "option");
                } else {
                    val = opt.asText("");
                }
                String cleaned = normalizeQuotesAndSpacing(val);
                if (!cleaned.isEmpty() && !containsIgnoreCase(values, cleaned)) {
                    values.add(cleaned);
                }
            }
        }
        return values;
    }

    private String resolveMatchingOption(String rawAnswer, List<String> optionValues) {
        String cleanAnswer = normalizeQuotesAndSpacing(rawAnswer);
        if (cleanAnswer.isEmpty()) {
            return null;
        }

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

        String upper = cleanAnswer.toUpperCase(Locale.ROOT);
        String letterOnly = upper.replaceFirst("^(OPTION\\s+)?([A-F])[\\).:\\-]?$", "$2");
        if (letterOnly.length() == 1) {
            int idx = letterOnly.charAt(0) - 'A';
            if (idx >= 0 && idx < optionValues.size()) {
                return optionValues.get(idx);
            }
        }

        return null;
    }

    private String firstNonBlankText(JsonNode node, String... fieldNames) {
        for (String field : fieldNames) {
            if (node.has(field)) {
                String value = node.path(field).asText("").trim();
                if (!value.isEmpty()) {
                    return value;
                }
            }
        }
        return "";
    }

    private String normalizeQuotesAndSpacing(String text) {
        if (text == null) {
            return "";
        }
        return text
                .replace('\u201C', '"')
                .replace('\u201D', '"')
                .replace('\u2018', '\'')
                .replace('\u2019', '\'')
                .replaceAll("\\s+", " ")
                .trim();
    }

    private String truncateForLog(String text, int maxLen) {
        if (text == null) {
            return "";
        }
        String singleLine = text.replaceAll("\\s+", " ").trim();
        return singleLine.length() <= maxLen ? singleLine : singleLine.substring(0, maxLen) + "...";
    }

    public JsonNode generateLocalFallbackQuiz(String text, int count) {
        int safeCount = Math.min(Math.max(count, 1), 15);
        String cleanText = sampleTextCoverage(text);

        List<String> sentences = extractSentences(cleanText);
        List<String> candidateTerms = extractCandidateTerms(cleanText);

        ArrayNode questionsArray = objectMapper.createArrayNode();

        for (int i = 0; i < safeCount; i++) {
            String sentence = sentences.isEmpty()
                    ? "Review the key concepts covered in the uploaded study material."
                    : sentences.get(i % sentences.size());

            String answer = pickAnswerTerm(sentence, candidateTerms, i);
            Pattern answerPattern = Pattern.compile("\\b" + Pattern.quote(answer) + "\\b", Pattern.CASE_INSENSITIVE);
            String maskedSentence = answerPattern.matcher(sentence).replaceFirst("_____");
            if (maskedSentence.equals(sentence)) {
                maskedSentence = sentence + " - Which term relates most closely to this statement?";
            }

            List<String> options = buildOptions(answer, candidateTerms, i);
            ArrayNode optionsArray = objectMapper.createArrayNode();
            for (String opt : options) {
                optionsArray.add(opt);
            }

            ObjectNode q = objectMapper.createObjectNode();
            q.put("id", i + 1);
            q.put("sourceQuote", sentence);
            q.put("question", maskedSentence);
            q.set("options", optionsArray);
            q.put("answer", answer);
            q.put("explanation", "Generated locally from the uploaded study material text.");
            questionsArray.add(q);
        }

        ObjectNode rootNode = objectMapper.createObjectNode();
        rootNode.set("questions", questionsArray);
        return rootNode;
    }

    private List<String> extractSentences(String text) {
        if (text.isBlank()) {
            return List.of();
        }
        String normalized = WHITESPACE_PATTERN.matcher(text).replaceAll(" ").trim();
        String[] parts = SENTENCE_SPLIT_PATTERN.split(normalized);
        List<String> result = new ArrayList<>();
        for (String part : parts) {
            String s = part.trim();
            if (s.length() >= 25 && s.length() <= 240) {
                result.add(s);
            }
        }
        if (result.isEmpty()) {
            result.add(normalized.substring(0, Math.min(normalized.length(), 200)));
        }
        return result;
    }

    private List<String> extractCandidateTerms(String text) {
        List<String> terms = new ArrayList<>();
        Set<String> seenLower = new LinkedHashSet<>();
        Matcher matcher = WORD_PATTERN.matcher(text);
        while (matcher.find()) {
            String word = matcher.group();
            String lower = word.toLowerCase(Locale.ROOT);
            if (!STOP_WORDS.contains(lower) && seenLower.add(lower)) {
                terms.add(word);
            }
            if (terms.size() >= 40) {
                break;
            }
        }

        for (String fb : FALLBACK_TERMS) {
            if (terms.size() >= 8) {
                break;
            }
            if (seenLower.add(fb.toLowerCase(Locale.ROOT))) {
                terms.add(fb);
            }
        }
        return terms;
    }

    private String pickAnswerTerm(String sentence, List<String> candidateTerms, int index) {
        Matcher matcher = WORD_PATTERN.matcher(sentence);
        List<String> sentenceWords = new ArrayList<>();
        while (matcher.find()) {
            String w = matcher.group();
            if (!STOP_WORDS.contains(w.toLowerCase(Locale.ROOT))) {
                sentenceWords.add(w);
            }
        }
        if (!sentenceWords.isEmpty()) {
            return sentenceWords.get(index % sentenceWords.size());
        }
        return candidateTerms.get(index % candidateTerms.size());
    }

    private List<String> buildOptions(String correctAnswer, List<String> pool, int seed) {
        List<String> distractors = new ArrayList<>();
        for (String term : pool) {
            if (!term.equalsIgnoreCase(correctAnswer) && !containsIgnoreCase(distractors, term)) {
                distractors.add(term);
            }
            if (distractors.size() == 3) {
                break;
            }
        }

        int idx = 0;
        while (distractors.size() < 3 && idx < EXTRA_DISTRACTORS.size()) {
            String candidate = EXTRA_DISTRACTORS.get(idx++);
            if (!candidate.equalsIgnoreCase(correctAnswer) && !containsIgnoreCase(distractors, candidate)) {
                distractors.add(candidate);
            }
        }

        List<String> options = new ArrayList<>();
        options.add(correctAnswer);
        options.addAll(distractors);
        Collections.rotate(options, seed % options.size());
        return options;
    }

    private boolean containsIgnoreCase(List<String> items, String target) {
        for (String item : items) {
            if (item.equalsIgnoreCase(target)) {
                return true;
            }
        }
        return false;
    }
}
