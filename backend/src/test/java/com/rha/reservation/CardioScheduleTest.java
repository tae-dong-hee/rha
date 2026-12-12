package com.rha.reservation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.rha.ConcurrencyTestSupport;
import com.rha.common.error.ApiException;
import com.rha.common.error.ErrorCode;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.Callable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class CardioScheduleTest extends ConcurrencyTestSupport {
    @Autowired ReservationService service;

    private long type;
    private long product;

    @org.junit.jupiter.api.BeforeEach
    void prepare() {
        type = insertLessonType();
        product = insertProduct(10);
    }

    private long booking(String key, long teacher, Instant start) {
        long member = insertActiveMember(key + "@example.com");
        long pass = insertPass(product, member, teacher, 10, 7);
        long lesson = insertLesson(type, teacher, insertRoom(key), start, "PUBLISHED");
        return insertReservation(lesson, member, pass, "RESERVED");
    }

    @Test
    void overlappingLessonsCompeteForOneMachine() throws Exception {
        var start = at(3, 10);
        long admin = insertAdmin();
        long first = booking("one", insertInstructor("a@example.com"), start);
        long second = booking("two", insertInstructor("b@example.com"), start.plusSeconds(900));
        var request = new CardioSchedule.Request("CLIMB");
        List<Callable<?>> writes = List.of(
                () -> { service.updateCardioAssignment(admin, first, request); return first; },
                () -> { service.updateCardioAssignment(admin, second, request); return second; });
        var results = runConcurrently(writes);
        assertThat(successCount(results)).isEqualTo(1);
        assertThat(failureCodes(results)).containsExactly(ErrorCode.CARDIO_EQUIPMENT_BUSY);
        assertThat(service.getCardioSchedule(admin, start, start.plusSeconds(3600)).assignments()).hasSize(1);
    }

    @Test
    void adjacentSessionsAndVisibility() {
        var start = at(3, 10);
        long a = insertInstructor("a@example.com");
        long b = insertInstructor("b@example.com");
        long first = booking("one", a, start);
        long second = booking("two", b, start.plusSeconds(1800));
        var bike = new CardioSchedule.Request("BIKE");
        service.updateCardioAssignment(a, first, bike);
        service.updateCardioAssignment(b, second, bike);
        var slots = service.getCardioSchedule(a, start, start.plusSeconds(3600)).assignments();
        assertThat(slots).hasSize(2);
        assertThat(slots.get(0).reservationId()).isEqualTo(first);
        assertThat(slots.get(1).reservationId()).isNull();
        assertThat(slots.get(1).lessonId()).isNull();
        assertThatThrownBy(() -> service.updateCardioAssignment(a, second, bike))
                .isInstanceOf(ApiException.class);
        service.updateCardioAssignment(a, first, new CardioSchedule.Request("NONE"));
        assertThat(service.getCardioSchedule(a, start, start.plusSeconds(1800)).assignments()).isEmpty();
    }
}
