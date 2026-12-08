package com.csit321g2.teamthree.examerp.config;

import java.util.List;
import java.util.Locale;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.csit321g2.teamthree.examerp.model.StudyMaterial;
import com.csit321g2.teamthree.examerp.model.User;
import com.csit321g2.teamthree.examerp.repository.StudyMaterialRepository;
import com.csit321g2.teamthree.examerp.repository.UserRepository;

@Configuration
public class AdminBootstrapConfig {

    @Value("${examerp.admin.email:admin@examerp.edu}")
    private String adminEmail;

    @Value("${examerp.admin.password:Admin@123}")
    private String adminPassword;

    @Value("${examerp.admin.name:System Admin}")
    private String adminFullName;

    @Bean
    CommandLineRunner seedSingleAdminAndDefaults(
            UserRepository userRepository,
            StudyMaterialRepository studyMaterialRepository) {
        return args -> {
            List<User> allUsers = userRepository.findAll();
            User primaryAdmin = null;

            for (User u : allUsers) {
                boolean changed = false;
                String normalizedRole = u.getRole() == null ? "" : u.getRole().trim().toUpperCase(Locale.ROOT);
                if (normalizedRole.isEmpty()) {
                    u.setRole("STUDENT");
                    changed = true;
                } else if ("ADMIN".equals(normalizedRole)) {
                    if (primaryAdmin == null) {
                        u.setRole("ADMIN");
                        primaryAdmin = u;
                        changed = true;
                    } else {
                        u.setRole("STUDENT");
                        changed = true;
                    }
                } else if (!"STUDENT".equals(normalizedRole)) {
                    u.setRole("STUDENT");
                    changed = true;
                }

                if (u.getActive() == null) {
                    u.setActive(Boolean.TRUE);
                    changed = true;
                }

                if ("ADMIN".equals(u.getRole()) && Boolean.FALSE.equals(u.getActive())) {
                    u.setActive(Boolean.TRUE);
                    changed = true;
                }

                if (changed) {
                    userRepository.save(u);
                }
            }

            if (primaryAdmin == null) {
                String cleanAdminEmail = adminEmail.trim().toLowerCase(Locale.ROOT);
                User existingByEmail = userRepository.findByEmail(cleanAdminEmail);
                if (existingByEmail == null) {
                    existingByEmail = userRepository.findByUsername(cleanAdminEmail);
                }
                if (existingByEmail != null) {
                    existingByEmail.setRole("ADMIN");
                    existingByEmail.setActive(Boolean.TRUE);
                    if (existingByEmail.getFullName() == null || existingByEmail.getFullName().isBlank()) {
                        existingByEmail.setFullName(adminFullName);
                    }
                    userRepository.save(existingByEmail);
                } else {
                    User admin = new User();
                    admin.setFullName(adminFullName);
                    admin.setEmail(cleanAdminEmail);
                    admin.setUsername(cleanAdminEmail);
                    admin.setPassword(adminPassword);
                    admin.setRole("ADMIN");
                    admin.setActive(Boolean.TRUE);
                    userRepository.save(admin);
                }
            }

            List<StudyMaterial> materials = studyMaterialRepository.findAll();
            for (StudyMaterial mat : materials) {
                if (mat.getModerationStatus() == null || mat.getModerationStatus().isBlank()) {
                    boolean ready = mat.getExtractedText() != null && mat.getExtractedText().trim().length() >= 25;
                    mat.setModerationStatus(ready ? "Approved" : "Flagged for review");
                    studyMaterialRepository.save(mat);
                }
            }
        };
    }
}
