package com.csit321g2.teamthree.examerp.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.csit321g2.teamthree.examerp.model.ExamProfile;

public interface ExamProfileRepository extends JpaRepository<ExamProfile, Long> {
    
    List<ExamProfile> findByUser_Id(Long userId);
}