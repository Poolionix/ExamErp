package com.csit321g2.teamthree.examerp.service;

import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Service;

import com.csit321g2.teamthree.examerp.model.ExamProfile;
import com.csit321g2.teamthree.examerp.model.QuizAttempt;
import com.csit321g2.teamthree.examerp.repository.ExamProfileRepository;
import com.csit321g2.teamthree.examerp.repository.QuizAttemptRepository;

@Service
public class ExamProfileService {

    private final ExamProfileRepository examProfileRepository;
    private final QuizAttemptRepository quizAttemptRepository;

    public ExamProfileService(
            ExamProfileRepository examProfileRepository,
            QuizAttemptRepository quizAttemptRepository) {
        this.examProfileRepository = examProfileRepository;
        this.quizAttemptRepository = quizAttemptRepository;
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
        List<QuizAttempt> linkedAttempts = quizAttemptRepository.findByExamProfile_ProfileId(id);
        if (!linkedAttempts.isEmpty()) {
            for (QuizAttempt attempt : linkedAttempts) {
                attempt.setExamProfile(null);
            }
            quizAttemptRepository.saveAll(linkedAttempts);
        }
        examProfileRepository.deleteById(id);
    }
}