package com.rha.payrate;

import com.rha.instructor.InstructorSummary;
import java.util.List;

public record PayRatesResponse(InstructorSummary instructor, List<PayRateResponse> payRates) {


    public record LessonTypeSummary(Long id, String code, String name) {
    }

    public record PayRateResponse(LessonTypeSummary lessonType, long unitPrice) {
    }
}
