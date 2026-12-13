package com.rha.pass;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

@Transactional
class HistoricalSalesSummaryTest extends PassTestSupport {
    private static final String SUMMARY = "/historical-sales/summary";
    private static final String SALES = "/historical-sales";

    private long insertArchive() {
        long memberId = jdbc.queryForObject("""
                INSERT INTO historical_members(name, phone) VALUES ('가회원','01000000001') RETURNING id
                """, Long.class);
        long other = jdbc.queryForObject("""
                INSERT INTO historical_members(name, phone) VALUES ('나회원','01000000002') RETURNING id
                """, Long.class);
        jdbc.update("""
                INSERT INTO historical_sales(member_id, source_month, source_row, sale_number, paid_at,
                    product, status, category, method, payment_amount, refund_amount)
                VALUES (?, '2025-12-01', 2, 1, now(), '수업', '환불', '결제', '카드', 80000, null),
                       (?, '2026-01-01', 2, 1, now(), '수업', '환불', '환불', '카드', null, -50000),
                       (?, '2026-01-01', 3, 1, now(), '수업', '환불', '환불 시 재결제', '현금', 10000, null),
                       (?, '2026-01-01', 4, 2, now(), '수업', '판매', '결제', '카드', 40000, null),
                       (?, '2026-01-01', 5, 2, now(), '수업', '판매', '미수금', '카드', 15000, null)
                """, memberId, memberId, memberId, other, other);
        return memberId;
    }

    @Test
    void 월별_원본_금액만_집계하고_개인정보는_제외한다() throws Exception {
        String token = adminToken();
        listAt(SUMMARY, token).andExpect(status().isOk()).andExpect(jsonPath("$.months").isEmpty());
        insertArchive();
        listAt(SUMMARY, token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.months.length()").value(2))
                .andExpect(jsonPath("$.months[0].sourceMonth").value("2026-01"))
                .andExpect(jsonPath("$.months[0].rowCount").value(4))
                .andExpect(jsonPath("$.months[0].paymentTotal").value(65000))
                .andExpect(jsonPath("$.months[0].refundTotal").value(-50000))
                .andExpect(jsonPath("$.months[0].receivablePaymentTotal").value(15000))
                .andExpect(jsonPath("$.months[1].sourceMonth").value("2025-12"))
                .andExpect(jsonPath("$.months[1].paymentTotal").value(80000))
                .andExpect(jsonPath("$.months[1].refundTotal").value(0))
                .andExpect(jsonPath("$.months[1].receivablePaymentTotal").value(0))
                .andExpect(jsonPath("$..phone").doesNotExist())
                .andExpect(jsonPath("$..name").doesNotExist());
    }

    @Test
    void 월별_거래의_회원_필터와_합계는_페이징_전_같은_조건을_적용한다() throws Exception {
        String token = adminToken();
        long id = insertArchive();
        listAt(SALES, token, "sourceMonth", "2026-01", "page", "2", "size", "2")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(2))
                .andExpect(jsonPath("$.content[1].sourceMonth").value("2026-01"))
                .andExpect(jsonPath("$.pageInfo.totalElements").value(4))
                .andExpect(jsonPath("$.paymentTotal").value(65000))
                .andExpect(jsonPath("$.refundTotal").value(-50000));
        listAt(SALES, token, "sourceMonth", "2026-01", "memberId", Long.toString(id))
                .andExpect(jsonPath("$.pageInfo.totalElements").value(2))
                .andExpect(jsonPath("$.paymentTotal").value(10000))
                .andExpect(jsonPath("$.refundTotal").value(-50000));
        listAt(SALES, token, "sourceMonth", "2026-02")
                .andExpect(jsonPath("$.content").isEmpty())
                .andExpect(jsonPath("$.paymentTotal").value(0));
        listAt(SALES, token).andExpect(jsonPath("$.paymentTotal").value(145000));
    }

    @Test
    void 잘못된_월과_비관리자_조회를_차단한다() throws Exception {
        String admin = adminToken();
        for (String value : new String[]{"2026-00", "2026-13", "2026-1", "", "2026-01-01"}) {
            listAt(SALES, admin, "sourceMonth", value).andExpect(status().isBadRequest());
        }
        mockMvc.perform(get(SUMMARY)).andExpect(status().isUnauthorized());
        listAt(SUMMARY, memberToken()).andExpect(status().isForbidden());
        listAt(SUMMARY, instructorToken()).andExpect(status().isForbidden());
    }
}
