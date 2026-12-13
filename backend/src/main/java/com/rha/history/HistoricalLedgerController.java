package com.rha.history;

import com.rha.auth.AuthenticatedMember;
import com.rha.common.paging.PageInfo;
import com.rha.member.AdminGuard;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class HistoricalLedgerController {
    private final JdbcClient jdbc;
    private final AdminGuard guard;

    public HistoricalLedgerController(JdbcClient jdbc, AdminGuard guard) {
        this.jdbc = jdbc;
        this.guard = guard;
    }

    public record Member(long id, String name, String phone, int saleCount) {}
    public record Sale(long id, long memberId, String name, String phone, String sourceMonth,
                       int sourceRow, long saleNumber, Instant paidAt, String product, String status,
                       String category, String method, Long paymentAmount, Long refundAmount) {}
    public record Members(List<Member> content, PageInfo pageInfo) {}
    public record Sales(List<Sale> content, PageInfo pageInfo, long paymentTotal, long refundTotal) {}
    public record SalesMonth(String sourceMonth, long rowCount, long paymentTotal, long refundTotal,
                             long receivablePaymentTotal) {}
    public record SalesSummary(List<SalesMonth> months) {}
    record Totals(long count, long paymentTotal, long refundTotal) {}

    private PageInfo pageInfo(int page, int size, long count) {
        return new PageInfo(page, size, count, (int) Math.ceilDiv(count, size));
    }

    @GetMapping("/historical-members")
    public Members members(@AuthenticationPrincipal AuthenticatedMember me,
                           @RequestParam(defaultValue = "") @Size(max = 100) String keyword,
                           @RequestParam(defaultValue = "1") @Min(1) int page,
                           @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        guard.requireAdmin(me.id());
        String filter = " WHERE strpos(lower(m.name), lower(:keyword)) > 0 OR strpos(m.phone, :keyword) > 0 ";
        String search = keyword.trim();
        long count = jdbc.sql("SELECT count(*) FROM historical_members m" + filter)
                .param("keyword", search).query(Long.class).single();
        List<Member> rows = jdbc.sql("""
                SELECT m.id, m.name, m.phone,
                       (SELECT count(*) FROM historical_sales s WHERE s.member_id=m.id) AS sale_count
                FROM historical_members m
                """ + filter + " ORDER BY m.name, m.id LIMIT :size OFFSET :offset")
                .param("keyword", search).param("size", size).param("offset", (long) (page - 1) * size)
                .query(Member.class).list();
        return new Members(rows, pageInfo(page, size, count));
    }

    @GetMapping("/historical-sales/summary")
    public SalesSummary salesSummary(@AuthenticationPrincipal AuthenticatedMember me) {
        guard.requireAdmin(me.id());
        // 결제분류가 미수금인 행도 원본 결제액에 포함된다. 판매상태와 무관하게 환불지급액만 집계한다.
        return new SalesSummary(jdbc.sql("""
                SELECT to_char(source_month, 'YYYY-MM') AS source_month, count(*) AS row_count,
                       coalesce(sum(payment_amount), 0) AS payment_total,
                       coalesce(sum(refund_amount), 0) AS refund_total,
                       coalesce(sum(payment_amount) FILTER (WHERE category = '미수금'), 0) AS receivable_payment_total
                FROM historical_sales
                GROUP BY 1 ORDER BY 1 DESC
                """).query(SalesMonth.class).list());
    }

    @GetMapping("/historical-sales")
    public Sales sales(@AuthenticationPrincipal AuthenticatedMember me,
                       @RequestParam(required = false) @Min(1) Long memberId,
                       @RequestParam(required = false) @Pattern(regexp = "[1-9][0-9]{3}-(0[1-9]|1[0-2])")
                       String sourceMonth,
                       @RequestParam(defaultValue = "1") @Min(1) int page,
                       @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        guard.requireAdmin(me.id());
        String filter = " WHERE TRUE";
        Map<String, Object> params = new HashMap<>();
        if (memberId != null) {
            filter += " AND s.member_id = :memberId";
            params.put("memberId", memberId);
        }
        if (sourceMonth != null) {
            YearMonth month = YearMonth.parse(sourceMonth);
            filter += " AND s.source_month BETWEEN :firstDay AND :lastDay";
            params.put("firstDay", month.atDay(1));
            params.put("lastDay", month.atEndOfMonth());
        }
        Totals totals = jdbc.sql("""
                SELECT count(*) AS count, coalesce(sum(payment_amount),0) AS payment_total,
                       coalesce(sum(refund_amount),0) AS refund_total FROM historical_sales s
                """ + filter).params(params).query(Totals.class).single();
        List<Sale> rows = jdbc.sql("""
                SELECT s.id, s.member_id, m.name, m.phone, to_char(s.source_month,'YYYY-MM') AS source_month,
                       s.source_row, s.sale_number, s.paid_at, s.product, s.status, s.category,
                       s.method, s.payment_amount, s.refund_amount
                FROM historical_sales s JOIN historical_members m ON m.id=s.member_id
                """ + filter + " ORDER BY s.paid_at DESC, s.id DESC LIMIT :size OFFSET :offset")
                .params(params).param("size", size).param("offset", (long) (page - 1) * size)
                .query((rs, i) -> new Sale(rs.getLong("id"), rs.getLong("member_id"), rs.getString("name"),
                        rs.getString("phone"), rs.getString("source_month"), rs.getInt("source_row"),
                        rs.getLong("sale_number"), rs.getTimestamp("paid_at").toInstant(), rs.getString("product"),
                        rs.getString("status"), rs.getString("category"), rs.getString("method"),
                        rs.getObject("payment_amount", Long.class), rs.getObject("refund_amount", Long.class)))
                .list();
        return new Sales(rows, pageInfo(page, size, totals.count()), totals.paymentTotal(), totals.refundTotal());
    }
}
