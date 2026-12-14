package com.rha.activity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** GET /activity-logs, GET /activity-log-actions. */
class ActivityLogQueryTest extends ActivityLogTestSupport {

    String token;
    long adminId;
    long instructorId;
    long memberId;

    @BeforeEach
    void prepare() throws Exception {
        token = adminToken();
        adminId = jdbc.queryForObject("SELECT id FROM members WHERE email = 'admin@example.com'", Long.class);
        jdbc.update("UPDATE members SET system_activity_access = true WHERE id = ?", adminId);
        instructorId = insertMember("i@example.com", "김강사", "INSTRUCTOR", "ACTIVE", T0);
        memberId = insertMember("a@example.com", "이회원", "MEMBER", "ACTIVE", T0);
        clearLogs();
    }

    // ===== 접근 제어 =====

    @Test
    void 인증_없이는_401이다() throws Exception {
        query(null).andExpect(status().isUnauthorized());
        catalog(null).andExpect(status().isUnauthorized());
    }

    @Test
    void 관리자가_아니면_403이다() throws Exception {
        String memberToken = login("a@example.com");
        String instructorToken = login("i@example.com");

        query(memberToken).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("PERMISSION_DENIED"));
        query(instructorToken).andExpect(status().isForbidden());
        catalog(memberToken).andExpect(status().isForbidden());
        catalog(instructorToken).andExpect(status().isForbidden());
    }

    @Test
    void 비활성_관리자는_403이다() throws Exception {
        jdbc.update("UPDATE members SET status = 'INACTIVE' WHERE id = ?", adminId);

        query(token).andExpect(status().isForbidden());
    }

    @Test
    void 관리자_확인이_필터_형식_확인보다_먼저다() throws Exception {
        query(login("a@example.com"), "order", "UP").andExpect(status().isForbidden());
    }

    // ===== 목록 =====

    @Test
    void 이력이_없으면_빈_목록이다() throws Exception {
        query(token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(0)))
                .andExpect(jsonPath("$.pageInfo.page").value(1))
                .andExpect(jsonPath("$.pageInfo.totalElements").value(0));
    }

    @Test
    void 응답에_행위자와_영향받은_회원과_변경_내역이_담긴다() throws Exception {
        long id = insertLog(T0, "LESSON", "LESSON_UPDATED", instructorId, "INSTRUCTOR", memberId, "LESSON", 15L,
                "수업 '아침 필라테스' 수정", "[{\"field\":\"startAt\",\"before\":\"A\",\"after\":\"B\"}]");

        query(token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].id").value(id))
                .andExpect(jsonPath("$.content[0].occurredAt").value("2026-10-05T00:00:00Z"))
                .andExpect(jsonPath("$.content[0].category").value("LESSON"))
                .andExpect(jsonPath("$.content[0].action").value("LESSON_UPDATED"))
                .andExpect(jsonPath("$.content[0].actionName").value("수업 수정"))
                .andExpect(jsonPath("$.content[0].actor.id").value(instructorId))
                .andExpect(jsonPath("$.content[0].actor.name").value("김강사"))
                .andExpect(jsonPath("$.content[0].actor.role").value("INSTRUCTOR"))
                .andExpect(jsonPath("$.content[0].subjectMember.id").value(memberId))
                .andExpect(jsonPath("$.content[0].subjectMember.name").value("이회원"))
                .andExpect(jsonPath("$.content[0].targetType").value("LESSON"))
                .andExpect(jsonPath("$.content[0].targetId").value(15))
                .andExpect(jsonPath("$.content[0].summary").value("수업 '아침 필라테스' 수정"))
                .andExpect(jsonPath("$.content[0].changes[0].field").value("startAt"))
                .andExpect(jsonPath("$.content[0].changes[0].before").value("A"))
                .andExpect(jsonPath("$.content[0].changes[0].after").value("B"));
    }

    @Test
    void 행위자와_대상이_없는_이력은_null이고_변경_내역은_빈_배열이다() throws Exception {
        insertLog(T0, "LESSON", "LESSON_PUBLISHED");

        query(token)
                .andExpect(jsonPath("$.content[0].actor").value(nullValue()))
                .andExpect(jsonPath("$.content[0].subjectMember").value(nullValue()))
                .andExpect(jsonPath("$.content[0].targetType").value(nullValue()))
                .andExpect(jsonPath("$.content[0].targetId").value(nullValue()))
                .andExpect(jsonPath("$.content[0].changes", hasSize(0)));
    }

    @Test
    void 행위자의_역할은_행동_당시_역할이다() throws Exception {
        insertLog(T0, "MEMBER", "MEMBER_UPDATED", memberId, "INSTRUCTOR", null, null, null, "요약", "[]");

        query(token).andExpect(jsonPath("$.content[0].actor.role").value("INSTRUCTOR"));
    }

    @Test
    void 알_수_없는_행위_코드도_코드_그대로_표시한다() throws Exception {
        insertLog(T0, "FUTURE", "FUTURE_THING");

        query(token)
                .andExpect(jsonPath("$.content[0].action").value("FUTURE_THING"))
                .andExpect(jsonPath("$.content[0].actionName").value("FUTURE_THING"));
    }

    @Test
    void 운영_범위는_행위자에_관계없이_인증_다섯_행위를_목록과_건수에서_제외한다() throws Exception {
        long other = insertMember("other@example.com", "ADMIN");
        String operations = login("other@example.com");
        clearLogs();
        List<String> restricted = List.of("LOGIN", "LOGIN_FAILED", "LOGOUT", "PASSWORD_CHANGED", "PASSWORD_RESET");
        for (String action : restricted) {
            insertLog(T0, "AUTH", action, adminId, "ADMIN", adminId, "MEMBER", adminId, "인증", "[]");
            insertLog(T0, "AUTH", action, other, "ADMIN", other, "MEMBER", other, "인증", "[]");
        }
        insertLog(T0, "AUTH", "LOGIN_FAILED");
        insertLog(T0, "AUTH", "SIGN_UP");
        insertLog(T0, "AUTH", "ACCOUNT_WITHDRAWN");
        insertLog(T0, "PERMISSION", "PERMISSIONS_UPDATED", adminId, "ADMIN", other, "MEMBER", other, "권한", "[]");
        insertLog(T0, "PAYMENT", "PAYMENT_RECORDED", adminId, "ADMIN", memberId, "PASS_PAYMENT", 1L, "결제", "[]");

        query(operations, "size", "3", "page", "2")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scope").value("OPERATIONS"))
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.pageInfo.totalElements").value(4))
                .andExpect(jsonPath("$.pageInfo.totalPages").value(2));
        query(operations, "category", "AUTH").andExpect(jsonPath("$.content", hasSize(2)));
        query(operations, "actorId", String.valueOf(adminId))
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[*].action", hasItem("PAYMENT_RECORDED")));
        for (String action : restricted) {
            query(operations, "action", action, "scope", "SYSTEM")
                    .andExpect(jsonPath("$.pageInfo.totalElements").value(0));
        }
        query(operations, "targetType", "MEMBER", "targetId", String.valueOf(adminId))
                .andExpect(jsonPath("$.content", hasSize(0)));
        String body = catalog(operations).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        List<String> auth = JsonPath.read(body, "$.categories[?(@.code=='AUTH')].actions[*].code");
        assertThat(auth).containsExactly("SIGN_UP", "ACCOUNT_WITHDRAWN");
        query(token).andExpect(jsonPath("$.scope").value("SYSTEM"))
                .andExpect(jsonPath("$.pageInfo.totalElements").value(15));
        assertThat(logCount()).isEqualTo(15);
    }

    @Test
    void 권한_상세는_시스템만_보고_본인에게는_변경_사실과_시각만_보인다() throws Exception {
        long viewer = insertMember("viewer@example.com", "ADMIN");
        String operations = login("viewer@example.com");
        clearLogs();
        String role = "[{\"field\":\"role\",\"before\":\"MEMBER\",\"after\":\"ADMIN\"}]";
        String detail = "[{\"field\":\"활동 이력 조회 범위\",\"before\":\"전체\",\"after\":\"운영\"}]";
        for (long subject : List.of(viewer, instructorId)) {
            insertLog(T0, "MEMBER", "MEMBER_UPDATED", adminId, "ADMIN", subject, "MEMBER", subject, "승격 상세", role);
            insertLog(T0.plusSeconds(1), "PERMISSION", "PERMISSIONS_UPDATED", null, null, subject, "MEMBER",
                    subject, "범위 상세", detail);
        }
        insertLog(T0, "PERMISSION", "PERMISSIONS_UPDATED", adminId, "ADMIN", null, null, null, "미지정", "[]");
        query(operations, "action", "PERMISSIONS_UPDATED", "category", "PERMISSION", "size", "1", "page", "2")
                .andExpect(jsonPath("$.pageInfo.totalElements").value(2))
                .andExpect(jsonPath("$.pageInfo.totalPages").value(2))
                .andExpect(jsonPath("$.content[0].occurredAt").value("2026-10-05T00:00:00Z"))
                .andExpect(jsonPath("$.content[0].summary").value("본인 계정의 권한이 변경되었습니다."))
                .andExpect(jsonPath("$.content[0].actionName").value("본인 권한 변경"))
                .andExpect(jsonPath("$.content[0].actor").value(nullValue()))
                .andExpect(jsonPath("$.content[0].targetId").value(nullValue()))
                .andExpect(jsonPath("$.content[0].targetType").value(nullValue()))
                .andExpect(jsonPath("$.content[0].changes", hasSize(0)));
        query(operations).andExpect(jsonPath("$.content", hasSize(2)))
                .andExpect(jsonPath("$.content[0].changes", hasSize(0)))
                .andExpect(jsonPath("$.content[0].summary").value("본인 계정의 권한이 변경되었습니다."));
        query(operations, "actorRole", "ADMIN").andExpect(jsonPath("$.content", hasSize(0)));
        query(operations, "targetType", "MEMBER").andExpect(jsonPath("$.content", hasSize(0)));
        query(operations, "action", "MEMBER_UPDATED").andExpect(jsonPath("$.content", hasSize(0)));
        query(operations, "subjectMemberId", String.valueOf(instructorId))
                .andExpect(jsonPath("$.pageInfo.totalElements").value(0));
        catalog(operations).andExpect(jsonPath("$.categories[2].actions[0].name").value("본인 권한 변경"));
        query(token, "subjectMemberId", String.valueOf(viewer))
                .andExpect(jsonPath("$.content[0].summary").value("범위 상세"))
                .andExpect(jsonPath("$.content[0].changes[0].before").value("전체"))
                .andExpect(jsonPath("$.content[1].actor.id").value(adminId))
                .andExpect(jsonPath("$.content[1].changes[0].after").value("ADMIN"));
        assertThat(logCount()).isEqualTo(5);
    }

    @Test
    void 역할과_프로필을_같이_바꾸면_일반_수정_내역은_유지한다() throws Exception {
        long viewer = insertMember("viewer@example.com", "ADMIN");
        String operations = login("viewer@example.com");
        clearLogs();
        for (long subject : List.of(viewer, memberId)) {
            insertLog(T0, "MEMBER", "MEMBER_UPDATED", adminId, "ADMIN", subject, "MEMBER", subject,
                    "원본", """
                    [{"field":"name","before":"A","after":"B"},{"field":"role","before":"MEMBER","after":"ADMIN"}]
                    """);
        }
        query(operations, "action", "MEMBER_UPDATED")
                .andExpect(jsonPath("$.content", hasSize(2)))
                .andExpect(jsonPath("$.content[0].summary").value("회원 정보 수정"))
                .andExpect(jsonPath("$.content[1].summary").value("본인 계정의 회원 정보와 권한이 변경되었습니다."))
                .andExpect(jsonPath("$.content[0].changes", hasSize(1)))
                .andExpect(jsonPath("$.content[0].changes[0].field").value("name"))
                .andExpect(jsonPath("$.content[1].changes", hasSize(1)));
        query(token).andExpect(jsonPath("$.content[0].changes", hasSize(2)));
    }

    @Test
    void 기존_로그인에서도_현재_이력_권한으로_목록과_필터를_판정한다() throws Exception {
        insertLog(T0, "AUTH", "LOGIN");
        query(token).andExpect(jsonPath("$.content", hasSize(1)));
        jdbc.update("UPDATE members SET system_activity_access = false WHERE id = ?", adminId);
        query(token).andExpect(jsonPath("$.content", hasSize(0)))
                .andExpect(jsonPath("$.scope").value("OPERATIONS"));
        catalog(token).andExpect(jsonPath("$.categories[0].actions", hasSize(2)));
    }

    // ===== 정렬과 페이징 =====

    @Test
    void 기본은_최신순이고_시각이_같으면_id_내림차순이다() throws Exception {
        long a = insertLog(T0, "LESSON", "LESSON_CREATED");
        long b = insertLog(T0.plusSeconds(60), "LESSON", "LESSON_CREATED");
        long c = insertLog(T0.plusSeconds(60), "LESSON", "LESSON_CREATED");

        String body = query(token).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        List<Integer> ids = JsonPath.read(body, "$.content[*].id");
        assertThat(ids).containsExactly((int) c, (int) b, (int) a);
    }

    @Test
    void order가_ASC이면_오래된_순이고_시각이_같으면_id_오름차순이다() throws Exception {
        long a = insertLog(T0, "LESSON", "LESSON_CREATED");
        long b = insertLog(T0.plusSeconds(60), "LESSON", "LESSON_CREATED");
        long c = insertLog(T0.plusSeconds(60), "LESSON", "LESSON_CREATED");

        String body = query(token, "order", "ASC").andReturn().getResponse().getContentAsString();

        List<Integer> ids = JsonPath.read(body, "$.content[*].id");
        assertThat(ids).containsExactly((int) a, (int) b, (int) c);
    }

    @Test
    void 페이지는_1부터_시작하고_pageInfo를_반환한다() throws Exception {
        for (int i = 0; i < 5; i++) {
            insertLog(T0.plusSeconds(i), "LESSON", "LESSON_CREATED");
        }

        query(token, "page", "2", "size", "2")
                .andExpect(jsonPath("$.content", hasSize(2)))
                .andExpect(jsonPath("$.pageInfo.page").value(2))
                .andExpect(jsonPath("$.pageInfo.size").value(2))
                .andExpect(jsonPath("$.pageInfo.totalElements").value(5))
                .andExpect(jsonPath("$.pageInfo.totalPages").value(3));
    }

    // ===== 필터 =====

    @Test
    void 카테고리로_거른다() throws Exception {
        insertLog(T0, "LESSON", "LESSON_CREATED");
        insertLog(T0, "PASS", "PASS_ISSUED");

        query(token, "category", "PASS")
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].action").value("PASS_ISSUED"));
    }

    @Test
    void 행위_코드로_거른다() throws Exception {
        insertLog(T0, "LESSON", "LESSON_CREATED");
        insertLog(T0, "LESSON", "LESSON_CANCELED");

        query(token, "action", "LESSON_CANCELED")
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].action").value("LESSON_CANCELED"));
    }

    @Test
    void 행위자_ID로_거른다() throws Exception {
        insertLog(T0, "LESSON", "LESSON_CREATED", instructorId, "INSTRUCTOR", null, null, null, "요약", "[]");
        insertLog(T0, "LESSON", "LESSON_CREATED", adminId, "ADMIN", null, null, null, "요약", "[]");

        query(token, "actorId", String.valueOf(instructorId))
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].actor.id").value(instructorId));
    }

    @Test
    void 행위자_역할로_거른다() throws Exception {
        insertLog(T0, "LESSON", "LESSON_CREATED", instructorId, "INSTRUCTOR", null, null, null, "요약", "[]");
        insertLog(T0, "LESSON", "LESSON_CREATED", adminId, "ADMIN", null, null, null, "요약", "[]");

        query(token, "actorRole", "ADMIN")
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].actor.role").value("ADMIN"));
    }

    @Test
    void 영향받은_회원으로_거른다() throws Exception {
        insertLog(T0, "PASS", "PASS_ISSUED", adminId, "ADMIN", memberId, "PASS", 1L, "요약", "[]");
        insertLog(T0, "PASS", "PASS_ISSUED", adminId, "ADMIN", null, "PASS", 2L, "요약", "[]");

        query(token, "subjectMemberId", String.valueOf(memberId))
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].targetId").value(1));
    }

    @Test
    void 대상_종류와_ID로_거른다() throws Exception {
        insertLog(T0, "PASS", "PASS_ISSUED", adminId, "ADMIN", null, "PASS", 7L, "요약", "[]");
        insertLog(T0, "PASS", "PASS_UPDATED", adminId, "ADMIN", null, "PASS", 7L, "요약", "[]");
        insertLog(T0, "PASS", "PASS_ISSUED", adminId, "ADMIN", null, "PASS", 8L, "요약", "[]");
        insertLog(T0, "LESSON", "LESSON_CREATED", adminId, "ADMIN", null, "LESSON", 7L, "요약", "[]");

        query(token, "targetType", "PASS", "targetId", "7").andExpect(jsonPath("$.content", hasSize(2)));
        query(token, "targetType", "PASS").andExpect(jsonPath("$.content", hasSize(3)));
    }

    @Test
    void 기간으로_거르며_시작은_포함하고_끝은_포함하지_않는다() throws Exception {
        insertLog(T0, "LESSON", "LESSON_CREATED");
        insertLog(T0.plusSeconds(3600), "LESSON", "LESSON_UPDATED");
        insertLog(T0.plusSeconds(7200), "LESSON", "LESSON_CANCELED");

        query(token, "from", "2026-10-05T00:00:00Z", "to", "2026-10-05T02:00:00Z", "order", "ASC")
                .andExpect(jsonPath("$.content", hasSize(2)))
                .andExpect(jsonPath("$.content[0].action").value("LESSON_CREATED"))
                .andExpect(jsonPath("$.content[1].action").value("LESSON_UPDATED"));
    }

    @Test
    void 여러_필터를_함께_적용한다() throws Exception {
        insertLog(T0, "LESSON", "LESSON_CANCELED", instructorId, "INSTRUCTOR", null, "LESSON", 1L, "요약", "[]");
        insertLog(T0, "LESSON", "LESSON_CANCELED", adminId, "ADMIN", null, "LESSON", 1L, "요약", "[]");
        insertLog(T0, "LESSON", "LESSON_UPDATED", instructorId, "INSTRUCTOR", null, "LESSON", 1L, "요약", "[]");

        query(token, "category", "LESSON", "action", "LESSON_CANCELED", "actorId", String.valueOf(instructorId))
                .andExpect(jsonPath("$.content", hasSize(1)));
    }

    @Test
    void 알_수_없는_카테고리나_행위_코드는_400이_아니라_빈_결과이다() throws Exception {
        insertLog(T0, "LESSON", "LESSON_CREATED");

        query(token, "category", "NOPE").andExpect(status().isOk()).andExpect(jsonPath("$.content", hasSize(0)));
        query(token, "action", "NOPE").andExpect(status().isOk()).andExpect(jsonPath("$.content", hasSize(0)));
        query(token, "targetType", "NOPE").andExpect(status().isOk()).andExpect(jsonPath("$.content", hasSize(0)));
    }

    // ===== 400 =====

    @Test
    void from이_to보다_늦거나_같으면_400이다() throws Exception {
        query(token, "from", "2026-10-06T00:00:00Z", "to", "2026-10-05T00:00:00Z")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_INPUT"))
                .andExpect(jsonPath("$.invalidParams[0].field").value("from"));
        query(token, "from", "2026-10-05T00:00:00Z", "to", "2026-10-05T00:00:00Z")
                .andExpect(status().isBadRequest());
    }

    @Test
    void targetId만_있고_targetType이_없으면_400이다() throws Exception {
        query(token, "targetId", "7")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.invalidParams[0].field").value("targetType"));
    }

    @Test
    void 형식이_맞지_않는_필터는_400이다() throws Exception {
        query(token, "actorRole", "BOSS").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.invalidParams[*].field", hasItem("actorRole")));
        query(token, "order", "UP").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.invalidParams[*].field", hasItem("order")));
        query(token, "from", "어제").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.invalidParams[*].field", hasItem("from")));
        query(token, "to", "2026-10-05").andExpect(status().isBadRequest());
        query(token, "actorId", "abc").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.invalidParams[*].field", hasItem("actorId")));
        query(token, "subjectMemberId", "x").andExpect(status().isBadRequest());
        query(token, "targetType", "PASS", "targetId", "x").andExpect(status().isBadRequest());
        query(token, "page", "0").andExpect(status().isBadRequest());
        query(token, "size", "101").andExpect(status().isBadRequest());
    }

    // ===== 카탈로그 =====

    @Test
    void 카탈로그는_카테고리별_행위_코드를_순서대로_반환한다() throws Exception {
        String body = catalog(token).andExpect(status().isOk())
                .andExpect(jsonPath("$.categories", hasSize(17)))
                .andExpect(jsonPath("$.categories[0].code").value("AUTH"))
                .andExpect(jsonPath("$.categories[0].name").value("인증"))
                .andExpect(jsonPath("$.categories[0].actions[0].code").value("SIGN_UP"))
                .andExpect(jsonPath("$.categories[0].actions[0].name").value("회원가입"))
                .andReturn().getResponse().getContentAsString();

        List<String> categories = JsonPath.read(body, "$.categories[*].code");
        assertThat(categories).containsExactly("AUTH", "MEMBER", "PERMISSION", "LESSON", "RESERVATION",
                "ATTENDANCE", "PASS", "PAYMENT", "PASS_PRODUCT", "LESSON_TYPE", "ROOM", "BUSINESS_HOUR", "POLICY",
                "PAY_RATE", "SETTLEMENT", "INSTRUCTOR", "ABSENCE");
        List<String> lessonActions = JsonPath.read(body, "$.categories[?(@.code=='LESSON')].actions[*].code");
        assertThat(lessonActions).containsExactly("LESSON_CREATED", "LESSON_UPDATED", "LESSON_STATUS_CHANGED",
                "LESSON_CANCELED", "LESSON_PUBLISHED");
        List<String> allActions = JsonPath.read(body, "$.categories[*].actions[*].code");
        assertThat(allActions).hasSize(63).doesNotHaveDuplicates()
                .contains("RESIGNED_INSTRUCTOR_DELETED", "DIRECTORY_MEMBER_CREATED")
                .contains("RESERVATION_CANCELLATION_REVIEW", "INSTRUCTOR_PROFILE_CREATED", "INSTRUCTOR_PHOTO_CHANGED", "INSTRUCTOR_PROFILE_ORDERED", "INSTRUCTOR_PROFILE_DELETED");
        List<String> passActions = JsonPath.read(body, "$.categories[?(@.code=='PASS')].actions[*].code");
        assertThat(passActions).containsExactly("PASS_ISSUED", "PASS_UPDATED", "PASS_PAUSED",
                "PASS_PAUSE_TERMINATED", "PASS_EXPIRED", "PASS_REFUNDED");
    }

    @Test
    void 카탈로그의_행위_이름은_이력의_actionName과_같다() throws Exception {
        insertLog(Instant.now(), "LESSON", "LESSON_CANCELED");

        query(token).andExpect(jsonPath("$.content[0].actionName").value("수업 취소"));
        catalog(token).andExpect(jsonPath("$.categories[?(@.code=='LESSON')].actions[?(@.code=='LESSON_CANCELED')].name")
                .value(hasItem("수업 취소")));
    }
}
