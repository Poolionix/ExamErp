package com.csit321g2.teamthree.examerp.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.csit321g2.teamthree.examerp.model.Topic;
import com.csit321g2.teamthree.examerp.service.TopicService;

@RestController
@RequestMapping("/api")
public class TopicController {

    private final TopicService topicService;

    public TopicController(TopicService topicService) {
        this.topicService = topicService;
    }

    @GetMapping("/topics")
    public List<Topic> getAllTopics(@RequestParam(required = false) Long userId) {
        return topicService.getTopicsByUserId(userId);
    }

    @PostMapping("/topics")
    public Topic createTopic(
            @RequestBody Topic topic,
            @RequestParam(required = false) Long userId) {
        if (userId != null && topic.getUserId() == null) {
            topic.setUserId(userId);
        }
        return topicService.saveTopic(topic);
    }

    @PatchMapping("/topics/{id}/completion")
    public ResponseEntity<?> updateTopicCompletion(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> payload) {
        if (payload == null || !payload.containsKey("completed")) {
            return ResponseEntity.badRequest().body(Map.of("message", "completed boolean field is required."));
        }
        Object rawCompleted = payload.get("completed");
        boolean completed = rawCompleted instanceof Boolean b
                ? b
                : Boolean.parseBoolean(String.valueOf(rawCompleted));

        try {
            Topic updated = topicService.updateCompletion(id, completed);
            if (updated == null) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("message", "Topic not found."));
            }
            return ResponseEntity.ok(updated);
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("message", ex.getMessage()));
        }
    }

    @GetMapping({"/topics/summary", "/dashboard/summary"})
    public Map<String, Object> getDashboardSummary(@RequestParam(required = false) Long userId) {
        return topicService.getDashboardSummary(userId);
    }
}
