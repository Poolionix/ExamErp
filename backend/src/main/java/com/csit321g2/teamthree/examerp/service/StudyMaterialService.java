package com.csit321g2.teamthree.examerp.service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import org.apache.tika.exception.TikaException;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import com.csit321g2.teamthree.examerp.model.StudyMaterial;
import com.csit321g2.teamthree.examerp.model.StudySchedule;
import com.csit321g2.teamthree.examerp.model.Topic;
import com.csit321g2.teamthree.examerp.repository.StudyMaterialRepository;
import com.csit321g2.teamthree.examerp.repository.StudyScheduleRepository;
import com.csit321g2.teamthree.examerp.repository.TopicRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

@Service
public class StudyMaterialService {

    public record ViewableMaterial(Resource resource, MediaType mediaType, String fileName) {}

    private static final Path UPLOAD_ROOT = Paths.get("uploads", "materials").toAbsolutePath().normalize();

    private final StudyMaterialRepository studyMaterialRepository;
    private final TopicRepository topicRepository;
    private final StudyScheduleRepository studyScheduleRepository;
    private final MaterialExtractorService extractorService;
    private final ObjectMapper objectMapper;

    public StudyMaterialService(
            StudyMaterialRepository studyMaterialRepository,
            TopicRepository topicRepository,
            StudyScheduleRepository studyScheduleRepository,
            MaterialExtractorService extractorService) {
        this.studyMaterialRepository = studyMaterialRepository;
        this.topicRepository = topicRepository;
        this.studyScheduleRepository = studyScheduleRepository;
        this.extractorService = extractorService;
        this.objectMapper = new ObjectMapper();
    }

    public List<StudyMaterial> getAllMaterials() {
        return studyMaterialRepository.findAll();
    }

    public List<StudyMaterial> getMaterialsByUserId(Long userId) {
        if (userId == null) {
            return studyMaterialRepository.findAll();
        }
        return studyMaterialRepository.findByUserId(userId);
    }

    public StudyMaterial getMaterialById(Long id) {
        return studyMaterialRepository.findById(id).orElse(null);
    }

    public StudyMaterial saveMaterial(StudyMaterial material) {
        if (material.getUploadedAt() == null) {
            material.setUploadedAt(LocalDateTime.now());
        }
        if (material.getModerationStatus() == null || material.getModerationStatus().isBlank()) {
            boolean ready = material.getExtractedText() != null && material.getExtractedText().trim().length() >= 25;
            material.setModerationStatus(ready ? "Approved" : "Flagged for review");
        }
        if (material.getTopicId() == null) {
            String rawName = material.getFileName() != null ? material.getFileName().trim() : "Study Topic";
            String cleanTopicTitle = rawName.replaceFirst("\\.[^/.]+$", "").trim();
            if (cleanTopicTitle.isEmpty()) {
                cleanTopicTitle = "Study Topic";
            }
            Topic autoTopic = new Topic();
            autoTopic.setTopicName(cleanTopicTitle);
            String course = material.getCourseCode();
            autoTopic.setDescription(course != null && !course.isBlank() && !"FILE".equalsIgnoreCase(course)
                    ? course.trim().toUpperCase(Locale.ROOT) + " study topic"
                    : "Uploaded study topic");
            autoTopic.setCompleted(false);
            autoTopic.setUserId(material.getUserId());
            Topic savedTopic = topicRepository.save(autoTopic);
            material.setTopicId(savedTopic.getTopicId());
        }
        return studyMaterialRepository.save(material);
    }

    public StudyMaterial storeUploadedMaterial(
            MultipartFile file,
            Long userId,
            Long topicId,
            String courseCode,
            String clientExtractedText) throws IOException {
        Files.createDirectories(UPLOAD_ROOT);

        String originalName = file.getOriginalFilename();
        String safeName = (originalName == null || originalName.isBlank())
                ? "material"
                : Paths.get(originalName).getFileName().toString();
        String sanitized = safeName.replaceAll("[^a-zA-Z0-9._-]", "_");
        Path destination = UPLOAD_ROOT.resolve(UUID.randomUUID() + "_" + sanitized).normalize();

        Files.copy(file.getInputStream(), destination, StandardCopyOption.REPLACE_EXISTING);

        String resolvedText = clientExtractedText != null ? clientExtractedText.trim() : "";
        if (resolvedText.isBlank()) {
            try {
                String extracted = extractorService.extractText(file);
                if (extracted != null) {
                    resolvedText = extracted.trim();
                }
            } catch (TikaException ex) {
                resolvedText = "";
            }
        }

        String ext = extractExtension(safeName);
        String mime = resolveMimeType(file.getContentType(), ext, safeName);

        StudyMaterial material = new StudyMaterial();
        material.setFileName(safeName);
        material.setFileSize(file.getSize());
        material.setFileType(ext.isEmpty() ? "file" : ext);
        material.setMimeType(mime);
        material.setStoredFilePath(destination.toString());
        material.setUploadedAt(LocalDateTime.now());
        material.setTopicId(topicId);
        material.setCourseCode(courseCode == null || courseCode.isBlank() ? "FILE" : courseCode.trim().toUpperCase(Locale.ROOT));
        material.setUserId(userId);
        material.setExtractedText(resolvedText);

        return saveMaterial(material);
    }

    public ViewableMaterial loadViewableMaterial(Long id) {
        StudyMaterial material = getMaterialById(id);
        if (material == null) {
            return null;
        }

        String fileName = material.getFileName() != null && !material.getFileName().isBlank()
                ? material.getFileName()
                : "material-" + id;

        if (material.getStoredFilePath() != null && !material.getStoredFilePath().isBlank()) {
            Path path = Paths.get(material.getStoredFilePath()).toAbsolutePath().normalize();
            if (Files.exists(path) && Files.isRegularFile(path)) {
                String mime = resolveMimeType(material.getMimeType(), material.getFileType(), fileName);
                return new ViewableMaterial(new FileSystemResource(path), MediaType.parseMediaType(mime), fileName);
            }
        }

        String fallbackText = material.getExtractedText() != null && !material.getExtractedText().isBlank()
                ? material.getExtractedText()
                : "Preview unavailable for this legacy upload. Re-upload the file to view the original document inline.";
        byte[] bytes = fallbackText.getBytes(StandardCharsets.UTF_8);
        return new ViewableMaterial(
                new ByteArrayResource(bytes),
                new MediaType("text", "plain", StandardCharsets.UTF_8),
                fileName + ".txt");
    }

    @Transactional
    public void deleteMaterial(Long id) {
        if (id == null) {
            return;
        }
        StudyMaterial existing = getMaterialById(id);
        if (existing == null) {
            return;
        }
        Long linkedTopicId = existing.getTopicId();
        Long ownerId = existing.getUserId();

        if (existing.getStoredFilePath() != null && !existing.getStoredFilePath().isBlank()) {
            try {
                Files.deleteIfExists(Paths.get(existing.getStoredFilePath()));
            } catch (IOException ex) {
                voidIgnore(ex);
            }
        }
        studyMaterialRepository.deleteById(id);

        boolean topicDeleted = false;
        if (linkedTopicId != null) {
            boolean stillReferenced = studyMaterialRepository.findAll().stream()
                    .anyMatch((m) -> linkedTopicId.equals(m.getTopicId()));
            if (!stillReferenced && topicRepository.existsById(linkedTopicId)) {
                topicRepository.deleteById(linkedTopicId);
                topicDeleted = true;
            }
        }

        cleanupSchedulesForDeletedMaterial(ownerId, id, topicDeleted ? linkedTopicId : null);
    }

    private void cleanupSchedulesForDeletedMaterial(Long ownerId, Long materialId, Long deletedTopicId) {
        List<StudySchedule> candidates = ownerId != null
                ? studyScheduleRepository.findByUserId(ownerId)
                : studyScheduleRepository.findAll();
        if (candidates.isEmpty()) {
            return;
        }
        for (StudySchedule schedule : candidates) {
            String rawJson = schedule.getSourcesJson();
            if (rawJson == null || rawJson.isBlank()) {
                continue;
            }
            try {
                JsonNode root = objectMapper.readTree(rawJson);
                if (!root.isArray() || root.isEmpty()) {
                    continue;
                }
                boolean touched = false;
                List<JsonNode> remaining = new ArrayList<>();
                for (JsonNode item : root) {
                    Long srcMatId = item.hasNonNull("materialId") ? item.get("materialId").asLong() : null;
                    Long srcTopicId = item.hasNonNull("topicId") ? item.get("topicId").asLong() : null;
                    boolean matchesMaterial = materialId != null && materialId.equals(srcMatId);
                    boolean matchesTopic = deletedTopicId != null && deletedTopicId.equals(srcTopicId);
                    if (matchesMaterial || matchesTopic) {
                        touched = true;
                    } else {
                        remaining.add(item);
                    }
                }
                if (!touched) {
                    continue;
                }
                if (remaining.isEmpty()) {
                    studyScheduleRepository.delete(schedule);
                } else {
                    schedule.setSourcesJson(objectMapper.writeValueAsString(remaining));
                    studyScheduleRepository.save(schedule);
                }
            } catch (Exception ex) {
                voidIgnore(ex);
            }
        }
    }

    private void voidIgnore(Exception ignored) {
    }

    private String extractExtension(String fileName) {
        int dot = fileName.lastIndexOf('.');
        if (dot >= 0 && dot < fileName.length() - 1) {
            return fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
        }
        return "";
    }

    private String resolveMimeType(String rawMime, String ext, String fileName) {
        String normalizedExt = (ext == null || ext.isBlank()) ? extractExtension(fileName) : ext.toLowerCase(Locale.ROOT);
        if (rawMime != null && !rawMime.isBlank() && !"application/octet-stream".equalsIgnoreCase(rawMime.trim())) {
            return rawMime.trim();
        }
        return switch (normalizedExt) {
            case "pdf" -> MediaType.APPLICATION_PDF_VALUE;
            case "png" -> MediaType.IMAGE_PNG_VALUE;
            case "jpg", "jpeg" -> MediaType.IMAGE_JPEG_VALUE;
            case "gif" -> MediaType.IMAGE_GIF_VALUE;
            case "webp" -> "image/webp";
            case "txt", "md" -> MediaType.TEXT_PLAIN_VALUE;
            case "docx" -> "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            case "doc" -> "application/msword";
            case "pptx" -> "application/vnd.openxmlformats-officedocument.presentationml.presentation";
            case "ppt" -> "application/vnd.ms-powerpoint";
            default -> MediaType.APPLICATION_OCTET_STREAM_VALUE;
        };
    }
}
