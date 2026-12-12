package com.rha.reservation;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

public record CardioSchedule(List<Assignment> assignments) {
    static final Duration SESSION = Duration.ofMinutes(30);

    public record Assignment(CardioEquipment equipment, Instant startAt, Instant endAt,
            Long lessonId, Long reservationId) {
    }

    public record Request(String equipment) {
    }
}
