package com.csit321g2.teamthree.examerp.service;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;

import com.csit321g2.teamthree.examerp.model.StudyMaterial;
import com.csit321g2.teamthree.examerp.model.Topic;
import com.csit321g2.teamthree.examerp.repository.StudyMaterialRepository;
import com.csit321g2.teamthree.examerp.repository.TopicRepository;

@Service
public class TopicService {

    private final TopicRepository topicRepository;
    private final StudyMaterialRepository studyMaterialRepository;

    public TopicService(
            TopicRepository topicRepository,
            StudyMaterialRepository studyMaterialRepository) {
        this.topicRepository = topicRepository;
        this.studyMaterialRepository = studyMaterialRepository;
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
        Topic saved = topicRepository.save(topic);
        return enrichSingle(saved);
    }

    public Topic updateCompletion(Long topicId, boolean completed) {
        Topic existing = topicRepository.findById(topicId).orElse(null);
        if (existing == null) {
            return null;
        }
        existing.setCompleted(completed);
        Topic saved = topicRepository.save(existing);
        return enrichSingle(saved);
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
