package com.csit321g2.teamthree.examerp.service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.stereotype.Service;

import com.csit321g2.teamthree.examerp.model.ExamProfile;
import com.csit321g2.teamthree.examerp.model.QuizAttempt;
import com.csit321g2.teamthree.examerp.model.StudyMaterial;
import com.csit321g2.teamthree.examerp.model.User;
import com.csit321g2.teamthree.examerp.repository.ExamProfileRepository;
import com.csit321g2.teamthree.examerp.repository.QuizAttemptRepository;
import com.csit321g2.teamthree.examerp.repository.StudyMaterialRepository;
import com.csit321g2.teamthree.examerp.repository.UserRepository;

@Service
public class QuizAttemptService {

    private final QuizAttemptRepository quizAttemptRepository;
    private final UserRepository userRepository;
    private final ExamProfileRepository examProfileRepository;
    private final StudyMaterialRepository studyMaterialRepository;

    public QuizAttemptService(
            QuizAttemptRepository quizAttemptRepository,
            UserRepository userRepository,
            ExamProfileRepository examProfileRepository,
            StudyMaterialRepository studyMaterialRepository) {
        this.quizAttemptRepository = quizAttemptRepository;
        this.userRepository = userRepository;
        this.examProfileRepository = examProfileRepository;
        this.studyMaterialRepository = studyMaterialRepository;
    }

    public Map<String, Object> recordAttempt(Long userId, Map<String, Object> payload) {
        if (userId == null) {
            throw new IllegalArgumentException("Authenticated student userId is required.");
        }
        User user = userRepository.findById(userId).orElse(null);
        if (user == null) {
            throw new IllegalArgumentException("Student account not found.");
        }

        int totalQuestions = Math.max(1, parseInt(payload != null ? payload.get("totalQuestions") : null, 1));
        int rawScore = parseInt(payload != null ? payload.get("score") : null, 0);
        int score = Math.min(Math.max(rawScore, 0), totalQuestions);
        int percentage = (int) Math.round((score * 100.0) / totalQuestions);

        String topicTitle = normalizeText(payload != null ? payload.get("topicTitle") : null);
        if (topicTitle == null) {
            topicTitle = "Diagnostic Quiz";
        }

        Long materialId = parseLong(payload != null ? payload.get("materialId") : null);
        Long profileId = parseLong(payload != null ? payload.get("examProfileId") : null);
        if (profileId == null && payload != null) {
            profileId = parseLong(payload.get("profileId"));
        }

        ExamProfile profile = profileId != null ? examProfileRepository.findById(profileId).orElse(null) : null;
        String examProfileLabel = normalizeText(payload != null ? payload.get("examProfileLabel") : null);
        if (examProfileLabel == null && profile != null) {
            examProfileLabel = profile.getExamName();
        }

        String difficulty = normalizeText(payload != null ? payload.get("difficulty") : null);
        if (difficulty == null) {
            difficulty = "Medium";
        }

        String rawSource = normalizeText(payload != null ? payload.get("source") : null);
        String source = QuizGeneratorService.SOURCE_GEMINI.equalsIgnoreCase(rawSource)
                ? QuizGeneratorService.SOURCE_GEMINI
                : QuizGeneratorService.SOURCE_LOCAL_FALLBACK;

        QuizAttempt attempt = new QuizAttempt();
        attempt.setUser(user);
        attempt.setExamProfile(profile);
        attempt.setExamProfileLabel(examProfileLabel);
        attempt.setTopicTitle(topicTitle);
        attempt.setMaterialId(materialId);
        attempt.setDifficulty(difficulty);
        attempt.setScore(score);
        attempt.setTotalQuestions(totalQuestions);
        attempt.setPercentage(percentage);
        attempt.setSource(source);
        attempt.setCompletedAt(LocalDateTime.now());

        return toDto(quizAttemptRepository.save(attempt));
    }

    public List<Map<String, Object>> getStudentHistory(Long userId, String examProfileFilter, String topicFilter) {
        if (userId == null) {
            throw new IllegalArgumentException("Authenticated student userId is required.");
        }

        String profileQ = normalizeQuery(examProfileFilter);
        String topicQ = normalizeQuery(topicFilter);

        List<QuizAttempt> attempts = quizAttemptRepository.findByUser_IdOrderByCompletedAtDesc(userId);
        List<Map<String, Object>> result = new ArrayList<>();
        for (QuizAttempt attempt : attempts) {
            if (!matchesFilters(attempt, profileQ, topicQ)) {
                continue;
            }
            result.add(toDto(attempt));
        }
        return result;
    }

    public List<Map<String, Object>> getAllAttemptsForAdmin() {
        List<QuizAttempt> attempts = quizAttemptRepository.findAllByOrderByCompletedAtDesc();
        List<Map<String, Object>> result = new ArrayList<>();
        for (QuizAttempt attempt : attempts) {
            result.add(toDto(attempt));
        }
        return result;
    }

    private boolean matchesFilters(QuizAttempt attempt, String profileQ, String topicQ) {
        if (profileQ != null) {
            String label = attempt.getExamProfileLabel() != null
                    ? attempt.getExamProfileLabel()
                    : (attempt.getExamProfile() != null ? attempt.getExamProfile().getExamName() : "");
            if (label == null || !label.toLowerCase(Locale.ROOT).contains(profileQ)) {
                return false;
            }
        }
        if (topicQ != null) {
            String topic = attempt.getTopicTitle() == null ? "" : attempt.getTopicTitle();
            if (!topic.toLowerCase(Locale.ROOT).contains(topicQ)) {
                return false;
            }
        }
        return true;
    }

    private Map<String, Object> toDto(QuizAttempt attempt) {
        User student = attempt.getUser();
        ExamProfile profile = attempt.getExamProfile();
        String profileLabel = resolveCleanCategoryLabel(attempt);
        boolean isGemini = QuizGeneratorService.SOURCE_GEMINI.equalsIgnoreCase(attempt.getSource());

        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("attemptId", attempt.getAttemptId());
        dto.put("userId", student != null ? student.getId() : null);
        dto.put("studentName", student != null ? student.getFullName() : "Student");
        dto.put("studentEmail", student != null ? student.getEmail() : "");
        dto.put("examProfileId", profile != null ? profile.getProfileId() : null);
        dto.put("examProfileLabel", profileLabel != null ? profileLabel : "");
        dto.put("topicTitle", attempt.getTopicTitle());
        dto.put("materialId", attempt.getMaterialId());
        dto.put("difficulty", attempt.getDifficulty() != null ? attempt.getDifficulty() : "Medium");
        dto.put("score", attempt.getScore());
        dto.put("totalQuestions", attempt.getTotalQuestions());
        dto.put("percentage", attempt.getPercentage());
        dto.put("source", isGemini ? QuizGeneratorService.SOURCE_GEMINI : QuizGeneratorService.SOURCE_LOCAL_FALLBACK);
        dto.put("sourceLabel", isGemini ? "Gemini AI" : "Local Backup");
        dto.put("completedAt", attempt.getCompletedAt() != null ? attempt.getCompletedAt().toString() : null);
        return dto;
    }

    private String resolveCleanCategoryLabel(QuizAttempt attempt) {
        StudyMaterial mat = null;
        Long materialId = attempt.getMaterialId();
        if (materialId != null) {
            mat = studyMaterialRepository.findById(materialId).orElse(null);
        }
        if (mat == null && attempt.getUser() != null && attempt.getUser().getId() != null && attempt.getTopicTitle() != null) {
            String topicName = attempt.getTopicTitle().trim();
            for (StudyMaterial candidate : studyMaterialRepository.findByUserId(attempt.getUser().getId())) {
                if (candidate.getFileName() != null && candidate.getFileName().trim().equalsIgnoreCase(topicName)) {
                    mat = candidate;
                    break;
                }
            }
        }
        if (mat != null) {
            String code = mat.getCourseCode() == null ? "" : mat.getCourseCode().trim().toUpperCase(Locale.ROOT);
            return !code.isEmpty() && !"FILE".equals(code) ? code : "";
        }
        String raw = attempt.getExamProfileLabel();
        if (raw == null || raw.isBlank()) {
            return "";
        }
        if (raw.toUpperCase(Locale.ROOT).contains("FINAL-EXAM") || raw.toUpperCase(Locale.ROOT).contains("FINAL EXAM")) {
            return "";
        }
        String[] parts = raw.trim().split("\\s*[—-]\\s*");
        return parts.length > 0 ? parts[0].trim() : raw.trim();
    }

    private String normalizeText(Object val) {
        if (val == null) {
            return null;
        }
        String str = String.valueOf(val).trim();
        return str.isEmpty() ? null : str;
    }

    private String normalizeQuery(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim().toLowerCase(Locale.ROOT);
        return trimmed.isEmpty() ? null : trimmed;
    }

    private int parseInt(Object val, int fallback) {
        if (val == null) {
            return fallback;
        }
        if (val instanceof Number number) {
            return number.intValue();
        }
        try {
            return Integer.parseInt(String.valueOf(val).trim());
        } catch (NumberFormatException ex) {
            return fallback;
        }
    }

    private Long parseLong(Object val) {
        if (val == null) {
            return null;
        }
        if (val instanceof Number number) {
            return number.longValue();
        }
        try {
            String trimmed = String.valueOf(val).trim();
            return trimmed.isEmpty() ? null : Long.parseLong(trimmed);
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}
