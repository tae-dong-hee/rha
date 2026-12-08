package com.rha.common.config;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.rha.auth.AccessTokenProvider;
import com.rha.auth.AuthenticatedMember;
import com.rha.common.security.ApiAuthenticationEntryPoint;
import com.rha.common.security.SecurityConfig;
import com.rha.member.MemberRole;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(useDefaultFilters = false)
@Import({InstructorProfileResources.class, SecurityConfig.class, ApiAuthenticationEntryPoint.class})
class InstructorProfileResourcesTest {
    @TempDir static Path media;
    @Autowired MockMvc mvc;
    @MockitoBean AccessTokenProvider tokens;
    @MockitoBean org.springframework.jdbc.core.JdbcTemplate db;

    @DynamicPropertySource
    static void files(DynamicPropertyRegistry registry) {
        registry.add("rha.instructor-media", () -> media.toString());
    }

    @Test
    void onlyMembersAndAdminsCanReadProfileFiles() throws Exception {
        byte[] bytes = {1, 2, 3};
        Files.write(media.resolve("sample.webp"), bytes);
        for (MemberRole role : MemberRole.values()) {
            when(tokens.parse(role.name())).thenReturn(Optional.of(new AuthenticatedMember(1L, role)));
        }
        when(db.queryForObject(anyString(), eq(Boolean.class), eq("sample"))).thenReturn(true);
        String path = "/instructor-media/sample.webp";
        mvc.perform(get(path)).andExpect(status().isUnauthorized());
        mvc.perform(get(path).header("Authorization", "Bearer INSTRUCTOR")).andExpect(status().isForbidden());
        for (MemberRole role : new MemberRole[]{MemberRole.MEMBER, MemberRole.ADMIN}) {
            mvc.perform(get(path).header("Authorization", "Bearer " + role.name()))
                    .andExpect(status().isOk()).andExpect(content().contentType("image/webp"))
                    .andExpect(content().bytes(bytes)).andExpect(header().string("Cache-Control", "no-store"));
        }
        when(db.queryForObject(anyString(), eq(Boolean.class), eq("sample"))).thenReturn(false);
        mvc.perform(get(path).header("Authorization", "Bearer MEMBER")).andExpect(status().isNotFound());
    }
}
