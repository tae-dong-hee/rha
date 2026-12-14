package com.rha.history;

import com.rha.activity.ActivityAction;
import com.rha.activity.ActivityChange;
import com.rha.activity.ActivityLogRecorder;
import com.rha.auth.AuthenticatedMember;
import com.rha.common.error.ApiException;
import com.rha.common.error.ErrorCode;
import com.rha.member.AdminGuard;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.text.Normalizer;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HistoricalPassEntryController {
    private static final Pattern COUNT = Pattern.compile("(?<![0-9.,])([1-9][0-9]{0,5})\\s*회");
    private final JdbcClient jdbc;
    private final AdminGuard guard;
    private final ActivityLogRecorder activity;

    public HistoricalPassEntryController(JdbcClient jdbc, AdminGuard guard, ActivityLogRecorder activity) {
        this.jdbc = jdbc;
        this.guard = guard;
        this.activity = activity;
    }

    public record Entry(Long saleId, String product, Instant paidAt, String status, String category,
                        Long amount, boolean excluded, Integer totalCount, boolean ended,
                        Integer remainingCount, LocalDate endDate) {}
    public record Form(long revision, List<Entry> entries) {}
    public record Input(@Min(1) Long saleId, @NotNull Boolean ended,
                        @Min(1) @Max(Integer.MAX_VALUE) @Digits(integer = 10, fraction = 0)
                        BigDecimal remainingCount, LocalDate endDate,
                        @Size(max = 100) String product,
                        @Min(1) @Max(Integer.MAX_VALUE) @Digits(integer = 10, fraction = 0)
                        BigDecimal totalCount) {}
    public record Registration(@NotBlank @Size(max = 50) String name,
                               @NotBlank @jakarta.validation.constraints.Pattern(regexp = "01[0-9]{8,9}") String phone,
                               @Valid Input pass) {}
    public record Registered(long historicalId, String group) {}
    public record Submission(@NotNull @Min(0) Long revision, @NotNull List<@NotNull @Valid Input> entries) {}
    public record Result(String group) {}
    private record MemberState(long balanceRevision, boolean entriesConfirmed, Integer passRemainingCount,
                               LocalDate passEndDate) {}

    @PostMapping("/member-directory")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Registered register(@AuthenticationPrincipal AuthenticatedMember admin,
                               @Valid @RequestBody Registration request) {
        guard.requireAdmin(admin.id());
        var pass = request.pass();
        if (pass != null && (pass.saleId() != null || pass.product() == null || pass.totalCount() == null)) {
            throw new ApiException(ErrorCode.INVALID_INPUT);
        }
        // Existing imports may share a phone. Serialize new registrations without changing those rows.
        jdbc.sql("SELECT pg_advisory_xact_lock(544732, hashtext(:phone))")
                .param("phone", request.phone()).query((rs, i) -> true).single();
        if (jdbc.sql("SELECT EXISTS (SELECT 1 FROM member_directory WHERE phone=:phone)")
                .param("phone", request.phone()).query(Boolean.class).single()) {
            throw new ApiException(ErrorCode.DIRECTORY_PHONE_EXISTS);
        }
        long id = jdbc.sql("""
                INSERT INTO historical_members(name, phone) VALUES (:name, :phone)
                ON CONFLICT DO NOTHING RETURNING id
                """).param("name", Normalizer.normalize(request.name().strip(), Normalizer.Form.NFC))
                .param("phone", request.phone()).query(Long.class).optional()
                .orElseThrow(() -> new ApiException(ErrorCode.DIRECTORY_PHONE_EXISTS));
        activity.record(ActivityAction.DIRECTORY_MEMBER_CREATED, admin.id(), null, "HISTORICAL_MEMBER", id,
                "회원 직접 등록");
        String group = pass == null ? "UNKNOWN" : saveEntries(admin, id, new Submission(0L, List.of(pass))).group();
        return new Registered(id, group);
    }

    @GetMapping("/historical-members/{id}/pass-entries")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Form form(@AuthenticationPrincipal AuthenticatedMember admin, @PathVariable @Min(1) long id) {
        guard.requireAdmin(admin.id());
        var member = state(id, false);
        var rows = entries(id);
        // A single old balance cannot be allocated across multiple purchases without confirmation.
        if (!member.entriesConfirmed() && member.passEndDate() != null
                && rows.stream().filter(e -> !e.excluded()).count() == 1) {
            rows = rows.stream().map(e -> e.excluded() ? e : new Entry(e.saleId(), e.product(), e.paidAt(),
                    e.status(), e.category(), e.amount(), false, e.totalCount(), member.passRemainingCount() == 0,
                    member.passRemainingCount() == 0 ? null : member.passRemainingCount(), member.passEndDate())).toList();
        }
        return new Form(member.balanceRevision(), rows);
    }

    @PutMapping("/historical-members/{id}/pass-entries")
    @Transactional
    public Result save(@AuthenticationPrincipal AuthenticatedMember admin, @PathVariable @Min(1) long id,
                       @Valid @RequestBody Submission request) {
        guard.requireAdmin(admin.id());
        return saveEntries(admin, id, request);
    }

    private Result saveEntries(AuthenticatedMember admin, long id, Submission request) {
        var member = state(id, true);
        if (member.balanceRevision() != request.revision()) throw new ApiException(ErrorCode.DIRECTORY_CONFLICT);
        var before = entries(id).stream().filter(e -> !e.excluded()).toList();
        var inputs = new HashMap<Long, Input>();
        for (var input : request.entries()) {
            if (inputs.put(input.saleId(), input) != null) throw new ApiException(ErrorCode.INVALID_INPUT);
        }
        if (before.size() != inputs.size()) throw new ApiException(ErrorCode.INVALID_INPUT);
        var changes = new ArrayList<ActivityChange>();
        String manualProduct = null;
        Integer manualTotal = null;
        for (var entry : before) {
            var input = inputs.get(entry.saleId());
            if (input == null || (input.product() == null) != (input.totalCount() == null)
                    || (input.product() != null && (entry.saleId() != null || input.product().isBlank()))) {
                throw new ApiException(ErrorCode.INVALID_INPUT);
            }
            Integer total = entry.totalCount();
            if (entry.saleId() == null) {
                // Older clients may omit both fields when updating just the balance.
                String previous = total == null ? null : entry.product();
                manualProduct = input.product() == null ? previous : input.product().strip();
                if (input.totalCount() != null) total = input.totalCount().intValueExact();
                manualTotal = total;
                changes.add(ActivityChange.ifChanged("pass.product", previous, manualProduct));
                changes.add(ActivityChange.ifChanged("pass.totalCount", entry.totalCount(), total));
            }
            if (input.ended()
                    ? input.remainingCount() != null || input.endDate() != null
                    : input.remainingCount() == null || input.endDate() == null
                        || (total != null && input.remainingCount().intValueExact() > total)) {
                throw new ApiException(ErrorCode.INVALID_INPUT);
            }
            String field = entry.saleId() == null ? "pass" : "sale[" + entry.saleId() + "]";
            changes.add(ActivityChange.ifChanged(field + ".ended", entry.ended(), input.ended()));
            changes.add(ActivityChange.ifChanged(field + ".remainingCount", entry.remainingCount(),
                    input.ended() ? null : input.remainingCount().intValueExact()));
            changes.add(ActivityChange.ifChanged(field + ".endDate", entry.endDate(), input.endDate()));
        }
        jdbc.sql("DELETE FROM historical_pass_entries WHERE member_id=:id").param("id", id).update();
        for (var input : request.entries()) {
            jdbc.sql("""
                    INSERT INTO historical_pass_entries(member_id, sale_id, ended, remaining_count, end_date,
                                                        manual_product, manual_total_count)
                    VALUES (:member, :sale, :ended, :remaining, :end, :product, :total)
                    """).param("member", id).param("sale", input.saleId()).param("ended", input.ended())
                    .param("product", manualProduct).param("total", manualTotal)
                    .param("remaining", input.ended() ? null : input.remainingCount().intValueExact())
                    .param("end", input.endDate()).update();
        }
        jdbc.sql("""
                UPDATE historical_members SET entries_confirmed=true, balance_revision=balance_revision+1 WHERE id=:id
                """).param("id", id).update();
        jdbc.sql("DELETE FROM directory_classifications WHERE historical_id=:id").param("id", id).update();
        String group = jdbc.sql("SELECT pass_group FROM member_directory WHERE historical_id=:id")
                .param("id", id).query(String.class).single();
        changes.add(ActivityChange.ifChanged("entriesConfirmed", member.entriesConfirmed(), true));
        activity.record(ActivityAction.PASS_UPDATED, admin.id(), null, "HISTORICAL_MEMBER", id,
                manualProduct == null ? "기존 회원 결제별 이용권 저장" : "회원 이용권 직접 입력", changes.toArray(ActivityChange[]::new));
        return new Result(group);
    }

    private MemberState state(long id, boolean lock) {
        return jdbc.sql("""
                SELECT balance_revision, entries_confirmed, pass_remaining_count, pass_end_date
                FROM historical_members WHERE id=:id
                """ + (lock ? " FOR UPDATE" : "")).param("id", id).query(MemberState.class).optional()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
    }

    private List<Entry> entries(long id) {
        // Left join also yields a single input for a member with no sales.
        return jdbc.sql("""
                SELECT s.id, coalesce(s.product,e.manual_product,'기존 이용권') AS product, s.paid_at,
                       coalesce(s.status,'') AS status, coalesce(s.category,'') AS category,
                       coalesce(s.refund_amount, s.payment_amount) AS amount, s.refund_amount IS NOT NULL AS refund,
                       e.ended, e.remaining_count, e.end_date, e.manual_total_count
                FROM historical_members h
                LEFT JOIN historical_sales s ON s.member_id=h.id
                LEFT JOIN historical_pass_entries e ON e.member_id=h.id AND e.sale_id IS NOT DISTINCT FROM s.id
                WHERE h.id=:id ORDER BY s.paid_at DESC, s.id DESC
                """).param("id", id).query((rs, index) -> {
                    String product = rs.getString("product");
                    String status = rs.getString("status");
                    String category = rs.getString("category");
                    var paidAt = rs.getTimestamp("paid_at");
                    boolean excluded = rs.getBoolean("refund") || status.contains("환불") || status.contains("취소")
                            || category.contains("환불") || category.contains("취소");
                    Long saleId = rs.getObject("id", Long.class);
                    Integer total = saleId == null ? rs.getObject("manual_total_count", Integer.class) : totalCount(product);
                    return new Entry(saleId, product, paidAt == null ? null : paidAt.toInstant(),
                            status, category, rs.getObject("amount", Long.class), excluded, total,
                            rs.getBoolean("ended"), rs.getObject("remaining_count", Integer.class),
                            rs.getObject("end_date", LocalDate.class));
                }).list();
    }

    private static Integer totalCount(String product) {
        if (product.contains("+") || product.contains("/")) return null;
        var match = COUNT.matcher(product);
        if (!match.find()) return null;
        int count = Integer.parseInt(match.group(1));
        return match.find() ? null : count;
    }
}
