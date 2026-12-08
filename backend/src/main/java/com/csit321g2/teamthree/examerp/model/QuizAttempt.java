package com.csit321g2.teamthree.examerp.model;

import java.time.LocalDateTime;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

@Entity
@Table(name = "quiz_attempts")
public class QuizAttempt {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long attemptId;

    @ManyToOne
    @JoinColumn(name = "user_id", nullable = false)
    @JsonIgnoreProperties({"password", "resetCode", "resetCodeExpiresAt"})
    private User user;

    @ManyToOne
    @JoinColumn(name = "profile_id")
    private ExamProfile examProfile;

    @Column(length = 160)
    private String examProfileLabel;

    @Column(nullable = false)
    private String topicTitle;

    private Long materialId;

    @Column(length = 24)
    private String difficulty;

    private int score;
    private int totalQuestions;
    private int percentage;

    @Column(length = 24, nullable = false)
    private String source;

    @Column(nullable = false)
    private LocalDateTime completedAt = LocalDateTime.now();

    public Long getAttemptId() {
        return attemptId;
    }

    public void setAttemptId(Long attemptId) {
        this.attemptId = attemptId;
    }

    public User getUser() {
        return user;
    }

    public void setUser(User user) {
        this.user = user;
    }

    public ExamProfile getExamProfile() {
        return examProfile;
    }

    public void setExamProfile(ExamProfile examProfile) {
        this.examProfile = examProfile;
    }

    public String getExamProfileLabel() {
        return examProfileLabel;
    }

    public void setExamProfileLabel(String examProfileLabel) {
        this.examProfileLabel = examProfileLabel;
    }

    public String getTopicTitle() {
        return topicTitle;
    }

    public void setTopicTitle(String topicTitle) {
        this.topicTitle = topicTitle;
    }

    public Long getMaterialId() {
        return materialId;
    }

    public void setMaterialId(Long materialId) {
        this.materialId = materialId;
    }

    public String getDifficulty() {
        return difficulty;
    }

    public void setDifficulty(String difficulty) {
        this.difficulty = difficulty;
    }

    public int getScore() {
        return score;
    }

    public void setScore(int score) {
        this.score = score;
    }

    public int getTotalQuestions() {
        return totalQuestions;
    }

    public void setTotalQuestions(int totalQuestions) {
        this.totalQuestions = totalQuestions;
    }

    public int getPercentage() {
        return percentage;
    }

    public void setPercentage(int percentage) {
        this.percentage = percentage;
    }

    public String getSource() {
        return source;
    }

    public void setSource(String source) {
        this.source = source;
    }

    public LocalDateTime getCompletedAt() {
        return completedAt;
    }

    public void setCompletedAt(LocalDateTime completedAt) {
        this.completedAt = completedAt;
    }
}
