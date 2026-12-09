package com.rha.instructor;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

public record InstructorColorRequest(@NotNull @Pattern(regexp = "#[0-9A-Fa-f]{6}") String color) {
}
