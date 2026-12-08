package com.csit321g2.teamthree.examerp.service;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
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

    public record QuizGenerationResult(JsonNode quizJson, boolean fallback) {}

    private static final Logger log = LoggerFactory.getLogger(QuizGeneratorService.class);
    private static final int MAX_TEXT_LENGTH = 4500;
    private static final Pattern WORD_PATTERN = Pattern.compile("[A-Za-z][A-Za-z0-9'-]{3,}");
    private static final Pattern WHITESPACE_PATTERN = Pattern.compile("\\s+");
    private static final Pattern SENTENCE_SPLIT_PATTERN = Pattern.compile("(?<=[.!?])\\s+");
    private static final Pattern MARKDOWN_FENCE_START = Pattern.compile("^```[a-zA-Z]*\\s*");
    private static final Pattern MARKDOWN_FENCE_END = Pattern.compile("\\s*```$");

    private static final List<String> DEFAULT_FREE_MODELS = List.of(
            "gemini-3.5-flash-lite",
            "gemini-flash-lite-latest",
            "gemini-3.6-flash"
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
        requestFactory.setReadTimeout(Duration.ofSeconds(12));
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
        int safeCount = Math.min(Math.max(numQuestions, 1), 15);
        String safeDifficulty = normalizeDifficulty(difficulty);
        String cleanText = sampleTextCoverage(extractedText);

        if (apiKey == null || apiKey.isBlank() || cleanText.length() < 40) {
            return new QuizGenerationResult(generateLocalFallbackQuiz(cleanText, safeCount), true);
        }

        try {
            JsonNode parsed = callGeminiWithRetry(cleanText, safeCount, safeDifficulty);
            JsonNode questionsNode = parsed.path("questions");
            if (questionsNode.isArray() && !questionsNode.isEmpty()) {
                return new QuizGenerationResult(parsed, false);
            }
        } catch (RestClientException | IllegalStateException ex) {
            log.warn("Gemini API unavailable or returned invalid response, falling back to local quiz: {}", ex.getMessage());
        }

        return new QuizGenerationResult(generateLocalFallbackQuiz(cleanText, safeCount), true);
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
            return "Easy: focus on key definitions, core facts, and direct recall clearly stated in the text.";
        }
        if ("Hard".equals(difficulty)) {
            return "Hard: focus on deeper analysis, cause-and-effect, comparing concepts, or applying ideas from the text to scenarios.";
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

    private JsonNode callGeminiWithRetry(String extractedText, int safeCount, String safeDifficulty) {
        String difficultyGuidance = buildDifficultyGuidance(safeDifficulty);
        String prompt = """
                Create EXACTLY %d multiple-choice questions at %s difficulty using ONLY the study material below.
                %s
                Rules:
                - Output exactly %d items numbered 1 to %d.
                - Each item must have 4 distinct, concise options with exactly 1 correct answer.
                - "answer" MUST exactly match one string in "options".
                - "sourceQuote" must be a short 5-10 word quote from the text.
                - "explanation" must be 1 brief sentence (under 18 words).
                - Skip cover pages, author credits, and page numbers.

                Material:
                \"\"\"%s\"\"\"
                """.formatted(safeCount, safeDifficulty, difficultyGuidance, safeCount, safeCount, extractedText);

        int maxOutputTokens = Math.max(2048, safeCount * 360);
        Map<String, Object> requestBody = Map.of(
                "contents", List.of(
                        Map.of("parts", List.of(Map.of("text", prompt)))
                ),
                "generationConfig", Map.of(
                        "responseMimeType", "application/json",
                        "responseSchema", buildQuizResponseSchema(),
                        "temperature", 0.2,
                        "maxOutputTokens", maxOutputTokens
                )
        );

        List<String> candidateModels = buildCandidateModels();
        ExecutorService executor = Executors.newFixedThreadPool(candidateModels.size());
        CompletionService<JsonNode> completionService = new ExecutorCompletionService<>(executor);
        List<Future<JsonNode>> futures = new ArrayList<>(candidateModels.size());

        for (String targetModel : candidateModels) {
            futures.add(completionService.submit(() -> invokeSingleModel(targetModel, requestBody)));
        }

        RuntimeException lastException = null;
        long deadlineNanos = System.nanoTime() + TimeUnit.SECONDS.toNanos(13);

        try {
            for (int i = 0; i < futures.size(); i++) {
                long remainingMs = Math.max(1L, TimeUnit.NANOSECONDS.toMillis(deadlineNanos - System.nanoTime()));
                Future<JsonNode> completed = completionService.poll(remainingMs, TimeUnit.MILLISECONDS);
                if (completed == null) {
                    lastException = new IllegalStateException("Gemini API timed out");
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
            throw new IllegalStateException("Interrupted while waiting for Gemini quiz response", ex);
        } finally {
            for (Future<JsonNode> future : futures) {
                future.cancel(true);
            }
            executor.shutdownNow();
        }

        if (lastException != null) {
            throw lastException;
        }
        throw new IllegalStateException("Exhausted Gemini retries");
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
                throw new IllegalStateException("Empty response from Gemini API");
            }

            JsonNode root = objectMapper.readTree(rawResponse);
            String text = root.path("candidates")
                    .path(0)
                    .path("content")
                    .path("parts")
                    .path(0)
                    .path("text")
                    .asText("");

            if (text.isBlank()) {
                throw new IllegalStateException("No candidate text returned by " + targetModel);
            }

            JsonNode parsedQuiz = parseGeminiJson(text);
            JsonNode questionsNode = parsedQuiz.path("questions");
            if (!questionsNode.isArray() || questionsNode.isEmpty()) {
                throw new IllegalStateException("No questions returned by " + targetModel);
            }
            return parsedQuiz;
        } catch (RestClientResponseException ex) {
            log.warn("Model {} failed with HTTP {}", targetModel, ex.getStatusCode().value());
            throw ex;
        } catch (RestClientException | IllegalStateException ex) {
            log.warn("Model {} request failed: {}", targetModel, ex.getMessage());
            throw ex;
        } catch (JsonProcessingException ex) {
            log.warn("Model {} returned unparseable JSON", targetModel);
            throw new IllegalStateException("Invalid JSON from " + targetModel, ex);
        }
    }

    private JsonNode parseGeminiJson(String jsonText) throws JsonProcessingException {
        String trimmed = jsonText == null ? "" : jsonText.trim();
        trimmed = MARKDOWN_FENCE_START.matcher(trimmed).replaceFirst("");
        trimmed = MARKDOWN_FENCE_END.matcher(trimmed).replaceFirst("").trim();

        if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
            int firstBrace = trimmed.indexOf('{');
            int lastBrace = trimmed.lastIndexOf('}');
            if (firstBrace >= 0 && lastBrace > firstBrace) {
                trimmed = trimmed.substring(firstBrace, lastBrace + 1);
            }
        }

        JsonNode parsed = objectMapper.readTree(trimmed);
        if (parsed.isArray()) {
            ObjectNode wrapper = objectMapper.createObjectNode();
            wrapper.set("questions", parsed);
            return wrapper;
        }
        return parsed;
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
                maskedSentence = sentence + " — Which term relates most closely to this statement?";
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