package com.csit321g2.teamthree.examerp.controller;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.csit321g2.teamthree.examerp.service.QuizAttemptService;

@RestController
@RequestMapping("/api")
public class QuizAttemptController {

    private final QuizAttemptService quizAttemptService;

    public QuizAttemptController(QuizAttemptService quizAttemptService) {
        this.quizAttemptService = quizAttemptService;
    }

    @PostMapping({"/student/quiz-history", "/quizzes/history"})
    public ResponseEntity<?> recordQuizAttempt(
            @RequestHeader(value = "X-User-Id", required = false) Long headerUserId,
            @RequestParam(value = "userId", required = false) Long queryUserId,
            @RequestBody(required = false) Map<String, Object> payload) {
        try {
            Long effectiveUserId = resolveUserId(headerUserId, queryUserId, payload);
            return ResponseEntity.ok(quizAttemptService.recordAttempt(effectiveUserId, payload));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", ex.getMessage()));
        }
    }

    @GetMapping({"/student/quiz-history", "/quizzes/history"})
    public ResponseEntity<?> getStudentQuizHistory(
            @RequestHeader(value = "X-User-Id", required = false) Long headerUserId,
            @RequestParam(value = "userId", required = false) Long queryUserId,
            @RequestParam(value = "examProfile", required = false) String examProfile,
            @RequestParam(value = "topic", required = false) String topic) {
        try {
            Long effectiveUserId = headerUserId != null ? headerUserId : queryUserId;
            return ResponseEntity.ok(quizAttemptService.getStudentHistory(effectiveUserId, examProfile, topic));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", ex.getMessage()));
        }
    }

    private Long resolveUserId(Long headerUserId, Long queryUserId, Map<String, Object> payload) {
        if (headerUserId != null) {
            return headerUserId;
        }
        if (queryUserId != null) {
            return queryUserId;
        }
        if (payload != null && payload.get("userId") != null) {
            Object raw = payload.get("userId");
            if (raw instanceof Number number) {
                return number.longValue();
            }
            try {
                return Long.parseLong(String.valueOf(raw).trim());
            } catch (NumberFormatException ex) {
                return null;
            }
        }
        return null;
    }
}
