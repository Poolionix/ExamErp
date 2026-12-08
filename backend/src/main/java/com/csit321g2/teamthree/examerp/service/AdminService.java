package com.csit321g2.teamthree.examerp.service;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.csit321g2.teamthree.examerp.model.ExamProfile;
import com.csit321g2.teamthree.examerp.model.QuizGenerationLog;
import com.csit321g2.teamthree.examerp.model.StudyMaterial;
import com.csit321g2.teamthree.examerp.model.Topic;
import com.csit321g2.teamthree.examerp.model.User;
import com.csit321g2.teamthree.examerp.repository.ExamProfileRepository;
import com.csit321g2.teamthree.examerp.repository.QuizGenerationLogRepository;
import com.csit321g2.teamthree.examerp.repository.StudyMaterialRepository;
import com.csit321g2.teamthree.examerp.repository.TopicRepository;
import com.csit321g2.teamthree.examerp.repository.UserRepository;

@Service
public class AdminService {

    private static final int READY_TEXT_MIN_LENGTH = 25;
    private static final DateTimeFormatter SHORT_DAY_FORMATTER = DateTimeFormatter.ofPattern("MMM d", Locale.ENGLISH);

    private final UserRepository userRepository;
    private final ExamProfileRepository examProfileRepository;
    private final StudyMaterialRepository studyMaterialRepository;
    private final TopicRepository topicRepository;
    private final QuizGenerationLogRepository quizGenerationLogRepository;
    private final UserService userService;
    private final QuizGeneratorService quizGeneratorService;
    private final StudyMaterialService studyMaterialService;

    public AdminService(
            UserRepository userRepository,
            ExamProfileRepository examProfileRepository,
            StudyMaterialRepository studyMaterialRepository,
            TopicRepository topicRepository,
            QuizGenerationLogRepository quizGenerationLogRepository,
            UserService userService,
            QuizGeneratorService quizGeneratorService,
            StudyMaterialService studyMaterialService) {
        this.userRepository = userRepository;
        this.examProfileRepository = examProfileRepository;
        this.studyMaterialRepository = studyMaterialRepository;
        this.topicRepository = topicRepository;
        this.quizGenerationLogRepository = quizGenerationLogRepository;
        this.userService = userService;
        this.quizGeneratorService = quizGeneratorService;
        this.studyMaterialService = studyMaterialService;
    }

    public void verifyAdminAccess(Long adminUserId) {
        if (adminUserId == null) {
            return;
        }
        User actor = userRepository.findById(adminUserId).orElse(null);
        if (actor == null || !"ADMIN".equalsIgnoreCase(actor.getRole())) {
            throw new SecurityException("Administrator privileges are required.");
        }
    }

    public Map<String, Object> getOverview(int days) {
        int safeDays = days <= 0 ? 30 : Math.min(days, 90);
        List<User> allUsers = userRepository.findAll();
        List<User> students = allUsers.stream()
                .filter(u -> !"ADMIN".equalsIgnoreCase(u.getRole()))
                .toList();

        long totalStudents = students.size();
        long activeStudents = students.stream().filter(User::isActiveAccount).count();
        long deactivatedStudents = totalStudents - activeStudents;

        List<ExamProfile> allProfiles = examProfileRepository.findAll();
        List<Topic> allTopics = topicRepository.findAll();
        List<StudyMaterial> allMaterials = studyMaterialRepository.findAll();

        Set<String> distinctSubjects = new HashSet<>();
        for (Topic t : allTopics) {
            if (t.getTopicName() != null && !t.getTopicName().isBlank()) {
                distinctSubjects.add(t.getTopicName().trim().toLowerCase(Locale.ROOT));
            }
        }
        for (StudyMaterial m : allMaterials) {
            if (m.getCourseCode() != null && !m.getCourseCode().isBlank()) {
                distinctSubjects.add(m.getCourseCode().trim().toLowerCase(Locale.ROOT));
            }
        }

        long readyMaterials = 0;
        long unreadableMaterials = 0;
        long flaggedMaterials = 0;
        for (StudyMaterial mat : allMaterials) {
            boolean ready = isMaterialReady(mat);
            if (ready) {
                readyMaterials++;
            } else {
                unreadableMaterials++;
            }
            if ("Flagged for review".equalsIgnoreCase(resolveModerationStatus(mat))) {
                flaggedMaterials++;
            }
        }

        List<QuizGenerationLog> allLogs = quizGenerationLogRepository.findAllByOrderByCreatedAtDesc();
        LocalDate cutoffDate = LocalDate.now().minusDays(safeDays - 1L);
        List<QuizGenerationLog> periodLogs = allLogs.stream()
                .filter(l -> l.getCreatedAt() == null || !l.getCreatedAt().toLocalDate().isBefore(cutoffDate))
                .toList();

        long quizzesGenerated = periodLogs.size();
        long geminiCount = periodLogs.stream().filter(l -> "gemini".equalsIgnoreCase(l.getSource())).count();
        long fallbackCount = quizzesGenerated - geminiCount;

        int geminiPercent = quizzesGenerated == 0 ? 0 : (int) Math.round((geminiCount * 100.0) / quizzesGenerated);
        int fallbackPercent = quizzesGenerated == 0 ? 0 : 100 - geminiPercent;

        long totalQuestions = periodLogs.stream().mapToLong(QuizGenerationLog::getQuestionCount).sum();
        long groundedQuestions = periodLogs.stream().mapToLong(QuizGenerationLog::getGroundedCount).sum();
        double groundingRate = quizzesGenerated == 0
                ? (unreadableMaterials == 0 ? 100.0 : Math.max(0.0, 100.0 - (unreadableMaterials * 10.0)))
                : (totalQuestions == 0 ? 100.0 : Math.round((groundedQuestions * 1000.0) / totalQuestions) / 10.0);

        boolean geminiConfigured = quizGeneratorService.isApiKeyConfigured();
        String aiServiceStatus = geminiConfigured ? "Healthy" : "Fallback mode";

        Map<String, Object> overview = new LinkedHashMap<>();
        overview.put("totalStudents", totalStudents);
        overview.put("activeStudents", activeStudents);
        overview.put("deactivatedStudents", deactivatedStudents);
        overview.put("activeExamProfiles", allProfiles.size());
        overview.put("distinctTopicsCount", distinctSubjects.size());
        overview.put("uploadedMaterials", allMaterials.size());
        overview.put("readyMaterials", readyMaterials);
        overview.put("unreadableMaterials", unreadableMaterials);
        overview.put("flaggedMaterials", flaggedMaterials);
        overview.put("quizzesGenerated", quizzesGenerated);
        overview.put("geminiCount", geminiCount);
        overview.put("fallbackCount", fallbackCount);
        overview.put("geminiPercent", geminiPercent);
        overview.put("fallbackPercent", fallbackPercent);
        overview.put("groundedChecksPassed", geminiCount + fallbackCount == 0 ? readyMaterials : groundedQuestions);
        overview.put("groundedChecksTotal", geminiCount + fallbackCount == 0 ? allMaterials.size() : totalQuestions);
        overview.put("groundingRate", groundingRate);
        overview.put("aiServiceStatus", aiServiceStatus);
        overview.put("geminiConfigured", geminiConfigured);
        overview.put("configuredModel", quizGeneratorService.getConfiguredModel());
        overview.put("fallbackReady", true);
        overview.put("dailyQuizSeries", buildDailyQuizSeries(periodLogs, 7));
        overview.put("recentQuizLogs", formatQuizLogs(allLogs.stream().limit(25).toList()));
        return overview;
    }

    public List<Map<String, Object>> getUsers(String search, String status, String role) {
        List<User> users = userRepository.findAll();
        List<ExamProfile> profiles = examProfileRepository.findAll();
        List<StudyMaterial> materials = studyMaterialRepository.findAll();

        Map<Long, Long> profileCounts = new HashMap<>();
        for (ExamProfile p : profiles) {
            if (p.getUser() != null && p.getUser().getId() != null) {
                profileCounts.merge(p.getUser().getId(), 1L, Long::sum);
            }
        }

        Map<Long, Long> materialCounts = new HashMap<>();
        for (StudyMaterial m : materials) {
            if (m.getUserId() != null) {
                materialCounts.merge(m.getUserId(), 1L, Long::sum);
            }
        }

        String q = search == null ? "" : search.trim().toLowerCase(Locale.ROOT);
        String statusFilter = status == null ? "all" : status.trim().toLowerCase(Locale.ROOT);
        String roleFilter = role == null ? "all" : role.trim().toLowerCase(Locale.ROOT);

        List<Map<String, Object>> rows = new ArrayList<>();
        for (User u : users) {
            String normalizedRole = "ADMIN".equalsIgnoreCase(u.getRole()) ? "ADMIN" : "STUDENT";
            boolean isActive = u.isActiveAccount();

            if (!"all".equals(roleFilter) && !normalizedRole.toLowerCase(Locale.ROOT).equals(roleFilter)) {
                continue;
            }
            if ("active".equals(statusFilter) && !isActive) {
                continue;
            }
            if (("deactivated".equals(statusFilter) || "suspended".equals(statusFilter)) && isActive) {
                continue;
            }

            String name = resolveDisplayName(u);
            String email = u.getEmail() == null ? "" : u.getEmail();
            String username = u.getUsername() == null ? "" : u.getUsername();

            if (!q.isEmpty()) {
                boolean matched = name.toLowerCase(Locale.ROOT).contains(q)
                        || email.toLowerCase(Locale.ROOT).contains(q)
                        || username.toLowerCase(Locale.ROOT).contains(q);
                if (!matched) {
                    continue;
                }
            }

            rows.add(toUserDto(
                    u,
                    profileCounts.getOrDefault(u.getId(), 0L),
                    materialCounts.getOrDefault(u.getId(), 0L)
            ));
        }

        rows.sort((a, b) -> {
            boolean aAdmin = "ADMIN".equals(a.get("role"));
            boolean bAdmin = "ADMIN".equals(b.get("role"));
            if (aAdmin != bAdmin) {
                return aAdmin ? 1 : -1;
            }
            Long idA = (Long) a.get("id");
            Long idB = (Long) b.get("id");
            return Long.compare(idA != null ? idA : 0L, idB != null ? idB : 0L);
        });

        return rows;
    }

    public Map<String, Object> updateUserStatus(Long id, Boolean activeOverride) {
        if (id == null) {
            throw new IllegalArgumentException("User id is required.");
        }
        User user = userRepository.findById(id).orElse(null);
        if (user == null) {
            throw new IllegalArgumentException("User not found.");
        }
        if ("ADMIN".equalsIgnoreCase(user.getRole())) {
            throw new IllegalArgumentException("The single System Admin account cannot be deactivated.");
        }

        boolean nextActive = activeOverride != null ? activeOverride : !user.isActiveAccount();
        user.setActive(nextActive);
        User saved = userRepository.save(user);

        long profileCount = examProfileRepository.findByUser_Id(id).size();
        long materialCount = studyMaterialRepository.findByUserId(id).size();
        return toUserDto(saved, profileCount, materialCount);
    }

    @Transactional
    public void deleteUserAccount(Long id) {
        userService.deleteUser(id);
    }

    public List<Map<String, Object>> getMaterials(String search, String readiness, String moderation) {
        List<StudyMaterial> materials = studyMaterialRepository.findAll();
        Map<Long, User> usersById = new HashMap<>();
        for (User u : userRepository.findAll()) {
            usersById.put(u.getId(), u);
        }

        String q = search == null ? "" : search.trim().toLowerCase(Locale.ROOT);
        String readinessFilter = readiness == null ? "all" : readiness.trim().toLowerCase(Locale.ROOT);
        String moderationFilter = moderation == null ? "all" : moderation.trim().toLowerCase(Locale.ROOT);

        List<Map<String, Object>> rows = new ArrayList<>();
        for (StudyMaterial mat : materials) {
            boolean ready = isMaterialReady(mat);
            String readinessLabel = ready ? "Ready" : "Empty or unreadable";
            String moderationStatus = resolveModerationStatus(mat);

            if ("ready".equals(readinessFilter) && !ready) {
                continue;
            }
            if (("unreadable".equals(readinessFilter) || "empty".equals(readinessFilter)) && ready) {
                continue;
            }
            if (!"all".equals(moderationFilter)
                    && !moderationStatus.toLowerCase(Locale.ROOT).equals(moderationFilter)) {
                continue;
            }

            User owner = mat.getUserId() != null ? usersById.get(mat.getUserId()) : null;
            String ownerName = owner != null ? resolveDisplayName(owner) : "Unknown Student";
            String ownerEmail = owner != null && owner.getEmail() != null ? owner.getEmail() : "";
            String fileName = mat.getFileName() == null ? "Untitled Material" : mat.getFileName();
            String courseCode = mat.getCourseCode() == null ? "" : mat.getCourseCode();

            if (!q.isEmpty()) {
                boolean matched = fileName.toLowerCase(Locale.ROOT).contains(q)
                        || ownerName.toLowerCase(Locale.ROOT).contains(q)
                        || courseCode.toLowerCase(Locale.ROOT).contains(q);
                if (!matched) {
                    continue;
                }
            }

            rows.add(toMaterialDto(mat, ownerName, ownerEmail));
        }

        rows.sort((a, b) -> {
            Long idA = (Long) a.get("materialId");
            Long idB = (Long) b.get("materialId");
            return Long.compare(idB != null ? idB : 0L, idA != null ? idA : 0L);
        });
        return rows;
    }

    public Map<String, Object> updateMaterialModeration(Long id, String requestedStatus) {
        if (id == null) {
            throw new IllegalArgumentException("Study material id is required.");
        }
        StudyMaterial mat = studyMaterialRepository.findById(id).orElse(null);
        if (mat == null) {
            throw new IllegalArgumentException("Study material not found.");
        }

        String current = resolveModerationStatus(mat);
        String nextStatus;
        if (requestedStatus == null || requestedStatus.isBlank()) {
            nextStatus = "Approved".equalsIgnoreCase(current) ? "Flagged for review" : "Approved";
        } else if (requestedStatus.trim().toLowerCase(Locale.ROOT).contains("flag")) {
            nextStatus = "Flagged for review";
        } else {
            nextStatus = "Approved";
        }

        mat.setModerationStatus(nextStatus);
        StudyMaterial saved = studyMaterialRepository.save(mat);

        User owner = saved.getUserId() != null ? userRepository.findById(saved.getUserId()).orElse(null) : null;
        String ownerName = owner != null ? resolveDisplayName(owner) : "Unknown Student";
        String ownerEmail = owner != null && owner.getEmail() != null ? owner.getEmail() : "";
        return toMaterialDto(saved, ownerName, ownerEmail);
    }

    @Transactional
    public void deleteMaterial(Long id) {
        if (id == null || !studyMaterialRepository.existsById(id)) {
            throw new IllegalArgumentException("Study material not found.");
        }
        studyMaterialService.deleteMaterial(id);
    }

    public List<Map<String, Object>> getQuizLogs() {
        return formatQuizLogs(quizGenerationLogRepository.findAllByOrderByCreatedAtDesc());
    }

    private List<Map<String, Object>> buildDailyQuizSeries(List<QuizGenerationLog> logs, int buckets) {
        LocalDate today = LocalDate.now();
        Map<LocalDate, long[]> countsByDay = new LinkedHashMap<>();
        for (int i = buckets - 1; i >= 0; i--) {
            LocalDate day = today.minusDays(i);
            countsByDay.put(day, new long[] { 0L, 0L });
        }

        for (QuizGenerationLog log : logs) {
            LocalDate day = log.getCreatedAt() != null ? log.getCreatedAt().toLocalDate() : today;
            long[] pair = countsByDay.getOrDefault(day, countsByDay.get(today));
            if ("gemini".equalsIgnoreCase(log.getSource())) {
                pair[0]++;
            } else {
                pair[1]++;
            }
        }

        List<Map<String, Object>> series = new ArrayList<>();
        for (Map.Entry<LocalDate, long[]> entry : countsByDay.entrySet()) {
            Map<String, Object> point = new LinkedHashMap<>();
            point.put("date", entry.getKey().toString());
            point.put("label", entry.getKey().format(SHORT_DAY_FORMATTER));
            point.put("gemini", entry.getValue()[0]);
            point.put("fallback", entry.getValue()[1]);
            series.add(point);
        }
        return series;
    }

    private List<Map<String, Object>> formatQuizLogs(List<QuizGenerationLog> logs) {
        List<Map<String, Object>> result = new ArrayList<>();
        for (QuizGenerationLog log : logs) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", log.getId());
            item.put("fileName", log.getFileName());
            item.put("materialId", log.getMaterialId());
            boolean isGemini = "gemini".equalsIgnoreCase(log.getSource());
            item.put("source", isGemini ? "Gemini AI" : "Local fallback");
            item.put("sourceKey", isGemini ? "GEMINI" : "LOCAL_FALLBACK");
            item.put("difficulty", log.getDifficulty() == null ? "Medium" : log.getDifficulty());
            item.put("questionCount", log.getQuestionCount());
            item.put("groundedCount", log.getGroundedCount());
            item.put("createdAt", log.getCreatedAt());
            result.add(item);
        }
        return result;
    }

    private Map<String, Object> toUserDto(User u, long examProfilesCount, long materialsCount) {
        String role = "ADMIN".equalsIgnoreCase(u.getRole()) ? "ADMIN" : "STUDENT";
        boolean isActive = u.isActiveAccount();
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", u.getId());
        dto.put("fullName", resolveDisplayName(u));
        dto.put("username", u.getUsername());
        dto.put("email", u.getEmail());
        dto.put("role", role);
        dto.put("active", isActive);
        dto.put("status", isActive ? "Active" : "Deactivated");
        dto.put("examProfilesCount", examProfilesCount);
        dto.put("materialsCount", materialsCount);
        return dto;
    }

    private Map<String, Object> toMaterialDto(StudyMaterial mat, String ownerName, String ownerEmail) {
        String text = mat.getExtractedText() == null ? "" : mat.getExtractedText().trim();
        boolean ready = isMaterialReady(mat);
        String preview = text.length() > 6000 ? text.substring(0, 6000) : text;

        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("materialId", mat.getMaterialId());
        dto.put("fileName", mat.getFileName());
        dto.put("fileType", mat.getFileType());
        dto.put("fileSize", mat.getFileSize());
        dto.put("courseCode", mat.getCourseCode());
        dto.put("uploadedAt", mat.getUploadedAt());
        dto.put("userId", mat.getUserId());
        dto.put("ownerName", ownerName);
        dto.put("ownerEmail", ownerEmail);
        dto.put("extractedLength", text.length());
        dto.put("readiness", ready ? "Ready" : "Empty or unreadable");
        dto.put("ready", ready);
        dto.put("moderationStatus", resolveModerationStatus(mat));
        dto.put("extractedTextPreview", preview);
        return dto;
    }

    private boolean isMaterialReady(StudyMaterial mat) {
        String text = mat.getExtractedText() == null ? "" : mat.getExtractedText().trim();
        return text.length() >= READY_TEXT_MIN_LENGTH;
    }

    private String resolveModerationStatus(StudyMaterial mat) {
        String status = mat.getModerationStatus();
        if (status != null && !status.isBlank()) {
            return status.trim();
        }
        return isMaterialReady(mat) ? "Approved" : "Flagged for review";
    }

    private String resolveDisplayName(User u) {
        if (u.getFullName() != null && !u.getFullName().isBlank()) {
            return u.getFullName().trim();
        }
        if (u.getUsername() != null && !u.getUsername().isBlank()) {
            return u.getUsername().trim();
        }
        return u.getEmail() == null ? "Student" : u.getEmail();
    }
}
