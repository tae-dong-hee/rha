package com.rha.pass;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Transactional
class DirectoryRegistrationTest extends PassTestSupport {
    private static final String PHONE = "01010007777";

    private ResultActions register(String token, String name, String phone, String pass) throws Exception {
        String body = """
                {"name":"%s","phone":"%s"%s}
                """.formatted(name, phone, pass == null ? "" : ",\"pass\":" + pass);
        var request = post("/member-directory").contentType(MediaType.APPLICATION_JSON).content(body);
        if (token != null) request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        return mockMvc.perform(request);
    }

    private long registeredId() {
        return jdbc.queryForObject("SELECT id FROM historical_members WHERE phone=?", Long.class, PHONE);
    }

    private ResultActions update(String token, long id, int revision, String entry) throws Exception {
        return mockMvc.perform(put("/historical-members/{id}/pass-entries", id)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"revision":%d,"entries":[%s]}
                        """.formatted(revision, entry)));
    }

    private String pass(int offset) {
        return """
                {"saleId":null,"product":"개인 레슨","totalCount":20,"remainingCount":7,"endDate":"%s","ended":false}
                """.formatted(days(offset));
    }

    @Test
    void 관리자만_등록하고_같은_번호는_이름이_달라도_중복이다() throws Exception {
        register(null, "예시", PHONE, null).andExpect(status().isUnauthorized());
        register(memberToken(), "예시", PHONE, null).andExpect(status().isForbidden());
        register(instructorToken(), "예시", PHONE, null).andExpect(status().isForbidden());
        String token = adminToken();
        register(token, "예시", "01012345678", null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DIRECTORY_PHONE_EXISTS"));
        register(token, "  예시  ", PHONE, null).andExpect(status().isCreated())
                .andExpect(jsonPath("$.group").value("UNKNOWN"));
        register(token, "다른이름", PHONE, pass(1)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DIRECTORY_PHONE_EXISTS"));
        listAt("/member-directory", token, "keyword", PHONE, "group", "UNKNOWN")
                .andExpect(jsonPath("$.content[0].name").value("예시"))
                .andExpect(jsonPath("$.content[0].entriesConfirmed").value(false));
        update(token, registeredId(), 0, pass(0)).andExpect(status().isOk())
                .andExpect(jsonPath("$.group").value("CURRENT"));
    }

    @Test
    void 이용권_직접_등록과_수정은_원장과_예약에_영향이_없다() throws Exception {
        String token = adminToken();
        register(token, "예시", PHONE, pass(1)).andExpect(status().isCreated())
                .andExpect(jsonPath("$.group").value("CURRENT"))
                .andExpect(jsonPath("$.historicalId").value(registeredId()));
        long id = registeredId();
        listAt("/member-directory", token, "keyword", PHONE, "group", "CURRENT")
                .andExpect(jsonPath("$.content[0].manualProduct").value("개인 레슨"))
                .andExpect(jsonPath("$.content[0].manualTotalCount").value(20))
                .andExpect(jsonPath("$.content[0].remainingCount").value(7))
                .andExpect(jsonPath("$.content[0].endDate").value(days(1).toString()))
                .andExpect(jsonPath("$.content[0].saleCount").value(0));
        update(token, id, 1, """
                {"saleId":null,"product":"그룹 레슨","totalCount":12,"ended":true}
                """).andExpect(status().isOk()).andExpect(jsonPath("$.group").value("ENDED"));
        update(token, id, 1, pass(5)).andExpect(status().isConflict());
        update(token, id, 2, """
                {"saleId":null,"ended":false,"remainingCount":13,"endDate":"%s"}
                """.formatted(today())).andExpect(status().isBadRequest());
        update(token, id, 2, """
                {"saleId":null,"ended":false,"remainingCount":4,"endDate":"%s"}
                """.formatted(today())).andExpect(status().isOk());
        listAt("/historical-members/" + id + "/pass-entries", token)
                .andExpect(jsonPath("$.entries[0].product").value("그룹 레슨"))
                .andExpect(jsonPath("$.entries[0].totalCount").value(12))
                .andExpect(jsonPath("$.entries[0].remainingCount").value(4));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM members WHERE phone_number=?", Integer.class, PHONE)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM historical_sales WHERE member_id=?", Integer.class, id)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM passes", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("""
                SELECT summary || changes::text FROM activity_logs WHERE action='DIRECTORY_MEMBER_CREATED' AND target_id=?
                """, String.class, id)).doesNotContain(PHONE);
    }

    @Test
    void 사용_종료와_만료일이_지난_이용권은_종료_회원이_된다() throws Exception {
        String token = adminToken();
        register(token, "종료", PHONE, """
                {"saleId":null,"product":"레슨","totalCount":12,"ended":true}
                """).andExpect(status().isCreated()).andExpect(jsonPath("$.group").value("ENDED"));
        register(token, "만료", "01010007776", pass(-1)).andExpect(status().isCreated())
                .andExpect(jsonPath("$.group").value("ENDED"));
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void 등록_실패는_회원과_이력을_남기지_않는다() throws Exception {
        String email = "registration-rollback@example.com";
        long admin = insertMember(email, "ADMIN");
        try {
            String token = login(email);
            register(token, " ", PHONE, null).andExpect(status().isBadRequest());
            register(token, "오류", "123", null).andExpect(status().isBadRequest());
            for (String invalid : new String[] {
                    pass(0).replace("20,", "6,"), pass(0).replace("20,", "2.5,"),
                    pass(0).replace("개인 레슨", " "), pass(0).replace("false", "true"),
                    pass(0).replace("null", "1"), "{\"ended\":true,\"saleId\":null}"
            }) {
                register(token, "오류", PHONE, invalid).andExpect(status().isBadRequest());
            }
            assertThat(jdbc.queryForObject("SELECT count(*) FROM historical_members WHERE phone=?", Integer.class, PHONE)).isZero();
            assertThat(jdbc.queryForObject("""
                    SELECT count(*) FROM activity_logs WHERE actor_id=? AND action='DIRECTORY_MEMBER_CREATED'
                    """, Integer.class, admin)).isZero();
        } finally {
            jdbc.update("DELETE FROM refresh_tokens WHERE member_id=?", admin);
            jdbc.update("DELETE FROM activity_logs WHERE actor_id=?", admin);
            jdbc.update("DELETE FROM members WHERE id=?", admin);
        }
    }

    @Test
    void 원본_판매의_이름과_총_횟수는_덮어쓸_수_없다() throws Exception {
        String token = adminToken();
        jdbc.update("INSERT INTO historical_members(name,phone) VALUES ('원본',?)", PHONE);
        long id = registeredId();
        long sale = jdbc.queryForObject("""
                INSERT INTO historical_sales(member_id,source_month,source_row,sale_number,paid_at,product,status,category,method)
                VALUES (?,current_date,2,1,now(),'그룹 10회','결제','판매','카드') RETURNING id
                """, Long.class, id);
        update(token, id, 0, pass(1).replace("null", Long.toString(sale))).andExpect(status().isBadRequest());
        register(token, "다른 이름", PHONE, null).andExpect(status().isConflict());
    }
}
