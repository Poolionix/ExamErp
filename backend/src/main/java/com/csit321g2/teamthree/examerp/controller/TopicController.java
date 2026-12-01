package com.csit321g2.teamthree.examerp.controller;

import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.csit321g2.teamthree.examerp.model.Topic;
import com.csit321g2.teamthree.examerp.service.TopicService;

@RestController
@RequestMapping("/api/topics")
public class TopicController {

    private final TopicService topicService;

    public TopicController(TopicService topicService) {
        this.topicService = topicService;
    }

    @GetMapping
    public List<Topic> getAllTopics(@RequestParam(required = false) Long userId) {
        return topicService.getTopicsByUserId(userId);
    }

    @PostMapping
    public Topic createTopic(
            @RequestBody Topic topic,
            @RequestParam(required = false) Long userId) {
        if (userId != null && topic.getUserId() == null) {
            topic.setUserId(userId);
        }
        return topicService.saveTopic(topic);
    }
}