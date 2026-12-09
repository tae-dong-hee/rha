package com.rha.reservation;

import jakarta.validation.constraints.NotNull;

public record CancellationDecisionRequest(@NotNull Decision decision) {
    public enum Decision { KEEP, CONFIRM, RESTORE }
}
