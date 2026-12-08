package com.csit321g2.teamthree.examerp.service;

import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.csit321g2.teamthree.examerp.model.ExamProfile;
import com.csit321g2.teamthree.examerp.model.QuizAttempt;
import com.csit321g2.teamthree.examerp.model.Topic;
import com.csit321g2.teamthree.examerp.repository.ExamProfileRepository;
import com.csit321g2.teamthree.examerp.repository.QuizAttemptRepository;
import com.csit321g2.teamthree.examerp.repository.TopicRepository;

@Service
public class ExamProfileService {

    private final ExamProfileRepository examProfileRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final TopicRepository topicRepository;

    public ExamProfileService(
            ExamProfileRepository examProfileRepository,
            QuizAttemptRepository quizAttemptRepository,
            TopicRepository topicRepository) {
        this.examProfileRepository = examProfileRepository;
        this.quizAttemptRepository = quizAttemptRepository;
        this.topicRepository = topicRepository;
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

    @Transactional
    public void deleteExamProfile(Long id) {
        if (id == null || !examProfileRepository.existsById(id)) {
            return;
        }
        List<QuizAttempt> linkedAttempts = quizAttemptRepository.findByExamProfile_ProfileId(id);
        if (!linkedAttempts.isEmpty()) {
            for (QuizAttempt attempt : linkedAttempts) {
                attempt.setExamProfile(null);
            }
            quizAttemptRepository.saveAll(linkedAttempts);
        }
        List<Topic> linkedTopics = topicRepository.findByExamProfile_ProfileId(id);
        if (!linkedTopics.isEmpty()) {
            for (Topic topic : linkedTopics) {
                topic.setExamProfile(null);
            }
            topicRepository.saveAll(linkedTopics);
        }
        examProfileRepository.deleteById(id);
    }
}