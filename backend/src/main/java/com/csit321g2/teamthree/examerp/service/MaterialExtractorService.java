package com.csit321g2.teamthree.examerp.service;

import java.io.IOException;
import java.io.InputStream;

import org.apache.tika.Tika;
import org.apache.tika.exception.TikaException;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Service
public class MaterialExtractorService {

    private static final int MAX_CHARS = 80000;
    private final Tika tika = new Tika();

    public String extractText(MultipartFile file) throws IOException, TikaException {
        try (InputStream inputStream = file.getInputStream()) {
            String extracted = tika.parseToString(inputStream);
            if (extracted == null) {
                return "";
            }
            String cleaned = extracted
                    .replace("\r\n", "\n")
                    .replaceAll("[ \\t\\f\\x0B]+", " ")
                    .replaceAll(" *\\n *", "\n")
                    .replaceAll("\\n{3,}", "\n\n")
                    .trim();

            if (cleaned.length() <= MAX_CHARS) {
                return cleaned;
            }

            int partSize = MAX_CHARS / 3;
            String start = cleaned.substring(0, partSize);
            int midStart = (cleaned.length() - partSize) / 2;
            String middle = cleaned.substring(midStart, midStart + partSize);
            String end = cleaned.substring(cleaned.length() - partSize);
            return start + "\n\n" + middle + "\n\n" + end;
        }
    }
}