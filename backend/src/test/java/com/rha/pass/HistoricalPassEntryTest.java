package com.rha.pass;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

@Transactional
class HistoricalPassEntryTest extends PassTestSupport {
    private long historical() {
        return jdbc.queryForObject("""
                INSERT INTO historical_members(name, phone) VALUES ('입력테스트','01012345678') RETURNING id
                """, Long.class);
    }

    private long sale(long id, int row, String product, String status) {
        return jdbc.queryForObject("""
                INSERT INTO historical_sales(member_id, source_month, source_row, sale_number, paid_at,
                                             product, status, category, method, payment_amount)
                VALUES (?, current_date, ?, 10, now(), ?, ?, '결제', '카드', 10000) RETURNING id
                """, Long.class, id, row, product, status);
    }

    private ResultActions write(String token, String path, String json) throws Exception {
        return mockMvc.perform(put(path).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private String form(long id) {
        return "/historical-members/" + id + "/pass-entries";
    }

    private ResultActions save(String token, long id, int revision, String... entries) throws Exception {
        return write(token, form(id), """
                {"revision":%d,"entries":[%s]}
                """.formatted(revision, String.join(",", entries)));
    }

    private String open(long id, Number remaining, LocalDate end) {
        return """
                {"saleId":%d,"ended":false,"remainingCount":%s,"endDate":"%s"}
                """.formatted(id, remaining, end);
    }

    private String ended(long id) {
        return "{\"saleId\":" + id + ",\"ended\":true}";
    }

    private ResultActions directory(String token, String group, int count) throws Exception {
        return listAt("/member-directory", token, "keyword", "입력테스트", "group", group)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.counts." + group).value(1))
                .andExpect(jsonPath("$.content[0].remainingCount").value(count));
    }

    private ResultActions move(String token, long id, String from, String to) throws Exception {
        return write(token, "/member-directory/" + id + "/group",
                "{\"from\":\"" + from + "\",\"to\":\"" + to + "\"}");
    }

    @Test
    void 판매번호가_같아도_결제별로_저장하며_실제_유효한_이용권만_합산한다() throws Exception {
        String token = adminToken();
        long id = historical();
        long first = sale(id, 2, "1:1 개인 10회", "판매");
        long second = sale(id, 3, "그룹 24회", "판매");
        long third = sale(id, 4, "Private 15 / Group 30", "판매");
        sale(id, 5, "그룹 8회", "환불");
        listAt(form(id), token).andExpect(status().isOk())
                .andExpect(jsonPath("$.entries.length()").value(4))
                .andExpect(jsonPath("$.entries[0].excluded").value(true))
                .andExpect(jsonPath("$.entries[1].totalCount").isEmpty())
                .andExpect(jsonPath("$.entries[3].totalCount").value(10))
                .andExpect(jsonPath("$.entries[3].remainingCount").isEmpty());
        save(token, id, 0, open(first, 3, today()), open(second, 4, days(2)), open(third, 5, days(-1)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.group").value("CURRENT"));
        directory(token, "CURRENT", 7).andExpect(jsonPath("$.content[0].endDate").value(days(2).toString()))
                .andExpect(jsonPath("$.content[0].entriesConfirmed").value(true));
        save(token, id, 0, ended(first), ended(second), ended(third)).andExpect(status().isConflict());
        listAt(form(id), token).andExpect(jsonPath("$.revision").value(1))
                .andExpect(jsonPath("$.entries[3].remainingCount").value(3));
        save(token, id, 1, ended(first), ended(second), ended(third))
                .andExpect(status().isOk()).andExpect(jsonPath("$.group").value("ENDED"));
        directory(token, "ENDED", 0);
        listAt(form(id), token).andExpect(jsonPath("$.entries[2].ended").value(true))
                .andExpect(jsonPath("$.entries[2].endDate").isEmpty());
        assertEquals(4, jdbc.queryForObject("SELECT count(*) FROM historical_sales WHERE member_id=?", Integer.class, id));
    }

    @Test
    void 전체_입력과_소유자_횟수_권한을_검증하고_부분_저장을_하지_않는다() throws Exception {
        String admin = adminToken();
        long id = historical();
        long sale = sale(id, 2, "개인 10회", "판매");
        long other = jdbc.queryForObject("""
                INSERT INTO historical_members(name, phone) VALUES ('다른회원','01099999999') RETURNING id
                """, Long.class);
        long foreign = sale(other, 3, "개인 10회", "판매");
        long refund = sale(id, 4, "개인 10회", "환불");
        String member = memberToken();
        listAt(form(id), member).andExpect(status().isForbidden());
        save(member, id, 0, ended(sale)).andExpect(status().isForbidden());
        move(member, -id, "CURRENT", "ENDED").andExpect(status().isForbidden());
        move(admin, -id, "CURRENT", "ENDED").andExpect(status().isConflict());
        save(admin, id, 0).andExpect(status().isBadRequest());
        save(admin, id, 0, ended(sale), ended(sale)).andExpect(status().isBadRequest());
        save(admin, id, 0, ended(foreign)).andExpect(status().isBadRequest());
        save(admin, id, 0, ended(refund)).andExpect(status().isBadRequest());
        save(admin, id, 0, "{\"saleId\":" + sale + ",\"ended\":false}").andExpect(status().isBadRequest());
        for (Number count : new Number[]{0, -1, 1.5, 11}) {
            save(admin, id, 0, open(sale, count, today())).andExpect(status().isBadRequest());
        }
        listAt(form(id), admin).andExpect(jsonPath("$.revision").value(0));
    }

    @Test
    void 수동_분류는_잔여_횟수를_바꾸지_않고_돌아가거나_다시_저장하면_해제된다() throws Exception {
        String admin = adminToken();
        long id = historical();
        long sale = sale(id, 2, "10회", "판매");
        save(admin, id, 0, open(sale, 4, today())).andExpect(status().isOk());
        move(admin, -id, "CURRENT", "ENDED").andExpect(status().isNoContent());
        move(admin, -id, "CURRENT", "ENDED").andExpect(status().isConflict());
        directory(admin, "ENDED", 4).andExpect(jsonPath("$.content[0].manuallyGrouped").value(true));
        move(admin, -id, "ENDED", "CURRENT").andExpect(status().isNoContent());
        directory(admin, "CURRENT", 4).andExpect(jsonPath("$.content[0].manuallyGrouped").value(false));
        move(admin, -id, "CURRENT", "ENDED").andExpect(status().isNoContent());
        save(admin, id, 1, open(sale, 2, today())).andExpect(status().isOk());
        directory(admin, "CURRENT", 2).andExpect(jsonPath("$.content[0].manuallyGrouped").value(false));
    }

    @Test
    void 기존_일괄_입력과_중복되지_않고_가입_후_발급한_이용권은_함께_계산한다() throws Exception {
        String admin = adminToken();
        long id = historical();
        long sale = sale(id, 2, "10회", "판매");
        String path = "/historical-members/" + id + "/pass-balance";
        String old = "{\"remainingCount\":8,\"endDate\":\"" + today() + "\"}";
        write(admin, path, old).andExpect(status().isNoContent());
        listAt(form(id), admin).andExpect(jsonPath("$.entries[0].remainingCount").value(8));
        save(admin, id, 1, open(sale, 2, today())).andExpect(status().isOk());
        write(admin, path, old).andExpect(status().isConflict());
        directory(admin, "CURRENT", 2);
        long member = insertMemberNamed("joined@example.com", "입력테스트");
        move(admin, member, "CURRENT", "ENDED").andExpect(status().isNoContent());
        directory(admin, "ENDED", 2);
        insertActivePass(insertProduct(), member, insertInstructor("i@example.com", "강사"));
        directory(admin, "CURRENT", 12);
        save(admin, id, 2, ended(sale)).andExpect(jsonPath("$.group").value("CURRENT"));
        directory(admin, "CURRENT", 10);
    }

    @Test
    void 환불만_있거나_판매가_없는_회원도_확인할_수_있다() throws Exception {
        String admin = adminToken();
        long id = historical();
        listAt(form(id), admin).andExpect(jsonPath("$.entries[0].saleId").isEmpty());
        save(admin, id, 0, "{\"saleId\":null,\"ended\":true}").andExpect(jsonPath("$.group").value("ENDED"));
        directory(admin, "ENDED", 0);
        sale(id, 2, "10회", "환불");
        save(admin, id, 1).andExpect(jsonPath("$.group").value("ENDED"));
        move(admin, -id, "ENDED", "CURRENT").andExpect(status().isNoContent());
        directory(admin, "CURRENT", 0).andExpect(jsonPath("$.content[0].manuallyGrouped").value(true));
    }
}
