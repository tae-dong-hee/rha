import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { MonthPicker } from "@/components/ui/month-picker";
import { shiftDate, shiftMonth } from "./model";

export function WeekDateHeading({ start }: { start: string }) {
  const end = shiftDate(start, 6);
  const [year, month, day] = start.split("-").map(Number);
  const [endYear, endMonth, endDay] = end.split("-").map(Number);
  const yearSuffix = year !== endYear ? endYear + "년 " : "";
  const monthSuffix = month !== endMonth ? endMonth + "월 " : "";
  return (
    <h1
      className="studio-week-title"
      aria-live="polite"
    >
      <span className="sr-only">수업 시간표 </span>
      {year}년 {month}월 {day}일 – {yearSuffix}
      {monthSuffix}
      {endDay}일
    </h1>
  );
}

export function WeekToolbarControls({
  compact = false,
  inlineActions = false,
  calendarHeading = false,
  monthly = false,
  viewActions,
  monthId,
  date,
  start,
  today,
  onChangeDate,
  filters,
  navigationPrefix,
  navigationSuffix,
}: {
  compact?: boolean;
  inlineActions?: boolean;
  calendarHeading?: boolean;
  monthly?: boolean;
  viewActions?: ReactNode;
  monthId: string;
  date: string;
  start: string;
  today: string;
  onChangeDate: (date: string) => void;
  filters?: ReactNode;
  navigationPrefix?: ReactNode;
  navigationSuffix?: ReactNode;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const dayLabel = (value: string) => value.slice(5).replace("-", ".");
  const unit = monthly ? "달" : "주";
  const move = (step: number) =>
    onChangeDate(monthly ? shiftMonth(start, step) : shiftDate(start, step * 7));
  const navigation = (
    <div className="timetable-main-navigation">
      {navigationPrefix}
      <div
        className="timetable-week-nav"
        role="group"
        aria-label={monthly ? "월 이동" : "주 이동"}
      >
        <Button
          variant="ghost"
          aria-label={"이전 " + unit}
          title={"이전 " + unit}
          onClick={() => move(-1)}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          onClick={() => onChangeDate(today)}
        >
          {monthly ? "이번 달" : "이번주"}
        </Button>
        <Button
          variant="ghost"
          aria-label={"다음 " + unit}
          title={"다음 " + unit}
          onClick={() => move(1)}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      {!compact && !filters && navigationSuffix}
    </div>
  );
  const monthControls = (
    <div className="menu-actions">
      <Field className="timetable-month">
        <FieldLabel
          htmlFor={monthId}
          className="sr-only"
        >
          조회 월
        </FieldLabel>
        <MonthPicker
          id={monthId}
          label="조회 월"
          value={date.slice(0, 7)}
          min="1900-01"
          max="9998-12"
          onChange={(month) => onChangeDate(`${month}-01`)}
        />
      </Field>
      {!monthly && (
        <p
          className="timetable-period"
          aria-live="polite"
        >
          {dayLabel(start)} – {dayLabel(shiftDate(start, 6))}
        </p>
      )}
    </div>
  );

  if (compact) {
    return (
      <div className="timetable-compact-controls">
        {monthly ? (
          <h1
            className="studio-week-title"
            aria-live="polite"
          >
            {start.slice(0, 4)}년 {Number(start.slice(5, 7))}월
            <span className="sr-only"> 수업 시간표</span>
          </h1>
        ) : calendarHeading ? (
          <WeekDateHeading start={start} />
        ) : (
          <span className="timetable-period">
            {dayLabel(start)} – {dayLabel(shiftDate(start, 6))}
          </span>
        )}
        {navigation}
        <Button
          variant="outline"
          onClick={() => setFiltersOpen(true)}
        >
          조회 설정
        </Button>
        {inlineActions && navigationSuffix}
        {viewActions}
        {filtersOpen && (
          <Dialog
            dialog={{ title: "시간표 조회 설정", body: "조회 월과 필터 선택" }}
            onClose={() => setFiltersOpen(false)}
          >
            <div className="menu-stack">
              {monthControls}
              {filters}
              {!inlineActions && navigationSuffix}
            </div>
          </Dialog>
        )}
      </div>
    );
  }
  return (
    <div className="timetable-main-controls">
      {filters ? (
        <div className="timetable-controls-row">
          {monthControls}
          {filters}
          <div className="timetable-controls-end">{navigation}</div>
          <div className="timetable-toolbar-action">{navigationSuffix}</div>
        </div>
      ) : (
        <>
          {monthControls}
          {navigation}
        </>
      )}
    </div>
  );
}
