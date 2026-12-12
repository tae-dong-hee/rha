package com.rha.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.jayway.jsonpath.JsonPath;
import com.rha.ApiTestSupport;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

@Import(TestMailerConfig.class)
class DeleteResignedInstructorTest extends ApiTestSupport {

    private static final String EMAIL = "resigned@example.com";

    @Autowired
    RecordingEmailVerificationMailer mailer;

    private ResultActions remove(String token, long id) throws Exception {
        return mockMvc.perform(delete("/members/{id}", id).header("Authorization", "Bearer " + token));
    }

    @Test
    void 관리자만_퇴사한_강사를_삭제할_수_있다() throws Exception {
        long id = insertMember(EMAIL, "강사", "INSTRUCTOR", "RESIGNED", Instant.now());
        mockMvc.perform(delete("/members/{id}", id)).andExpect(status().isUnauthorized());
        remove(memberToken(), id).andExpect(status().isForbidden());
        remove(instructorToken(), id).andExpect(status().isForbidden());
        String admin = adminToken();
        remove(admin, insertMember("other@example.com", "MEMBER")).andExpect(status().isNotFound());
        remove(admin, 999999L).andExpect(status().isNotFound());
        remove(admin, id).andExpect(status().isNoContent());
        remove(admin, id).andExpect(status().isNotFound());
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM activity_logs WHERE action='RESIGNED_INSTRUCTOR_DELETED'
                AND subject_member_id=? AND actor_role='ADMIN'
                """, Integer.class, id)).isOne();
    }

    @ParameterizedTest
    @ValueSource(strings = {"ACTIVE", "INACTIVE"})
    void 퇴사일만_등록한_강사는_삭제할_수_없다(String state) throws Exception {
        long id = insertMember(EMAIL, "강사", "INSTRUCTOR", state, Instant.now());
        jdbc.update("UPDATE members SET resignation_date=current_date WHERE id=?", id);
        remove(adminToken(), id).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INSTRUCTOR_NOT_RESIGNED"));
        assertThat(jdbc.queryForObject("SELECT email FROM members WHERE id=?", String.class, id)).isEqualTo(EMAIL);
    }

    @Test
    void 삭제한_계정은_목록과_상세에서_사라지고_복구되지_않는다() throws Exception {
        String admin = adminToken();
        long id = insertMember(EMAIL, "강사", "INSTRUCTOR", "RESIGNED", Instant.now());
        insertMember("other@example.com", "다른강사", "INSTRUCTOR", "RESIGNED", Instant.now());
        remove(admin, id).andExpect(status().isNoContent());
        String bearer = "Bearer " + admin;
        mockMvc.perform(get("/members?role=INSTRUCTOR&status=RESIGNED").header("Authorization", bearer))
                .andExpect(status().isOk()).andExpect(jsonPath("$.pageInfo.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].name").value("다른강사"));
        mockMvc.perform(get("/members/{id}", id).header("Authorization", bearer))
                .andExpect(status().isNotFound());
        mockMvc.perform(put("/members/{id}/status", id).header("Authorization", bearer)
                .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"ACTIVE\"}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(patch("/members/{id}", id).header("Authorization", bearer)
                .contentType(MediaType.APPLICATION_JSON).content("{\"role\":\"MEMBER\"}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void 퇴사_후_삭제하면_기록이_보존되고_같은_이메일로_새로_가입할_수_있다() throws Exception {
        String admin = adminToken();
        long id = insertMember(EMAIL, "이전강사", "INSTRUCTOR", "ACTIVE", Instant.now());
        String oldToken = login(EMAIL);
        jdbc.update("UPDATE members SET resignation_date=current_date-1 WHERE id=?", id);
        jdbc.update("""
                INSERT INTO settlements (instructor_id, period_start, period_end, total_amount,
                    settled_lesson_count, excluded_lesson_count, created_at)
                VALUES (?, current_date-10, current_date-5, 10000, 1, 0, now())
                """, id);
        mockMvc.perform(post("/members/{id}/resignation/completions", id)
                .header("Authorization", "Bearer " + admin)).andExpect(status().isOk());
        remove(admin, id).andExpect(status().isNoContent());
        mockMvc.perform(get("/members/me").header("Authorization", "Bearer " + oldToken))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/auth/email-verifications").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + EMAIL + "\"}")).andExpect(status().isNoContent());
        String code = mailer.sent().getLast().code();
        String response = mockMvc.perform(post("/auth/email-verifications/confirm")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + EMAIL + "\",\"code\":\"" + code + "\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String token = JsonPath.read(response, "$.emailVerificationToken");
        mockMvc.perform(post("/auth/sign-up").contentType(MediaType.APPLICATION_JSON).content("""
                {"email":"%s","emailVerificationToken":"%s","password":"%s",
                "name":"새회원","phoneNumber":"01012345678","birthDate":"1992-03-04"}
                """.formatted(EMAIL, token, PASSWORD)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.role").value("MEMBER"))
                .andExpect(jsonPath("$.permissions").isEmpty());
        assertThat(login(EMAIL)).isNotBlank();
        assertThat(jdbc.queryForObject("SELECT id FROM members WHERE email=?", Long.class, EMAIL)).isNotEqualTo(id);
        assertThat(jdbc.queryForObject("""
                SELECT m.name FROM settlements s JOIN members m ON m.id=s.instructor_id
                WHERE m.id=? AND m.deleted_at IS NOT NULL AND m.email IS NULL AND m.password_hash IS NULL
                """, String.class, id)).isEqualTo("이전강사");
    }
}
