package com.rha.common.config;

import java.nio.file.Path;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class InstructorProfileResources implements WebMvcConfigurer {
    public static final String PATTERN = "/instructor-media/**";
    private final String directory;

    public InstructorProfileResources(@Value("${rha.instructor-media:/srv/rha/instructor-media}") Path directory) {
        this.directory = directory.toAbsolutePath().normalize().toUri().toString().replaceAll("/$", "") + "/";
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler(PATTERN).addResourceLocations(directory)
                .setCacheControl(CacheControl.noStore());
    }
}
