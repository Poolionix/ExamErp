package com.csit321g2.teamthree.examerp.controller;

import java.util.List;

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

import com.csit321g2.teamthree.examerp.model.StudyMaterial;
import com.csit321g2.teamthree.examerp.service.StudyMaterialService;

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

    @DeleteMapping("/{id}")
    public ResponseEntity<String> deleteMaterial(@PathVariable Long id) {
        studyMaterialService.deleteMaterial(id);
        return ResponseEntity.ok("Material deleted successfully with ID: " + id);
    }
}