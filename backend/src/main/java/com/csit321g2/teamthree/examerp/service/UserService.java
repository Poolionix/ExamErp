package com.csit321g2.teamthree.examerp.service;

import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.csit321g2.teamthree.examerp.model.ExamProfile;
import com.csit321g2.teamthree.examerp.model.QuizAttempt;
import com.csit321g2.teamthree.examerp.model.StudySchedule;
import com.csit321g2.teamthree.examerp.model.Topic;
import com.csit321g2.teamthree.examerp.model.User;
import com.csit321g2.teamthree.examerp.repository.ExamProfileRepository;
import com.csit321g2.teamthree.examerp.repository.QuizAttemptRepository;
import com.csit321g2.teamthree.examerp.repository.StudyMaterialRepository;
import com.csit321g2.teamthree.examerp.repository.StudyScheduleRepository;
import com.csit321g2.teamthree.examerp.repository.TopicRepository;
import com.csit321g2.teamthree.examerp.repository.UserRepository;

@Service
public class UserService {

    private static final Logger log = LoggerFactory.getLogger(UserService.class);
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final ExamProfileRepository examProfileRepository;
    private final StudyMaterialRepository studyMaterialRepository;
    private final StudyScheduleRepository studyScheduleRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final TopicRepository topicRepository;
    private final ObjectProvider<JavaMailSender> mailSenderProvider;

    @Value("${spring.mail.username:}")
    private String mailFrom;

    public UserService(
            UserRepository userRepository,
            ExamProfileRepository examProfileRepository,
            StudyMaterialRepository studyMaterialRepository,
            StudyScheduleRepository studyScheduleRepository,
            QuizAttemptRepository quizAttemptRepository,
            TopicRepository topicRepository,
            ObjectProvider<JavaMailSender> mailSenderProvider) {
        this.userRepository = userRepository;
        this.examProfileRepository = examProfileRepository;
        this.studyMaterialRepository = studyMaterialRepository;
        this.studyScheduleRepository = studyScheduleRepository;
        this.quizAttemptRepository = quizAttemptRepository;
        this.topicRepository = topicRepository;
        this.mailSenderProvider = mailSenderProvider;
    }

    public User createUser(User user) {
        if (user == null || user.getEmail() == null || user.getEmail().isBlank()) {
            throw new IllegalArgumentException("Email is required.");
        }

        String normalizedEmail = user.getEmail().trim().toLowerCase(Locale.ROOT);
        boolean emailExists = userRepository.findAll().stream().anyMatch(existing -> {
            String existingEmail = existing.getEmail() == null ? "" : existing.getEmail().trim();
            String existingUsername = existing.getUsername() == null ? "" : existing.getUsername().trim();
            return normalizedEmail.equalsIgnoreCase(existingEmail)
                    || normalizedEmail.equalsIgnoreCase(existingUsername);
        });
        if (emailExists) {
            throw new IllegalArgumentException("An account with this email already exists.");
        }

        user.setEmail(normalizedEmail);
        if (user.getUsername() == null || user.getUsername().isBlank()) {
            user.setUsername(normalizedEmail);
        } else {
            user.setUsername(user.getUsername().trim().toLowerCase(Locale.ROOT));
        }

        user.setRole("STUDENT");
        user.setActive(Boolean.TRUE);

        return userRepository.save(user);
    }

    public List<User> getAllUsers() {
        return userRepository.findAll();
    }

    public User getUserById(Long id) {
        return userRepository.findById(id).orElse(null);
    }

    public User findByIdentifier(String identifier) {
        if (identifier == null || identifier.isBlank()) {
            return null;
        }
        String trimmed = identifier.trim();
        User user = userRepository.findByUsername(trimmed);
        if (user == null) {
            user = userRepository.findByEmail(trimmed);
        }
        if (user == null) {
            user = userRepository.findAll().stream()
                    .filter(u -> trimmed.equalsIgnoreCase(u.getUsername() == null ? "" : u.getUsername().trim())
                            || trimmed.equalsIgnoreCase(u.getEmail() == null ? "" : u.getEmail().trim()))
                    .findFirst()
                    .orElse(null);
        }
        return user;
    }

    public User loginUser(String username, String password) {
        if (username == null || username.isBlank() || password == null) {
            return null;
        }
        User user = findByIdentifier(username);
        if (user != null && user.getPassword() != null && user.getPassword().equals(password)) {
            if (!user.isActiveAccount()) {
                throw new IllegalStateException("Your account has been deactivated. Contact System Admin.");
            }
            String role = "ADMIN".equalsIgnoreCase(user.getRole()) ? "ADMIN" : "STUDENT";
            user.setRole(role);
            user.setActive(Boolean.TRUE);
            return user;
        }
        return null;
    }

    public User updateUser(Long id, User updatedUser) {
        User existingUser = userRepository.findById(id).orElse(null);
        if (existingUser == null || updatedUser == null) {
            return null;
        }
        if (updatedUser.getFullName() != null) {
            existingUser.setFullName(updatedUser.getFullName());
        }
        if (updatedUser.getUsername() != null && !updatedUser.getUsername().isBlank()) {
            existingUser.setUsername(updatedUser.getUsername().trim().toLowerCase(Locale.ROOT));
        }
        if (updatedUser.getPassword() != null && !updatedUser.getPassword().isBlank()) {
            existingUser.setPassword(updatedUser.getPassword());
        }
        if (updatedUser.getEmail() != null && !updatedUser.getEmail().isBlank()) {
            existingUser.setEmail(updatedUser.getEmail().trim().toLowerCase(Locale.ROOT));
        }
        if (!"ADMIN".equalsIgnoreCase(existingUser.getRole())) {
            existingUser.setRole("STUDENT");
        }
        return userRepository.save(existingUser);
    }

    public boolean changePassword(Long id, String currentPassword, String newPassword) {
        User existingUser = userRepository.findById(id).orElse(null);
        if (existingUser == null) {
            return false;
        }
        if (existingUser.getPassword() == null || !existingUser.getPassword().equals(currentPassword)) {
            return false;
        }
        existingUser.setPassword(newPassword);
        userRepository.save(existingUser);
        return true;
    }

    public boolean requestPasswordReset(String emailOrUsername) {
        if (emailOrUsername == null || emailOrUsername.isBlank()) {
            return false;
        }
        User user = findByIdentifier(emailOrUsername);
        if (user == null) {
            return false;
        }

        String otp = String.format("%06d", SECURE_RANDOM.nextInt(1_000_000));
        user.setResetCode(otp);
        user.setResetCodeExpiresAt(LocalDateTime.now().plusMinutes(15));
        userRepository.save(user);

        String targetEmail = (user.getEmail() != null && !user.getEmail().isBlank())
                ? user.getEmail()
                : emailOrUsername.trim();

        JavaMailSender mailSender = mailSenderProvider.getIfAvailable();
        if (mailSender != null && mailFrom != null && !mailFrom.isBlank() && targetEmail.contains("@")) {
            try {
                SimpleMailMessage message = new SimpleMailMessage();
                message.setFrom(mailFrom);
                message.setTo(targetEmail);
                message.setSubject("ExamErp Password Reset Code");
                message.setText(
                        "Your ExamErp password reset code is: " + otp + "\n\n"
                        + "This code expires in 15 minutes. If you did not request this, ignore this email."
                );
                mailSender.send(message);
                log.info("Password reset email sent to {}", targetEmail);
                return true;
            } catch (MailException ex) {
                log.warn("Failed to send reset email via SMTP ({}), falling back to console OTP.", ex.getMessage());
            }
        }

        log.info("DEV PASSWORD RESET OTP for {} -> {} (expires in 15 minutes)", targetEmail, otp);
        return true;
    }

    public String resetPasswordWithCode(String emailOrUsername, String code, String newPassword) {
        if (emailOrUsername == null || emailOrUsername.isBlank()) {
            return "Email is required.";
        }
        if (code == null || code.isBlank()) {
            return "Reset code is required.";
        }
        if (newPassword == null || newPassword.length() < 8) {
            return "New password must be at least 8 characters.";
        }

        User user = findByIdentifier(emailOrUsername);
        if (user == null) {
            return "No account found with that email address.";
        }
        if (user.getResetCode() == null || !user.getResetCode().equals(code.trim())) {
            return "Invalid reset code.";
        }
        if (user.getResetCodeExpiresAt() == null || user.getResetCodeExpiresAt().isBefore(LocalDateTime.now())) {
            return "Reset code has expired. Please request a new code.";
        }

        user.setPassword(newPassword);
        user.setResetCode(null);
        user.setResetCodeExpiresAt(null);
        userRepository.save(user);
        return "OK";
    }

    @Transactional
    public void deleteUser(Long id) {
        User existingUser = userRepository.findById(id).orElse(null);
        if (existingUser == null) {
            throw new IllegalArgumentException("User not found.");
        }
        if ("ADMIN".equalsIgnoreCase(existingUser.getRole())) {
            throw new IllegalArgumentException("The System Admin account cannot be deleted.");
        }

        List<QuizAttempt> userAttempts = quizAttemptRepository.findByUser_Id(id);
        if (!userAttempts.isEmpty()) {
            quizAttemptRepository.deleteAll(userAttempts);
        }

        List<Topic> userTopics = topicRepository.findByUserId(id);
        if (!userTopics.isEmpty()) {
            topicRepository.deleteAll(userTopics);
        }

        List<ExamProfile> userProfiles = examProfileRepository.findByUser_Id(id);
        for (ExamProfile profile : userProfiles) {
            List<Topic> profileTopics = topicRepository.findByExamProfile_ProfileId(profile.getProfileId());
            if (!profileTopics.isEmpty()) {
                topicRepository.deleteAll(profileTopics);
            }
        }
        if (!userProfiles.isEmpty()) {
            examProfileRepository.deleteAll(userProfiles);
        }

        var userMaterials = studyMaterialRepository.findByUserId(id);
        if (!userMaterials.isEmpty()) {
            studyMaterialRepository.deleteAll(userMaterials);
        }

        List<StudySchedule> userSchedules = studyScheduleRepository.findByUserId(id);
        if (!userSchedules.isEmpty()) {
            studyScheduleRepository.deleteAll(userSchedules);
        }

        userRepository.deleteById(id);
    }
}
