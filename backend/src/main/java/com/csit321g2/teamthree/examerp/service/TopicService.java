package com.csit321g2.teamthree.examerp.service;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.springframework.stereotype.Service;

import com.csit321g2.teamthree.examerp.model.StudyMaterial;
import com.csit321g2.teamthree.examerp.model.StudySchedule;
import com.csit321g2.teamthree.examerp.model.Topic;
import com.csit321g2.teamthree.examerp.repository.StudyMaterialRepository;
import com.csit321g2.teamthree.examerp.repository.StudyScheduleRepository;
import com.csit321g2.teamthree.examerp.repository.TopicRepository;

@Service
public class TopicService {

    private final TopicRepository topicRepository;
    private final StudyMaterialRepository studyMaterialRepository;
    private final StudyScheduleRepository studyScheduleRepository;

    public TopicService(
            TopicRepository topicRepository,
            StudyMaterialRepository studyMaterialRepository,
            StudyScheduleRepository studyScheduleRepository) {
        this.topicRepository = topicRepository;
        this.studyMaterialRepository = studyMaterialRepository;
        this.studyScheduleRepository = studyScheduleRepository;
    }

    public List<Topic> getAllTopics() {
        return enrichWithMaterials(topicRepository.findAll(), null);
    }

    public List<Topic> getTopicsByUserId(Long userId) {
        if (userId == null) {
            return getAllTopics();
        }
        return enrichWithMaterials(topicRepository.findByUserId(userId), userId);
    }

    public Topic saveTopic(Topic topic) {
        if (topic == null) {
            throw new IllegalArgumentException("Topic payload is required.");
        }
        Long requestedMaterialId = topic.getMaterialId();
        String cleanName = topic.getTopicName() == null ? "" : topic.getTopicName().trim();

        List<Topic> existingTopics = topic.getUserId() != null
                ? topicRepository.findByUserId(topic.getUserId())
                : topicRepository.findAll();

        Topic matchedExisting = null;
        if (requestedMaterialId != null) {
            StudyMaterial mat = studyMaterialRepository.findById(requestedMaterialId).orElse(null);
            if (mat != null && mat.getTopicId() != null) {
                matchedExisting = topicRepository.findById(mat.getTopicId()).orElse(null);
            }
        }
        if (matchedExisting == null && !cleanName.isEmpty()) {
            for (Topic existing : existingTopics) {
                if (existing.getTopicName() != null
                        && existing.getTopicName().trim().equalsIgnoreCase(cleanName)) {
                    matchedExisting = existing;
                    break;
                }
            }
        }

        Topic saved = matchedExisting != null ? matchedExisting : topicRepository.save(topic);
        if (matchedExisting != null && !topic.isCompleted()) {
            Long checkTid = matchedExisting.getTopicId();
            boolean hasAnyMaterial = studyMaterialRepository.findAll().stream()
                    .anyMatch((m) -> checkTid != null && checkTid.equals(m.getTopicId()));
            if (!hasAnyMaterial && matchedExisting.isCompleted()) {
                matchedExisting.setCompleted(false);
                saved = topicRepository.save(matchedExisting);
            }
        }
        final Long resolvedTopicId = saved.getTopicId();
        if (requestedMaterialId != null && resolvedTopicId != null) {
            studyMaterialRepository.findById(requestedMaterialId).ifPresent((mat) -> {
                if (mat.getTopicId() == null) {
                    mat.setTopicId(resolvedTopicId);
                    studyMaterialRepository.save(mat);
                }
            });
        }
        return enrichSingle(saved);
    }

    public Topic updateCompletion(Long topicId, boolean completed) {
        Topic existing = topicRepository.findById(topicId).orElse(null);
        if (existing == null) {
            return null;
        }
        if (completed && !hasCalendarSession(existing)) {
            throw new IllegalStateException(
                    "Schedule this topic in the Study Calendar first before marking it as completed.");
        }
        existing.setCompleted(completed);
        Topic saved = topicRepository.save(existing);
        return enrichSingle(saved);
    }

    private boolean hasCalendarSession(Topic topic) {
        if (topic == null || topic.getTopicId() == null) {
            return false;
        }
        List<StudySchedule> schedules = topic.getUserId() != null
                ? studyScheduleRepository.findByUserId(topic.getUserId())
                : studyScheduleRepository.findAll();
        if (schedules.isEmpty()) {
            return false;
        }

        Topic enriched = enrichSingle(topic);
        String topicKey = "\"topic:" + topic.getTopicId() + "\"";
        String materialKey = enriched.getMaterialId() != null
                ? "\"material:" + enriched.getMaterialId() + "\""
                : null;
        String cleanTopicName = topic.getTopicName() == null
                ? ""
                : topic.getTopicName().trim().toLowerCase(Locale.ROOT);
        String cleanFileName = enriched.getFileName() == null
                ? ""
                : enriched.getFileName().replaceFirst("\\.[^/.]+$", "").trim().toLowerCase(Locale.ROOT);

        for (StudySchedule schedule : schedules) {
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

    public Map<String, Object> getDashboardSummary(Long userId) {
        List<Topic> topics = userId == null
                ? topicRepository.findAll()
                : topicRepository.findByUserId(userId);
        long totalActiveTopics = topics.size();
        long completedTopics = topics.stream().filter(Topic::isCompleted).count();
        int overallCompletion = totalActiveTopics == 0
                ? 0
                : (int) Math.round((completedTopics * 100.0) / totalActiveTopics);

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("completedTopics", completedTopics);
        summary.put("totalActiveTopics", totalActiveTopics);
        summary.put("overallCompletion", overallCompletion);
        return summary;
    }

    private List<Topic> enrichWithMaterials(List<Topic> topics, Long userId) {
        List<StudyMaterial> materials = userId == null
                ? studyMaterialRepository.findAll()
                : studyMaterialRepository.findByUserId(userId);

        Map<Long, StudyMaterial> materialByTopicId = new HashMap<>();
        for (StudyMaterial mat : materials) {
            if (mat.getTopicId() != null) {
                materialByTopicId.putIfAbsent(mat.getTopicId(), mat);
            }
        }

        for (Topic topic : topics) {
            applyMaterialMetadata(topic, materialByTopicId.get(topic.getTopicId()));
        }
        return topics;
    }

    private Topic enrichSingle(Topic topic) {
        if (topic == null || topic.getTopicId() == null) {
            return topic;
        }
        List<StudyMaterial> candidates = topic.getUserId() != null
                ? studyMaterialRepository.findByUserId(topic.getUserId())
                : studyMaterialRepository.findAll();
        StudyMaterial matched = candidates.stream()
                .filter(m -> topic.getTopicId().equals(m.getTopicId()))
                .findFirst()
                .orElse(null);
        applyMaterialMetadata(topic, matched);
        return topic;
    }

    private void applyMaterialMetadata(Topic topic, StudyMaterial material) {
        if (topic == null || material == null) {
            return;
        }
        topic.setMaterialId(material.getMaterialId());
        topic.setFileName(material.getFileName());
        topic.setFileType(material.getFileType());
        topic.setFileUrl(material.getFileUrl());
    }
}
