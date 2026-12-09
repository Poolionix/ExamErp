package com.csit321g2.teamthree.examerp.controller;

import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.csit321g2.teamthree.examerp.model.StudySchedule;
import com.csit321g2.teamthree.examerp.service.StudyScheduleService;

@RestController
@RequestMapping("/api/study-schedules")
public class StudyScheduleController {

    private final StudyScheduleService studyScheduleService;

    public StudyScheduleController(StudyScheduleService studyScheduleService) {
        this.studyScheduleService = studyScheduleService;
    }

    @GetMapping
    public List<StudySchedule> getStudySchedules(
            @RequestParam(required = false) Long userId,
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate) {
        return studyScheduleService.getSchedules(userId, startDate, endDate);
    }

    @PostMapping
    public ResponseEntity<?> createStudySchedule(
            @RequestBody StudySchedule schedule,
            @RequestParam(required = false) Long userId) {
        try {
            return ResponseEntity.ok(studyScheduleService.createSchedule(schedule, userId));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }

    @PostMapping("/batch")
    public ResponseEntity<?> createStudySchedulesBatch(
            @RequestBody List<StudySchedule> schedules,
            @RequestParam(required = false) Long userId) {
        try {
            return ResponseEntity.ok(studyScheduleService.createSchedulesBatch(schedules, userId));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
        }
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateStudySchedule(
            @PathVariable Long id,
            @RequestBody StudySchedule schedule) {
        StudySchedule updated = studyScheduleService.updateSchedule(id, schedule);
        if (updated == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Study schedule not found."));
        }
        return ResponseEntity.ok(updated);
    }

    @PatchMapping("/{id}/complete")
    public ResponseEntity<?> completeStudySchedule(
            @PathVariable Long id,
            @RequestParam(required = false) Boolean completed,
            @RequestBody(required = false) Map<String, Object> body) {
        Boolean targetCompleted = completed;
        if (targetCompleted == null && body != null && body.get("completed") instanceof Boolean flag) {
            targetCompleted = flag;
        }
        StudySchedule updated = studyScheduleService.completeSchedule(id, targetCompleted);
        if (updated == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Study schedule not found."));
        }
        return ResponseEntity.ok(updated);
    }

    @DeleteMapping("/auto-plan")
    public ResponseEntity<Map<String, Object>> clearAutoPlannedSchedules(
            @RequestParam(required = false) Long userId,
            @RequestParam(required = false) String startDate,
            @RequestParam(required = false) String endDate) {
        int deletedCount = studyScheduleService.clearAutoPlannedSchedules(userId, startDate, endDate);
        return ResponseEntity.ok(Map.of("deletedCount", deletedCount));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteStudySchedule(@PathVariable Long id) {
        boolean deleted = studyScheduleService.deleteSchedule(id);
        if (!deleted) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("message", "Study schedule not found."));
        }
        return ResponseEntity.ok("Study schedule deleted successfully.");
    }
}
