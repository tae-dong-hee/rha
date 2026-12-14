package com.rha.member;

import com.rha.activity.ActivityAction;
import com.rha.activity.ActivityChange;
import com.rha.activity.ActivityLogRecorder;
import com.rha.auth.AuthenticatedMember;
import com.rha.common.error.ApiException;
import com.rha.common.error.ErrorCode;
import com.rha.common.paging.PageInfo;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class MemberDirectoryController {
    private final AdminGuard guard;
    private final JdbcClient jdbc;
    private final ActivityLogRecorder activity;

    public MemberDirectoryController(AdminGuard guard, JdbcClient jdbc, ActivityLogRecorder activity) {
        this.guard = guard;
        this.jdbc = jdbc;
        this.activity = activity;
    }

    public enum Group { CURRENT, ENDED, UNKNOWN }
    public record Entry(long id, Long memberId, Long historicalId, String name, String phone,
                        String email, int saleCount, Long remainingCount, LocalDate endDate,
                        LocalDate historicalEndDate, Integer historicalRemainingCount,
                        boolean entriesConfirmed, boolean manuallyGrouped, String manualProduct,
                        Integer manualTotalCount) {}
    public record DirectoryPage(List<Entry> content, PageInfo pageInfo, Map<Group, Long> counts) {}

    @GetMapping("/member-directory")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public DirectoryPage directory(@AuthenticationPrincipal AuthenticatedMember me, @RequestParam Group group,
                                   @RequestParam(defaultValue = "") @Size(max = 100) String keyword,
                                   @RequestParam(defaultValue = "1") @Min(1) int page,
                                   @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        guard.requireAdmin(me.id());
        String search = keyword.strip();
        String phone = search.matches("[0-9\\s-]+") ? search.replaceAll("[^0-9]", "") : "";
        Map<String, ?> args = Map.of("keyword", search, "phone", phone);
        String filter = """
                 FROM member_directory d
                 LEFT JOIN historical_pass_entries e ON e.member_id=d.historical_id AND e.sale_id IS NULL
                 WHERE (strpos(lower(name),lower(:keyword)) > 0
                        OR strpos(lower(email),lower(:keyword)) > 0
                        OR (:phone <> '' AND strpos(phone,:phone) > 0))
                """;
        var counts = new EnumMap<Group, Long>(Group.class);
        for (Group g : Group.values()) counts.put(g, 0L);
        jdbc.sql("SELECT pass_group, count(*)" + filter + " GROUP BY pass_group").params(args)
                .query((rs, i) -> Map.entry(Group.valueOf(rs.getString(1)), rs.getLong(2)))
                .list().forEach(row -> counts.put(row.getKey(), row.getValue()));
        var rows = jdbc.sql("""
                SELECT id, d.member_id, historical_id, name, phone, email, sale_count, d.remaining_count, d.end_date,
                       historical_end_date, historical_remaining_count, entries_confirmed, manually_grouped,
                       e.manual_product, e.manual_total_count
                """ + filter + " AND pass_group=:group ORDER BY name, id LIMIT :size OFFSET :offset")
                .params(args).param("group", group.name()).param("size", size)
                .param("offset", (long) (page - 1) * size).query(Entry.class).list();
        long total = counts.get(group);
        return new DirectoryPage(rows, new PageInfo(page, size, total, (int) Math.ceilDiv(total, size)), counts);
    }

    public record Move(Group from, Group to) {}
    private record Classification(Long memberId, Long historicalId, String passGroup, String automaticGroup) {}

    @PutMapping("/member-directory/{id}/group")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void move(@AuthenticationPrincipal AuthenticatedMember me, @PathVariable long id,
                     @RequestBody Move request) {
        guard.requireAdmin(me.id());
        if (id == 0 || request.from() == null || request.to() == null || request.from() == request.to()
                || request.from() == Group.UNKNOWN || request.to() == Group.UNKNOWN) {
            throw new ApiException(ErrorCode.INVALID_INPUT);
        }
        // Serialize moves with one another and with edits to the linked historical balance.
        jdbc.sql("""
                SELECT h.id FROM historical_members h JOIN member_directory d ON d.historical_id=h.id
                WHERE d.id=:id FOR UPDATE OF h
                """).param("id", id).query(Long.class).optional();
        if (id > 0) {
            jdbc.sql("SELECT id FROM members WHERE id=:id FOR UPDATE")
                    .param("id", id).query(Long.class).optional();
        }
        Classification row = jdbc.sql("""
                SELECT member_id, historical_id, pass_group, automatic_group FROM member_directory WHERE id=:id
                """).param("id", id).query(Classification.class).optional()
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND));
        if (!request.from().name().equals(row.passGroup())) throw new ApiException(ErrorCode.DIRECTORY_CONFLICT);
        jdbc.sql("DELETE FROM directory_classifications WHERE directory_id=:id").param("id", id).update();
        if (!request.to().name().equals(row.automaticGroup())) {
            jdbc.sql("""
                    INSERT INTO directory_classifications(directory_id, member_id, historical_id, target_group)
                    VALUES (:id, :member, :historical, :target)
                    """).param("id", id).param("member", row.memberId()).param("historical", row.historicalId())
                    .param("target", request.to().name()).update();
        }
        activity.record(ActivityAction.MEMBER_UPDATED, me.id(), row.memberId(),
                id > 0 ? "MEMBER" : "HISTORICAL_MEMBER", Math.abs(id), "회원 목록 분류 변경",
                ActivityChange.of("directoryGroup", request.from(), request.to()));
    }
}
