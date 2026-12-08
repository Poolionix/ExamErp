package com.csit321g2.teamthree.examerp.controller;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.csit321g2.teamthree.examerp.model.StudyMaterial;
import com.csit321g2.teamthree.examerp.service.StudyMaterialService;
import com.csit321g2.teamthree.examerp.service.StudyMaterialService.ViewableMaterial;

@RestController
@RequestMapping("/api/materials")
public class StudyMaterialController {

    private final StudyMaterialService studyMaterialService;

    public StudyMaterialController(StudyMaterialService studyMaterialService) {
        this.studyMaterialService = studyMaterialService;
    }

    @GetMapping
    public List<StudyMaterial> getAllMaterials(@RequestParam(required = false) Long userId) {
        return studyMaterialService.getMaterialsByUserId(userId);
    }

    @GetMapping("/{id}")
    public StudyMaterial getMaterialById(@PathVariable Long id) {
        return studyMaterialService.getMaterialById(id);
    }

    @GetMapping("/{id}/view")
    public ResponseEntity<Resource> viewMaterial(@PathVariable Long id) {
        ViewableMaterial viewable = studyMaterialService.loadViewableMaterial(id);
        if (viewable == null || viewable.resource() == null) {
            return ResponseEntity.notFound().build();
        }

        ContentDisposition disposition = ContentDisposition.inline()
                .filename(viewable.fileName(), StandardCharsets.UTF_8)
                .build();

        return ResponseEntity.ok()
                .contentType(viewable.mediaType())
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .body(viewable.resource());
    }

    @PostMapping
    public ResponseEntity<StudyMaterial> createMaterial(
            @RequestBody StudyMaterial material,
            @RequestParam(required = false) Long userId) {
        if (userId != null && material.getUserId() == null) {
            material.setUserId(userId);
        }
        StudyMaterial saved = studyMaterialService.saveMaterial(material);
        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    @PostMapping("/upload")
    public ResponseEntity<?> uploadMaterial(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "userId", required = false) Long userId,
            @RequestParam(value = "topicId", required = false) Long topicId,
            @RequestParam(value = "courseCode", required = false) String courseCode,
            @RequestParam(value = "extractedText", required = false) String extractedText) {
        if (file == null || file.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Please choose a file to upload."));
        }
        try {
            StudyMaterial saved = studyMaterialService.storeUploadedMaterial(
                    file, userId, topicId, courseCode, extractedText);
            return ResponseEntity.status(HttpStatus.CREATED).body(saved);
        } catch (IOException ex) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("message", "Failed to store material file: " + ex.getMessage()));
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<String> deleteMaterial(@PathVariable Long id) {
        studyMaterialService.deleteMaterial(id);
        return ResponseEntity.ok("Material deleted successfully with ID: " + id);
    }
}
