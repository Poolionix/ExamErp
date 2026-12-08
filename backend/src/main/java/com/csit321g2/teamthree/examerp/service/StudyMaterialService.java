package com.csit321g2.teamthree.examerp.service;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.stereotype.Service;

import com.csit321g2.teamthree.examerp.model.StudyMaterial;
import com.csit321g2.teamthree.examerp.repository.StudyMaterialRepository;

@Service
public class StudyMaterialService {

    private final StudyMaterialRepository studyMaterialRepository;

    public StudyMaterialService(StudyMaterialRepository studyMaterialRepository) {
        this.studyMaterialRepository = studyMaterialRepository;
    }

    public List<StudyMaterial> getAllMaterials() {
        return studyMaterialRepository.findAll();
    }

    public List<StudyMaterial> getMaterialsByUserId(Long userId) {
        if (userId == null) {
            return studyMaterialRepository.findAll();
        }
        return studyMaterialRepository.findByUserId(userId);
    }

    public StudyMaterial getMaterialById(Long id) {
        return studyMaterialRepository.findById(id).orElse(null);
    }

    public StudyMaterial saveMaterial(StudyMaterial material) {
        if (material.getUploadedAt() == null) {
            material.setUploadedAt(LocalDateTime.now());
        }
        if (material.getModerationStatus() == null || material.getModerationStatus().isBlank()) {
            boolean ready = material.getExtractedText() != null && material.getExtractedText().trim().length() >= 25;
            material.setModerationStatus(ready ? "Approved" : "Flagged for review");
        }
        return studyMaterialRepository.save(material);
    }

    public void deleteMaterial(Long id) {
        studyMaterialRepository.deleteById(id);
    }
}