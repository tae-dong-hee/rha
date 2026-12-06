package com.rha.pass;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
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

    @Test
    void 기존_회원의_이용권을_수정해도_판매는_같은_회원에게_연결된다() throws Exception {
        String token = adminToken();
        long historical = jdbc.queryForObject("""
                INSERT INTO historical_members(name,phone) VALUES ('이전회원','01000000000') RETURNING id
                """, Long.class);
        long sale = jdbc.queryForObject("""
                INSERT INTO historical_sales(member_id,source_month,source_row,sale_number,paid_at,product,status,category,method,payment_amount)
                VALUES (?,current_date,2,15,now(),'상품','결제','판매','카드',90000) RETURNING id
                """, Long.class, historical);

        saveBalance(token, historical, today(), 3).andExpect(status().isNoContent());
        assertBalance(token, "CURRENT", historical, today(), 3, 3);
        saveBalance(token, historical, days(-1), 3).andExpect(status().isNoContent());
        assertBalance(token, "ENDED", historical, days(-1), 3, 0);
        saveBalance(token, historical, days(7), 0).andExpect(status().isNoContent());
        assertBalance(token, "ENDED", historical, days(7), 0, 0);
        saveBalance(token, historical, days(7), 5).andExpect(status().isNoContent());
        assertBalance(token, "CURRENT", historical, days(7), 5, 5);

        long member = insertMemberNamed("linked@example.com", "이전회원");
        jdbc.update("UPDATE members SET phone_number='01000000000' WHERE id=?", member);
        insertActivePass(insertProduct(), member, insertInstructor("teacher@example.com", "시험강사"));
        assertBalance(token, "CURRENT", historical, days(7), 5, 15);
        saveBalance(token, historical, days(7), 0).andExpect(status().isNoContent());
        assertBalance(token, "CURRENT", historical, days(7), 0, 10);

        listAt("/historical-sales", token, "memberId", Long.toString(historical))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].id").value(sale))
                .andExpect(jsonPath("$.content[0].memberId").value(historical))
                .andExpect(jsonPath("$.paymentTotal").value(90000));
    }

    private void assertBalance(String token, String group, long id, LocalDate end, int entered, int usable) throws Exception {
        listAt("/member-directory", token, "group", group, "keyword", "이전회원")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pageInfo.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].historicalId").value(id))
                .andExpect(jsonPath("$.content[0].historicalEndDate").value(end.toString()))
                .andExpect(jsonPath("$.content[0].historicalRemainingCount").value(entered))
                .andExpect(jsonPath("$.content[0].remainingCount").value(usable))
                .andExpect(jsonPath("$.content[0].saleCount").value(1));
    }

    private ResultActions saveBalance(String token, long id, LocalDate end, Number count) throws Exception {
        return mockMvc.perform(put("/historical-members/{id}/pass-balance", id)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).contentType(MediaType.APPLICATION_JSON)
                .content("{\"endDate\":\"" + end + "\",\"remainingCount\":" + count + "}"));
    }

    @Test
    void 기존_이용권에_잘못된_횟수와_권한없는_수정을_거절한다() throws Exception {
        String token = adminToken();
        saveBalance(token, 100, today(), -1).andExpect(status().isBadRequest());
        saveBalance(token, 100, today(), 1.5).andExpect(status().isBadRequest());
        saveBalance(token, 100, today(), 1).andExpect(status().isNotFound());
        saveBalance(memberToken(), 100, today(), 1).andExpect(status().isForbidden());
        saveBalance(instructorToken(), 100, today(), 1).andExpect(status().isForbidden());
    }

    @Test
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    @org.springframework.test.context.jdbc.Sql(statements = "DELETE FROM historical_members WHERE name='예시' AND phone IN ('01010001111','01010002222')", executionPhase = org.springframework.test.context.jdbc.Sql.ExecutionPhase.AFTER_TEST_METHOD)
    void 일괄_입력은_충돌하면_롤백하고_같은_파일은_중복_저장하지_않는다() throws Exception {
        String token = adminToken();
        long one = jdbc.queryForObject("INSERT INTO historical_members(name,phone) VALUES ('예시','01010001111') RETURNING id", Long.class);
        long two = jdbc.queryForObject("INSERT INTO historical_members(name,phone) VALUES ('예시','01010002222') RETURNING id", Long.class);
        String first = importRow(one, 5, "1111", 3);
        String second = importRow(two, 6, "2222", 0);
        bulk(token, first, importRow(two, 6, "1111", 0)).andExpect(status().isConflict());
        listAt("/member-directory",token,"group","UNKNOWN","keyword","예시").andExpect(jsonPath("$.pageInfo.totalElements").value(2));
        bulk(token, first, first).andExpect(status().isBadRequest());
        bulk(memberToken(),first,second).andExpect(status().isForbidden());
        bulk(token,first,second).andExpect(status().isOk()).andExpect(jsonPath("$.saved").value(2));
        bulk(token,first,second).andExpect(status().isOk()).andExpect(jsonPath("$.unchanged").value(2));
        bulk(token,importRow(one,5,"1111",0)).andExpect(status().isConflict());
        for (String group : new String[]{"CURRENT","ENDED"}) {
            listAt("/member-directory", token, "group",group,"keyword","예시").andExpect(jsonPath("$.pageInfo.totalElements").value(1));
        }
    }

    private String importRow(long id, int row, String suffix, int count) {
        return """
                {"rowNumber":%d,"historicalId":%d,"name":"예시","phoneSuffix":"%s","endDate":"%s","remainingCount":%d}
                """.formatted(row, id, suffix, today(), count);
    }

    private ResultActions bulk(String token, String... rows) throws Exception {
        return mockMvc.perform(post("/historical-members/pass-balance-imports")
                .header(HttpHeaders.AUTHORIZATION,"Bearer " + token).contentType(MediaType.APPLICATION_JSON)
                .content("{\"rows\":[" + String.join(",",rows) + "]}"));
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
