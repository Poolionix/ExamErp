package com.csit321g2.teamthree.examerp.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.csit321g2.teamthree.examerp.model.StudySchedule;

public interface StudyScheduleRepository extends JpaRepository<StudySchedule, Long> {

    List<StudySchedule> findByUserId(Long userId);

    List<StudySchedule> findByUserIdOrderByDateAscStartTimeAsc(Long userId);

    List<StudySchedule> findByUserIdAndDateBetweenOrderByDateAscStartTimeAsc(
            Long userId,
            String startDate,
            String endDate);

    List<StudySchedule> findByDateBetweenOrderByDateAscStartTimeAsc(
            String startDate,
            String endDate);

    List<StudySchedule> findAllByOrderByDateAscStartTimeAsc();
}
