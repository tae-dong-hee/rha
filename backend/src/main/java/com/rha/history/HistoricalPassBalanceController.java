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
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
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
    private record Balance(LocalDate endDate, Integer remainingCount) {}

    @PutMapping("/historical-members/{id}/pass-balance")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void save(@AuthenticationPrincipal AuthenticatedMember admin, @PathVariable @Min(1) long id,
                     @Valid @RequestBody BalanceRequest request) {
        guard.requireAdmin(admin.id());
        var before = jdbc.sql("""
                SELECT pass_end_date AS end_date, pass_remaining_count AS remaining_count
                FROM historical_members WHERE id = :id FOR UPDATE
                """).param("id", id).query(Balance.class).optional()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        int count = request.remainingCount().intValueExact();
        if (request.endDate().equals(before.endDate()) && Objects.equals(count, before.remainingCount())) return;
        jdbc.sql("""
                UPDATE historical_members SET pass_end_date = :endDate, pass_remaining_count = :count WHERE id = :id
                """).param("endDate", request.endDate()).param("count", count).param("id", id).update();
        activity.record(ActivityAction.PASS_UPDATED, admin.id(), null, "HISTORICAL_MEMBER", id,
                "기존 회원 이용권 잔여 정보 저장",
                ActivityChange.ifChanged("endDate", before.endDate(), request.endDate()),
                ActivityChange.ifChanged("remainingCount", before.remainingCount(), count));
    }
}
