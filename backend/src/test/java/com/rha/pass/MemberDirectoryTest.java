package com.rha.pass;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

@Transactional
class MemberDirectoryTest extends PassTestSupport {
    @Test
    void 동일한_기존_회원의_만료와_재구매를_조회에_반영한다() throws Exception {
        String token = adminToken();
        long member = insertMemberNamed("test@example.com", "테스트회원");
        long historical = jdbc.queryForObject("""
                INSERT INTO historical_members(name,phone) VALUES ('테스트회원','01012345678') RETURNING id
                """, Long.class);
        long product = insertProduct();
        long instructor = insertInstructor("teacher@example.com", "강사");
        assertGroup(token, "UNKNOWN", member, historical);
        long pass = insertPass(product, member, instructor, 100, 10, 1, days(-10), today(), "ACTIVE");
        assertGroup(token, "CURRENT", member, historical);
        jdbc.update("UPDATE passes SET end_date=? WHERE id=?", days(-1), pass);
        assertGroup(token, "ENDED", member, historical);
        long renewal = insertActivePass(product, member, instructor);
        assertGroup(token, "CURRENT", member, historical);
        jdbc.update("UPDATE passes SET remaining_count=0 WHERE id=?", renewal);
        assertGroup(token, "ENDED", member, historical);
        jdbc.update("UPDATE passes SET remaining_count=10,status='REFUNDED' WHERE id=?", renewal);
        assertGroup(token, "ENDED", member, historical);
    }

    private void assertGroup(String token, String group, long member, long historical) throws Exception {
        var result = listAt("/member-directory", token, "group", group, "keyword", "010-1234")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pageInfo.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].memberId").value(member))
                .andExpect(jsonPath("$.content[0].historicalId").value(historical));
        for (String key : new String[]{"CURRENT", "ENDED", "UNKNOWN"}) {
            result.andExpect(jsonPath("$.counts." + key).value(key.equals(group) ? 1 : 0));
        }
    }

    @Test
    void 일반_회원은_회원_목록을_열람할_수_없다() throws Exception {
        listAt("/member-directory", memberToken(), "group", "CURRENT").andExpect(status().isForbidden());
    }
}
