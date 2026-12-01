package com.csit321g2.teamthree.examerp.controller;

import java.util.List;
import java.util.Optional;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.csit321g2.teamthree.examerp.model.ExamProfile;
import com.csit321g2.teamthree.examerp.service.ExamProfileService;

@RestController
@RequestMapping("/api/exam-profiles")
public class ExamProfileController {

    private final ExamProfileService examProfileService;

    public ExamProfileController(ExamProfileService examProfileService) {
        this.examProfileService = examProfileService;
    }

    @GetMapping
    public List<ExamProfile> getAllExamProfiles(@RequestParam(required = false) Long userId) {
        return examProfileService.getExamProfilesByUserId(userId);
    }

    @PostMapping
    public ExamProfile createExamProfile(@RequestBody ExamProfile examProfile) {
        return examProfileService.saveExamProfile(examProfile);
    }

    @GetMapping("/{id}")
    public Optional<ExamProfile> getExamProfileById(@PathVariable Long id) {
        return examProfileService.getExamProfileById(id);
    }

    @PutMapping("/{id}")
    public ResponseEntity<ExamProfile> updateExamProfile(
            @PathVariable Long id,
            @RequestBody ExamProfile examProfile) {
        ExamProfile updated = examProfileService.updateExamProfile(id, examProfile);
        if (updated == null) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(updated);
    }

    @DeleteMapping("/{id}")
    public String deleteExamProfile(@PathVariable Long id) {
        examProfileService.deleteExamProfile(id);
        return "Exam profile successfully deleted with ID: " + id;
    }
}