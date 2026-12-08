package com.rha.common.config;

import java.nio.file.Path;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class InstructorProfileResources {
    public static final String PATTERN = "/instructor-media/**";
    private final Path directory;
    private final JdbcTemplate db;

    public InstructorProfileResources(@Value("${rha.instructor-media:/srv/rha/instructor-media}") Path directory,
            JdbcTemplate db) {
        this.directory = directory;
        this.db = db;
    }

    @GetMapping("/instructor-media/{key:[a-zA-Z0-9_-]+}.{extension:jpg|webp}")
    public ResponseEntity<Resource> originalAsset(@PathVariable String key, @PathVariable String extension) {
        Boolean active = db.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM instructor_profiles WHERE profile_key = ? AND revision IS NULL)",
                Boolean.class, key);
        Resource file = new FileSystemResource(directory.resolve(key + "." + extension));
        if (!Boolean.TRUE.equals(active) || !file.isReadable()) return ResponseEntity.notFound().build();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .contentType(extension.equals("jpg") ? MediaType.IMAGE_JPEG : MediaType.valueOf("image/webp")).body(file);
    }
}
