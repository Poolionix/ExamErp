package com.csit321g2.teamthree.examerp.controller;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.csit321g2.teamthree.examerp.service.AdminService;
import com.csit321g2.teamthree.examerp.service.QuizAttemptService;

@RestController
@RequestMapping("/api/admin")
public class AdminController {

    private final AdminService adminService;
    private final QuizAttemptService quizAttemptService;

    public AdminController(AdminService adminService, QuizAttemptService quizAttemptService) {
        this.adminService = adminService;
        this.quizAttemptService = quizAttemptService;
    }

    @GetMapping("/overview")
    public ResponseEntity<?> getOverview(
            @RequestHeader(value = "X-Admin-User-Id", required = false) Long adminUserId,
            @RequestParam(value = "days", defaultValue = "30") int days) {
        try {
            adminService.verifyAdminAccess(adminUserId);
            return ResponseEntity.ok(adminService.getOverview(days));
        } catch (SecurityException ex) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
        }
    }

    @GetMapping("/users")
    public ResponseEntity<?> getUsers(
            @RequestHeader(value = "X-Admin-User-Id", required = false) Long adminUserId,
            @RequestParam(value = "search", required = false) String search,
            @RequestParam(value = "status", defaultValue = "all") String status,
            @RequestParam(value = "role", defaultValue = "all") String role) {
        try {
            adminService.verifyAdminAccess(adminUserId);
            return ResponseEntity.ok(adminService.getUsers(search, status, role));
        } catch (SecurityException ex) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
        }
    }

    @PatchMapping("/users/{id}/status")
    public ResponseEntity<?> updateUserStatus(
            @RequestHeader(value = "X-Admin-User-Id", required = false) Long adminUserId,
            @PathVariable("id") Long id,
            @RequestBody(required = false) Map<String, Object> payload) {
        try {
            adminService.verifyAdminAccess(adminUserId);
            Boolean activeOverride = null;
            if (payload != null && payload.containsKey("active") && payload.get("active") instanceof Boolean b) {
                activeOverride = b;
            }
            return ResponseEntity.ok(adminService.updateUserStatus(id, activeOverride));
        } catch (SecurityException ex) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
        } catch (IllegalArgumentException ex) {
            HttpStatus status = ex.getMessage() != null && ex.getMessage().contains("not found")
                    ? HttpStatus.NOT_FOUND
                    : HttpStatus.BAD_REQUEST;
            return ResponseEntity.status(status).body(Map.of("message", ex.getMessage()));
        }
    }

    @DeleteMapping("/users/{id}")
    public ResponseEntity<?> deleteUser(
            @RequestHeader(value = "X-Admin-User-Id", required = false) Long adminUserId,
            @PathVariable("id") Long id) {
        try {
            adminService.verifyAdminAccess(adminUserId);
            adminService.deleteUserAccount(id);
            return ResponseEntity.ok(Map.of("message", "User deleted successfully."));
        } catch (SecurityException ex) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
        } catch (IllegalArgumentException ex) {
            HttpStatus status = ex.getMessage() != null && ex.getMessage().contains("not found")
                    ? HttpStatus.NOT_FOUND
                    : HttpStatus.BAD_REQUEST;
            return ResponseEntity.status(status).body(Map.of("message", ex.getMessage()));
        }
    }

    @GetMapping("/materials")
    public ResponseEntity<?> getMaterials(
            @RequestHeader(value = "X-Admin-User-Id", required = false) Long adminUserId,
            @RequestParam(value = "search", required = false) String search,
            @RequestParam(value = "readiness", defaultValue = "all") String readiness,
            @RequestParam(value = "moderation", defaultValue = "all") String moderation) {
        try {
            adminService.verifyAdminAccess(adminUserId);
            return ResponseEntity.ok(adminService.getMaterials(search, readiness, moderation));
        } catch (SecurityException ex) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
        }
    }

    @PatchMapping("/materials/{id}/moderation")
    public ResponseEntity<?> updateMaterialModeration(
            @RequestHeader(value = "X-Admin-User-Id", required = false) Long adminUserId,
            @PathVariable("id") Long id,
            @RequestBody(required = false) Map<String, String> payload) {
        try {
            adminService.verifyAdminAccess(adminUserId);
            String requestedStatus = payload != null ? payload.get("moderationStatus") : null;
            return ResponseEntity.ok(adminService.updateMaterialModeration(id, requestedStatus));
        } catch (SecurityException ex) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", ex.getMessage()));
        }
    }

    @DeleteMapping("/materials/{id}")
    public ResponseEntity<?> deleteMaterial(
            @RequestHeader(value = "X-Admin-User-Id", required = false) Long adminUserId,
            @PathVariable("id") Long id) {
        try {
            adminService.verifyAdminAccess(adminUserId);
            adminService.deleteMaterial(id);
            return ResponseEntity.ok(Map.of("message", "Study material deleted successfully."));
        } catch (SecurityException ex) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
        } catch (IllegalArgumentException ex) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", ex.getMessage()));
        }
    }

    @GetMapping("/quiz-logs")
    public ResponseEntity<?> getQuizLogs(
            @RequestHeader(value = "X-Admin-User-Id", required = false) Long adminUserId) {
        try {
            adminService.verifyAdminAccess(adminUserId);
            return ResponseEntity.ok(adminService.getQuizLogs());
        } catch (SecurityException ex) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
        }
    }

    @GetMapping("/quiz-attempts")
    public ResponseEntity<?> getQuizAttempts(
            @RequestHeader(value = "X-Admin-User-Id", required = false) Long adminUserId) {
        try {
            adminService.verifyAdminAccess(adminUserId);
            return ResponseEntity.ok(quizAttemptService.getAllAttemptsForAdmin());
        } catch (SecurityException ex) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
        }
    }
}
