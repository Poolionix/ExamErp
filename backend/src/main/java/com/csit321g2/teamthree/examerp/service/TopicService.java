package com.csit321g2.teamthree.examerp.service;

import java.util.List;

import org.springframework.stereotype.Service;

import com.csit321g2.teamthree.examerp.model.Topic;
import com.csit321g2.teamthree.examerp.repository.TopicRepository;

@Service
public class TopicService {

    private final TopicRepository topicRepository;

    public TopicService(TopicRepository topicRepository) {
        this.topicRepository = topicRepository;
    }

    public List<Topic> getAllTopics() {
        return topicRepository.findAll();
    }

    public List<Topic> getTopicsByUserId(Long userId) {
        if (userId == null) {
            return topicRepository.findAll();
        }
        return topicRepository.findByUserId(userId);
    }

    public Topic saveTopic(Topic topic) {
        return topicRepository.save(topic);
    }
}