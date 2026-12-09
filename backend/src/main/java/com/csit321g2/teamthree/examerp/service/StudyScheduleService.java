package com.csit321g2.teamthree.examerp.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.csit321g2.teamthree.examerp.model.StudyMaterial;
import com.csit321g2.teamthree.examerp.model.StudySchedule;
import com.csit321g2.teamthree.examerp.model.Topic;
import com.csit321g2.teamthree.examerp.repository.StudyMaterialRepository;
import com.csit321g2.teamthree.examerp.repository.StudyScheduleRepository;
import com.csit321g2.teamthree.examerp.repository.TopicRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

@Service
public class StudyScheduleService {

    private final StudyScheduleRepository studyScheduleRepository;
    private final StudyMaterialRepository studyMaterialRepository;
    private final TopicRepository topicRepository;
    private final ObjectMapper objectMapper;

    public StudyScheduleService(
            StudyScheduleRepository studyScheduleRepository,
            StudyMaterialRepository studyMaterialRepository,
            TopicRepository topicRepository) {
        this.studyScheduleRepository = studyScheduleRepository;
        this.studyMaterialRepository = studyMaterialRepository;
        this.topicRepository = topicRepository;
        this.objectMapper = new ObjectMapper();
    }

    public List<StudySchedule> getSchedules(Long userId, String startDate, String endDate) {
        String cleanStart = normalizeOptionalText(startDate);
        String cleanEnd = normalizeOptionalText(endDate);
        boolean hasRange = cleanStart != null && cleanEnd != null;

        List<StudySchedule> rows;
        if (userId != null && hasRange) {
            rows = studyScheduleRepository.findByUserIdAndDateBetweenOrderByDateAscStartTimeAsc(
                    userId, cleanStart, cleanEnd);
        } else if (userId != null) {
            rows = studyScheduleRepository.findByUserIdOrderByDateAscStartTimeAsc(userId);
        } else if (hasRange) {
            rows = studyScheduleRepository.findByDateBetweenOrderByDateAscStartTimeAsc(cleanStart, cleanEnd);
        } else {
            rows = studyScheduleRepository.findAllByOrderByDateAscStartTimeAsc();
        }
        return enrichSchedules(rows, userId);
    }

    public StudySchedule createSchedule(StudySchedule schedule, Long userId) {
        if (schedule == null) {
            throw new IllegalArgumentException("Schedule payload is required.");
        }
        prepareSchedule(schedule, userId);
        return enrichSingle(studyScheduleRepository.save(schedule));
    }

    @Transactional
    public List<StudySchedule> createSchedulesBatch(List<StudySchedule> schedules, Long userId) {
        if (schedules == null || schedules.isEmpty()) {
            return List.of();
        }
        List<StudySchedule> prepared = new ArrayList<>();
        for (StudySchedule schedule : schedules) {
            if (schedule == null) {
                continue;
            }
            prepareSchedule(schedule, userId);
            prepared.add(schedule);
        }
        if (prepared.isEmpty()) {
            return List.of();
        }
        List<StudySchedule> saved = studyScheduleRepository.saveAll(prepared);
        return enrichSchedules(saved, userId);
    }

    public StudySchedule updateSchedule(Long scheduleId, StudySchedule updated) {
        if (scheduleId == null || updated == null) {
            return null;
        }
        StudySchedule existing = studyScheduleRepository.findById(scheduleId).orElse(null);
        if (existing == null) {
            return null;
        }

        if (updated.getUserId() != null && existing.getUserId() == null) {
            existing.setUserId(updated.getUserId());
        }
        if (normalizeOptionalText(updated.getClientId()) != null) {
            existing.setClientId(updated.getClientId().trim());
        }
        if (normalizeOptionalText(updated.getDate()) != null) {
            existing.setDate(updated.getDate().trim());
        }
        if (normalizeOptionalText(updated.getStartTime()) != null) {
            existing.setStartTime(updated.getStartTime().trim());
        }
        if (normalizeOptionalText(updated.getEndTime()) != null) {
            existing.setEndTime(updated.getEndTime().trim());
        }
        if (updated.getDurationMinutes() != null && updated.getDurationMinutes() > 0) {
            existing.setDurationMinutes(updated.getDurationMinutes());
        }
        if (normalizeOptionalText(updated.getTitle()) != null) {
            existing.setTitle(updated.getTitle().trim());
        }
        if (normalizeOptionalText(updated.getCode()) != null) {
            existing.setCode(updated.getCode().trim().toUpperCase(Locale.ROOT));
        }
        if (normalizeOptionalText(updated.getActivityType()) != null) {
            existing.setActivityType(updated.getActivityType().trim().toLowerCase(Locale.ROOT));
        }
        if (normalizeOptionalText(updated.getType()) != null) {
            existing.setType(updated.getType().trim());
        }
        if (updated.getAutoPlanned() != null) {
            existing.setAutoPlanned(updated.getAutoPlanned());
        }
        if (updated.isCompleted() != existing.isCompleted()) {
            existing.setCompleted(updated.isCompleted());
            existing.setCompletedAt(updated.isCompleted() ? LocalDateTime.now() : null);
        }

        String resolvedSourcesJson = resolveSourcesJson(updated);
        if (resolvedSourcesJson != null) {
            existing.setSourcesJson(resolvedSourcesJson);
        }

        return enrichSingle(studyScheduleRepository.save(existing));
    }

    public StudySchedule completeSchedule(Long scheduleId) {
        return completeSchedule(scheduleId, Boolean.TRUE);
    }

    @Transactional
    public StudySchedule completeSchedule(Long scheduleId, Boolean completedOverride) {
        if (scheduleId == null) {
            return null;
        }
        StudySchedule existing = studyScheduleRepository.findById(scheduleId).orElse(null);
        if (existing == null) {
            return null;
        }
        boolean nextCompleted = completedOverride == null || completedOverride;
        existing.setCompleted(nextCompleted);
        existing.setCompletedAt(
                nextCompleted
                        ? (existing.getCompletedAt() != null ? existing.getCompletedAt() : LocalDateTime.now())
                        : null);
        StudySchedule saved = studyScheduleRepository.save(existing);

        Long uid = saved.getUserId();
        List<StudyMaterial> materials = uid != null
                ? studyMaterialRepository.findByUserId(uid)
                : studyMaterialRepository.findAll();
        List<Topic> topics = uid != null
                ? topicRepository.findByUserId(uid)
                : topicRepository.findAll();
        applyLinkedMetadata(saved, materials, topics);

        Long linkedTopicId = saved.getTopicId();
        if (linkedTopicId != null) {
            topicRepository.findById(linkedTopicId).ifPresent((topic) -> {
                if (nextCompleted) {
                    if (!topic.isCompleted()) {
                        topic.setCompleted(true);
                        topicRepository.save(topic);
                    }
                } else if (topic.isCompleted() && !topicMatchesSchedule(topic, materials, true, saved.getScheduleId())) {
                    topic.setCompleted(false);
                    topicRepository.save(topic);
                }
            });
        }
        return enrichSingle(saved);
    }

    @Transactional
    public boolean deleteSchedule(Long scheduleId) {
        if (scheduleId == null) {
            return false;
        }
        StudySchedule existing = studyScheduleRepository.findById(scheduleId).orElse(null);
        if (existing == null) {
            return false;
        }

        Long uid = existing.getUserId();
        List<StudyMaterial> materials = uid != null
                ? studyMaterialRepository.findByUserId(uid)
                : studyMaterialRepository.findAll();
        List<Topic> topics = uid != null
                ? topicRepository.findByUserId(uid)
                : topicRepository.findAll();

        applyLinkedMetadata(existing, materials, topics);
        Long linkedTopicId = existing.getTopicId();

        studyScheduleRepository.deleteById(scheduleId);

        if (linkedTopicId != null) {
            topicRepository.findById(linkedTopicId).ifPresent((topic) -> {
                if (topic.isCompleted() && !topicMatchesSchedule(topic, materials, false, null)) {
                    topic.setCompleted(false);
                    topicRepository.save(topic);
                }
            });
        }
        return true;
    }

    private boolean topicMatchesSchedule(
            Topic topic,
            List<StudyMaterial> materials,
            boolean completedOnly,
            Long excludedScheduleId) {
        if (topic == null || topic.getTopicId() == null) {
            return false;
        }
        List<StudySchedule> remaining = topic.getUserId() != null
                ? studyScheduleRepository.findByUserId(topic.getUserId())
                : studyScheduleRepository.findAll();
        if (remaining.isEmpty()) {
            return false;
        }

        Long linkedMatId = null;
        String linkedFileName = null;
        for (StudyMaterial m : materials) {
            if (topic.getTopicId().equals(m.getTopicId())) {
                linkedMatId = m.getMaterialId();
                linkedFileName = m.getFileName();
                break;
            }
        }

        String topicKey = "\"topic:" + topic.getTopicId() + "\"";
        String materialKey = linkedMatId != null ? "\"material:" + linkedMatId + "\"" : null;
        String cleanTopicName = topic.getTopicName() == null
                ? ""
                : topic.getTopicName().trim().toLowerCase(Locale.ROOT);
        String cleanFileName = linkedFileName == null
                ? ""
                : linkedFileName.replaceFirst("\\.[^/.]+$", "").trim().toLowerCase(Locale.ROOT);

        for (StudySchedule schedule : remaining) {
            if (completedOnly && !schedule.isCompleted()) {
                continue;
            }
            if (excludedScheduleId != null && excludedScheduleId.equals(schedule.getScheduleId())) {
                continue;
            }
            String sourcesJson = schedule.getSourcesJson();
            if (sourcesJson != null) {
                if (sourcesJson.contains(topicKey)) {
                    return true;
                }
                if (materialKey != null && sourcesJson.contains(materialKey)) {
                    return true;
                }
            }
            String schedTitle = schedule.getTitle() == null
                    ? ""
                    : schedule.getTitle().trim().toLowerCase(Locale.ROOT);
            if (!cleanTopicName.isEmpty() && schedTitle.contains(cleanTopicName)) {
                return true;
            }
            if (!cleanFileName.isEmpty() && schedTitle.contains(cleanFileName)) {
                return true;
            }
        }
        return false;
    }

    @Transactional
    public int clearAutoPlannedSchedules(Long userId, String startDate, String endDate) {
        List<StudySchedule> candidates = getSchedules(userId, startDate, endDate);
        List<Topic> topics = userId != null
                ? topicRepository.findByUserId(userId)
                : topicRepository.findAll();

        List<Long> completedTopicIds = new ArrayList<>();
        List<String> completedTitles = new ArrayList<>();
        for (Topic topic : topics) {
            if (topic.isCompleted()) {
                if (topic.getTopicId() != null) {
                    completedTopicIds.add(topic.getTopicId());
                }
                if (topic.getTopicName() != null && !topic.getTopicName().isBlank()) {
                    completedTitles.add(topic.getTopicName().trim().toLowerCase(Locale.ROOT));
                }
            }
        }

        List<StudySchedule> toDelete = new ArrayList<>();
        for (StudySchedule schedule : candidates) {
            if (schedule.isCompleted()) {
                continue;
            }
            if (schedule.getTopicId() != null && completedTopicIds.contains(schedule.getTopicId())) {
                continue;
            }
            String cleanTitle = schedule.getTitle() == null
                    ? ""
                    : schedule.getTitle().trim().toLowerCase(Locale.ROOT);
            if (!cleanTitle.isEmpty() && completedTitles.contains(cleanTitle)) {
                continue;
            }

            boolean flaggedAuto = Boolean.TRUE.equals(schedule.getAutoPlanned());
            String cid = schedule.getClientId();
            boolean clientAuto = cid != null && cid.startsWith("auto-");
            if (flaggedAuto || clientAuto) {
                toDelete.add(schedule);
            }
        }
        if (toDelete.isEmpty()) {
            return 0;
        }
        studyScheduleRepository.deleteAll(toDelete);
        return toDelete.size();
    }

    private List<StudySchedule> enrichSchedules(List<StudySchedule> schedules, Long userId) {
        if (schedules == null || schedules.isEmpty()) {
            return schedules;
        }
        List<StudyMaterial> materials = userId != null
                ? studyMaterialRepository.findByUserId(userId)
                : studyMaterialRepository.findAll();
        List<Topic> topics = userId != null
                ? topicRepository.findByUserId(userId)
                : topicRepository.findAll();

        for (StudySchedule schedule : schedules) {
            applyLinkedMetadata(schedule, materials, topics);
        }
        return schedules;
    }

    private StudySchedule enrichSingle(StudySchedule schedule) {
        if (schedule == null) {
            return null;
        }
        Long uid = schedule.getUserId();
        List<StudyMaterial> materials = uid != null
                ? studyMaterialRepository.findByUserId(uid)
                : studyMaterialRepository.findAll();
        List<Topic> topics = uid != null
                ? topicRepository.findByUserId(uid)
                : topicRepository.findAll();
        applyLinkedMetadata(schedule, materials, topics);
        return schedule;
    }

    private void applyLinkedMetadata(
            StudySchedule schedule,
            List<StudyMaterial> materials,
            List<Topic> topics) {
        Long matchedMatId = null;
        Long matchedTopicId = null;

        if (schedule.getSourcesJson() != null && !schedule.getSourcesJson().isBlank()) {
            try {
                JsonNode arr = objectMapper.readTree(schedule.getSourcesJson());
                if (arr.isArray()) {
                    for (JsonNode src : arr) {
                        String key = src.path("key").asText("");
                        if (key.startsWith("material:") && matchedMatId == null) {
                            matchedMatId = parseIdSuffix(key.substring("material:".length()));
                        } else if (key.startsWith("topic:") && matchedTopicId == null) {
                            matchedTopicId = parseIdSuffix(key.substring("topic:".length()));
                        }
                    }
                }
            } catch (JsonProcessingException ignored) {
            }
        }

        StudyMaterial matchedMat = null;
        if (matchedMatId != null) {
            for (StudyMaterial m : materials) {
                if (matchedMatId.equals(m.getMaterialId())) {
                    matchedMat = m;
                    break;
                }
            }
        }

        if (matchedMat == null && matchedTopicId != null) {
            for (StudyMaterial m : materials) {
                if (matchedTopicId.equals(m.getTopicId())) {
                    matchedMat = m;
                    break;
                }
            }
        }

        if (matchedMat == null && schedule.getTitle() != null) {
            String cleanTitle = schedule.getTitle().trim().toLowerCase(Locale.ROOT);
            for (StudyMaterial m : materials) {
                String fname = m.getFileName() == null ? "" : m.getFileName().replaceFirst("\\.[^/.]+$", "").trim().toLowerCase(Locale.ROOT);
                if (!fname.isEmpty() && fname.equals(cleanTitle)) {
                    matchedMat = m;
                    break;
                }
            }
        }

        if (matchedTopicId == null && matchedMat != null && matchedMat.getTopicId() != null) {
            matchedTopicId = matchedMat.getTopicId();
        }
        if (matchedTopicId == null && schedule.getTitle() != null) {
            String cleanTitle = schedule.getTitle().trim().toLowerCase(Locale.ROOT);
            for (Topic t : topics) {
                if (t.getTopicName() != null && t.getTopicName().trim().toLowerCase(Locale.ROOT).equals(cleanTitle)) {
                    matchedTopicId = t.getTopicId();
                    break;
                }
            }
        }

        schedule.setTopicId(matchedTopicId);
        if (matchedMat != null) {
            schedule.setMaterialId(matchedMat.getMaterialId());
            schedule.setFileName(matchedMat.getFileName());
            schedule.setFileType(matchedMat.getFileType());
            schedule.setFileUrl(matchedMat.getFileUrl());
        }
    }

    private Long parseIdSuffix(String raw) {
        try {
            return Long.parseLong(raw.trim());
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private void prepareSchedule(StudySchedule schedule, Long fallbackUserId) {
        schedule.setScheduleId(null);
        if (schedule.getUserId() == null && fallbackUserId != null) {
            schedule.setUserId(fallbackUserId);
        }

        String title = normalizeOptionalText(schedule.getTitle());
        if (title == null) {
            throw new IllegalArgumentException("Study schedule title is required.");
        }
        schedule.setTitle(title);

        String date = normalizeOptionalText(schedule.getDate());
        schedule.setDate(date != null ? date : LocalDate.now().toString());

        String startTime = normalizeOptionalText(schedule.getStartTime());
        schedule.setStartTime(startTime != null ? startTime : "09:00");

        int duration = schedule.getDurationMinutes() != null && schedule.getDurationMinutes() > 0
                ? schedule.getDurationMinutes()
                : 60;
        schedule.setDurationMinutes(duration);

        String endTime = normalizeOptionalText(schedule.getEndTime());
        schedule.setEndTime(endTime != null ? endTime : computeEndTime(schedule.getStartTime(), duration));

        String activity = normalizeOptionalText(schedule.getActivityType());
        schedule.setActivityType(activity != null ? activity.toLowerCase(Locale.ROOT) : "review");

        String code = normalizeOptionalText(schedule.getCode());
        schedule.setCode(code != null ? code.toUpperCase(Locale.ROOT) : "STUDY");

        String type = normalizeOptionalText(schedule.getType());
        schedule.setType(type != null ? type : "study-block-card");

        String clientId = normalizeOptionalText(schedule.getClientId());
        schedule.setClientId(clientId);

        boolean autoFlag = Boolean.TRUE.equals(schedule.getAutoPlanned())
                || (clientId != null && clientId.startsWith("auto-"));
        schedule.setAutoPlanned(autoFlag);

        String resolvedSources = resolveSourcesJson(schedule);
        if (resolvedSources != null) {
            schedule.setSourcesJson(resolvedSources);
        } else if (schedule.getSourcesJson() == null) {
            schedule.setSourcesJson("[]");
        }
    }

    private String resolveSourcesJson(StudySchedule schedule) {
        String rawJson = normalizeOptionalText(schedule.getSourcesJson());
        if (rawJson != null) {
            return rawJson;
        }
        if (schedule.getSources() != null) {
            try {
                return objectMapper.writeValueAsString(schedule.getSources());
            } catch (JsonProcessingException ex) {
                return "[]";
            }
        }
        return null;
    }

    private String normalizeOptionalText(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String computeEndTime(String startTime, int durationMinutes) {
        try {
            String[] parts = startTime.split(":");
            int hh = Integer.parseInt(parts[0].trim());
            int mm = parts.length > 1 ? Integer.parseInt(parts[1].trim()) : 0;
            int total = ((hh * 60 + mm + Math.max(5, durationMinutes)) % 1440 + 1440) % 1440;
            return String.format(Locale.ROOT, "%02d:%02d", total / 60, total % 60);
        } catch (RuntimeException ex) {
            return "10:00";
        }
    }
}
