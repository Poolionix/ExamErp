package com.csit321g2.teamthree.examerp.service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.csit321g2.teamthree.examerp.model.StudySchedule;
import com.csit321g2.teamthree.examerp.repository.StudyScheduleRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

@Service
public class StudyScheduleService {

    private final StudyScheduleRepository studyScheduleRepository;
    private final ObjectMapper objectMapper;

    public StudyScheduleService(StudyScheduleRepository studyScheduleRepository) {
        this.studyScheduleRepository = studyScheduleRepository;
        this.objectMapper = new ObjectMapper();
    }

    public List<StudySchedule> getSchedules(Long userId, String startDate, String endDate) {
        String cleanStart = normalizeOptionalText(startDate);
        String cleanEnd = normalizeOptionalText(endDate);
        boolean hasRange = cleanStart != null && cleanEnd != null;

        if (userId != null && hasRange) {
            return studyScheduleRepository.findByUserIdAndDateBetweenOrderByDateAscStartTimeAsc(
                    userId, cleanStart, cleanEnd);
        }
        if (userId != null) {
            return studyScheduleRepository.findByUserIdOrderByDateAscStartTimeAsc(userId);
        }
        if (hasRange) {
            return studyScheduleRepository.findByDateBetweenOrderByDateAscStartTimeAsc(cleanStart, cleanEnd);
        }
        return studyScheduleRepository.findAllByOrderByDateAscStartTimeAsc();
    }

    public StudySchedule createSchedule(StudySchedule schedule, Long userId) {
        if (schedule == null) {
            throw new IllegalArgumentException("Schedule payload is required.");
        }
        prepareSchedule(schedule, userId);
        return studyScheduleRepository.save(schedule);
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
        return studyScheduleRepository.saveAll(prepared);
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

        String resolvedSourcesJson = resolveSourcesJson(updated);
        if (resolvedSourcesJson != null) {
            existing.setSourcesJson(resolvedSourcesJson);
        }

        return studyScheduleRepository.save(existing);
    }

    public boolean deleteSchedule(Long scheduleId) {
        if (scheduleId == null || !studyScheduleRepository.existsById(scheduleId)) {
            return false;
        }
        studyScheduleRepository.deleteById(scheduleId);
        return true;
    }

    @Transactional
    public int clearAutoPlannedSchedules(Long userId, String startDate, String endDate) {
        List<StudySchedule> candidates = getSchedules(userId, startDate, endDate);
        List<StudySchedule> toDelete = new ArrayList<>();
        for (StudySchedule schedule : candidates) {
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
