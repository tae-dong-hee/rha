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
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HistoricalPassBalanceController {
    private final JdbcClient jdbc;
    private final AdminGuard guard;
    private final ActivityLogRecorder activity;

    public HistoricalPassBalanceController(JdbcClient jdbc, AdminGuard guard, ActivityLogRecorder activity) {
        this.jdbc = jdbc;
        this.guard = guard;
        this.activity = activity;
    }

    public record BalanceRequest(@NotNull LocalDate endDate,
                                 @NotNull @Min(0) @Max(Integer.MAX_VALUE) @Digits(integer = 10, fraction = 0)
                                 BigDecimal remainingCount) {}
    private record Balance(LocalDate endDate, Integer remainingCount, String name, String phoneSuffix,
                           boolean entriesConfirmed) {}
    public record ImportRow(@NotNull @Min(5) Integer rowNumber, @NotNull @Min(1) Long historicalId,
                            @NotBlank String name, @NotNull @Pattern(regexp = "[0-9]{4}") String phoneSuffix,
                            @NotNull LocalDate endDate,
                            @NotNull @Min(0) @Max(Integer.MAX_VALUE) @Digits(integer = 10, fraction = 0)
                            BigDecimal remainingCount) {}
    public record ImportRequest(@NotNull @Size(min = 1, max = 5000) List<@NotNull @Valid ImportRow> rows) {}
    public record ImportResult(int saved, int unchanged) {}

    @PostMapping("/historical-members/pass-balance-imports")
    @Transactional
    public ImportResult importBalances(@AuthenticationPrincipal AuthenticatedMember admin,
                                       @Valid @RequestBody ImportRequest request) {
        guard.requireAdmin(admin.id());
        var ids = new HashSet<Long>();
        var numbers = new HashSet<Integer>();
        int saved = 0;
        // All imports acquire member locks in the same order.
        for (var row : request.rows().stream().sorted(Comparator.comparing(ImportRow::historicalId)).toList()) {
            if (!ids.add(row.historicalId()) || !numbers.add(row.rowNumber())) {
                throw rowError(row, ErrorCode.INVALID_INPUT, "중복된 행 또는 회원번호입니다.");
            }
            var before = lockedBalance(row.historicalId()).orElseThrow(() ->
                    rowError(row, ErrorCode.PASS_IMPORT_CONFLICT, "회원번호를 찾을 수 없습니다."));
            if (!before.name().equals(row.name()) || !before.phoneSuffix().equals(row.phoneSuffix())) {
                throw rowError(row, ErrorCode.PASS_IMPORT_CONFLICT, "이름 또는 연락처가 회원번호와 일치하지 않습니다.");
            }
            int count = row.remainingCount().intValueExact();
            if (before.entriesConfirmed()) throw rowError(row, ErrorCode.PASS_IMPORT_CONFLICT, "결제별 확인을 완료한 회원입니다.");
            if (row.endDate().equals(before.endDate()) && Objects.equals(count, before.remainingCount())) continue;
            boolean unknown = jdbc.sql("""
                    SELECT EXISTS (SELECT 1 FROM member_directory WHERE historical_id=:id AND pass_group='UNKNOWN')
                    """).param("id", row.historicalId()).query(Boolean.class).single();
            if (!unknown) throw rowError(row, ErrorCode.PASS_IMPORT_CONFLICT, "이미 이용권 정보가 있는 회원입니다.");
            writeBalance(admin, row.historicalId(), before, row.endDate(), count);
            saved++;
        }
        return new ImportResult(saved, request.rows().size() - saved);
    }

    private ApiException rowError(ImportRow row, ErrorCode code, String reason) {
        return new ApiException(code, List.of(new ApiException.Detail(row.rowNumber() + "행", reason)));
    }

    @PutMapping("/historical-members/{id}/pass-balance")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void save(@AuthenticationPrincipal AuthenticatedMember admin, @PathVariable @Min(1) long id,
                     @Valid @RequestBody BalanceRequest request) {
        guard.requireAdmin(admin.id());
        var before = lockedBalance(id).orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (before.entriesConfirmed()) throw new ApiException(ErrorCode.DIRECTORY_CONFLICT);
        int count = request.remainingCount().intValueExact();
        if (request.endDate().equals(before.endDate()) && Objects.equals(count, before.remainingCount())) return;
        writeBalance(admin, id, before, request.endDate(), count);
    }

    private java.util.Optional<Balance> lockedBalance(long id) {
        return jdbc.sql("""
                SELECT pass_end_date AS end_date, pass_remaining_count AS remaining_count, name, right(phone,4) AS phone_suffix,
                       entries_confirmed
                FROM historical_members WHERE id = :id FOR UPDATE
                """).param("id", id).query(Balance.class).optional();
    }

    private void writeBalance(AuthenticatedMember admin, long id, Balance before, LocalDate endDate, int count) {
        jdbc.sql("""
                UPDATE historical_members SET pass_end_date = :endDate, pass_remaining_count = :count,
                    balance_revision = balance_revision + 1 WHERE id = :id
                """).param("endDate", endDate).param("count", count).param("id", id).update();
        jdbc.sql("DELETE FROM directory_classifications WHERE historical_id=:id").param("id", id).update();
        activity.record(ActivityAction.PASS_UPDATED, admin.id(), null, "HISTORICAL_MEMBER", id,
                "기존 회원 이용권 잔여 정보 저장",
                ActivityChange.ifChanged("endDate", before.endDate(), endDate),
                ActivityChange.ifChanged("remainingCount", before.remainingCount(), count));
    }
}
