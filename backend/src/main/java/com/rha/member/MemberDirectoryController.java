package com.rha.member;

import com.rha.auth.AuthenticatedMember;
import com.rha.common.paging.PageInfo;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.EnumMap;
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
public class MemberDirectoryController {
    private final AdminGuard guard;
    private final JdbcClient jdbc;

    public MemberDirectoryController(AdminGuard guard, JdbcClient jdbc) {
        this.guard = guard;
        this.jdbc = jdbc;
    }

    public enum Group { CURRENT, ENDED, UNKNOWN }
    public record Entry(long id, Long memberId, Long historicalId, String name, String phone,
                        String email, int saleCount, Long remainingCount, LocalDate endDate,
                        LocalDate historicalEndDate, Integer historicalRemainingCount) {}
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
                 FROM member_directory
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
                SELECT id, member_id, historical_id, name, phone, email, sale_count, remaining_count, end_date,
                       historical_end_date, historical_remaining_count
                """ + filter + " AND pass_group=:group ORDER BY name, id LIMIT :size OFFSET :offset")
                .params(args).param("group", group.name()).param("size", size)
                .param("offset", (long) (page - 1) * size).query(Entry.class).list();
        long total = counts.get(group);
        return new DirectoryPage(rows, new PageInfo(page, size, total, (int) Math.ceilDiv(total, size)), counts);
    }
}
