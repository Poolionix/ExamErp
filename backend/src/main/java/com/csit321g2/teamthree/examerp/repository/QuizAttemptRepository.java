package com.csit321g2.teamthree.examerp.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.csit321g2.teamthree.examerp.model.QuizAttempt;

public interface QuizAttemptRepository extends JpaRepository<QuizAttempt, Long> {

    List<QuizAttempt> findByUser_IdOrderByCompletedAtDesc(Long userId);

    List<QuizAttempt> findAllByOrderByCompletedAtDesc();

    List<QuizAttempt> findByUser_Id(Long userId);

    List<QuizAttempt> findByExamProfile_ProfileId(Long profileId);
}
