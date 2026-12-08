package com.csit321g2.teamthree.examerp.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.csit321g2.teamthree.examerp.model.QuizGenerationLog;

public interface QuizGenerationLogRepository extends JpaRepository<QuizGenerationLog, Long> {
    List<QuizGenerationLog> findAllByOrderByCreatedAtDesc();
}
