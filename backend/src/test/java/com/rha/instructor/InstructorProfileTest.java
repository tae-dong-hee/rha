package com.rha.instructor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.rha.ApiTestSupport;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;

class InstructorProfileTest extends ApiTestSupport {
    private final String key = UUID.randomUUID().toString();

    @AfterEach
    void removeTestProfile() {
        jdbc.update("DELETE FROM instructor_profiles WHERE profile_key = ?", key);
        jdbc.update("UPDATE instructor_profiles SET position = profile_key::int WHERE profile_key IN ('01','02','03','04')");
    }

    @Test
    void memberSeesSavedPhotoAndOrderButCannotEdit() throws Exception {
        String admin = "Bearer " + adminToken(), member = "Bearer " + memberToken();
        var bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(3, 4, BufferedImage.TYPE_INT_RGB), "png", bytes);
        var file = new MockMultipartFile("photo", "qa.png", "image/png", bytes.toByteArray());
        var create = multipart("/instructor-profiles").file(file).param("key", key)
                .param("name", "테스트").param("role", "강사");
        mockMvc.perform(create.header("Authorization", member)).andExpect(status().isForbidden());
        mockMvc.perform(multipart("/instructor-profiles").file(file).param("key", key)
                .param("name", "테스트").param("role", "강사").header("Authorization", admin))
                .andExpect(status().isNoContent());
        String version = jdbc.queryForObject("SELECT revision::text FROM instructor_profiles WHERE profile_key=?", String.class, key);
        mockMvc.perform(get("/instructor-media/photos/" + version + "/original.png").header("Authorization", member))
                .andExpect(status().isOk()).andExpect(content().bytes(bytes.toByteArray()));
        mockMvc.perform(multipart("/instructor-profiles/{key}/photo", key).file(file)
                .with(req -> { req.setMethod("PUT"); return req; }).param("revision", "original")
                .header("Authorization", admin)).andExpect(status().isConflict());
        var jpeg = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(5, 7, BufferedImage.TYPE_INT_RGB), "jpeg", jpeg);
        var newFile = new MockMultipartFile("photo", "next.jpg", "image/jpeg", jpeg.toByteArray());
        mockMvc.perform(multipart(org.springframework.http.HttpMethod.PUT, "/instructor-profiles/{key}/photo", key)
                .file(newFile).param("revision", version).header("Authorization", member)).andExpect(status().isForbidden());
        mockMvc.perform(multipart(org.springframework.http.HttpMethod.PUT, "/instructor-profiles/{key}/photo", key)
                .file(newFile).param("revision", version).header("Authorization", admin)).andExpect(status().isNoContent());
        String next = jdbc.queryForObject("SELECT revision::text FROM instructor_profiles WHERE profile_key=?", String.class, key);
        assertThat(next).isNotEqualTo(version);
        mockMvc.perform(get("/instructor-media/photos/" + next + "/original.jpg").header("Authorization", member))
                .andExpect(status().isOk()).andExpect(content().bytes(jpeg.toByteArray()));
        String order = """
                {"previous":["01","02","03","04","%s"],"keys":["%s","01","02","03","04"]}
                """.formatted(key,key);
        mockMvc.perform(put("/instructor-profiles/order").header("Authorization", admin)
                .contentType(MediaType.APPLICATION_JSON).content(order)).andExpect(status().isNoContent());
        mockMvc.perform(put("/instructor-profiles/order").header("Authorization", admin)
                .contentType(MediaType.APPLICATION_JSON).content(order)).andExpect(status().isConflict());
        mockMvc.perform(get("/instructor-media/index.json").header("Authorization", member))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].key").value(key));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM instructor_profiles", Integer.class)).isEqualTo(5);
        String target = "/instructor-profiles/" + key;
        mockMvc.perform(delete(target).param("revision", next).header("Authorization", member))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete(target).param("revision", version).header("Authorization", admin))
                .andExpect(status().isConflict());
        mockMvc.perform(delete(target).param("revision", next).header("Authorization", admin))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/instructor-media/index.json").header("Authorization", member))
                .andExpect(jsonPath("$.length()").value(4)).andExpect(jsonPath("$[0].key").value("01"));
        mockMvc.perform(get("/instructor-media/photos/" + next + "/original.jpg").header("Authorization", member))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete(target).param("revision", next).header("Authorization", admin))
                .andExpect(status().isNotFound());
    }
}
