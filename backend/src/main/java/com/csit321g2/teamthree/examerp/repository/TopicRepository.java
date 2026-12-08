package com.csit321g2.teamthree.examerp.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.csit321g2.teamthree.examerp.model.Topic;

public interface TopicRepository extends JpaRepository<Topic, Long> {
    List<Topic> findByUserId(Long userId);
    List<Topic> findByExamProfile_ProfileId(Long profileId);
}