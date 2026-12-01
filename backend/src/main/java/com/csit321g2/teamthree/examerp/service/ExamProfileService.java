package com.csit321g2.teamthree.examerp.service;

import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Service;

import com.csit321g2.teamthree.examerp.model.ExamProfile;
import com.csit321g2.teamthree.examerp.repository.ExamProfileRepository;

@Service
public class ExamProfileService {

    private final ExamProfileRepository examProfileRepository;

    public ExamProfileService(ExamProfileRepository examProfileRepository) {
        this.examProfileRepository = examProfileRepository;
    }

    public List<ExamProfile> getAllExamProfiles() {
        return examProfileRepository.findAll();
    }

    public List<ExamProfile> getExamProfilesByUserId(Long userId) {
        if (userId == null) {
            return examProfileRepository.findAll();
        }
        return examProfileRepository.findByUser_Id(userId);
    }

    public ExamProfile saveExamProfile(ExamProfile examProfile) {
        return examProfileRepository.save(examProfile);
    }

    public Optional<ExamProfile> getExamProfileById(Long id) {
        return examProfileRepository.findById(id);
    }

    public ExamProfile updateExamProfile(Long id, ExamProfile updatedProfile) {
        ExamProfile existing = examProfileRepository.findById(id).orElse(null);
        if (existing == null || updatedProfile == null) {
            return null;
        }
        if (updatedProfile.getExamName() != null && !updatedProfile.getExamName().isBlank()) {
            existing.setExamName(updatedProfile.getExamName());
        }
        if (updatedProfile.getExamDate() != null) {
            existing.setExamDate(updatedProfile.getExamDate());
        }
        return examProfileRepository.save(existing);
    }

    public void deleteExamProfile(Long id) {
        examProfileRepository.deleteById(id);
    }
}