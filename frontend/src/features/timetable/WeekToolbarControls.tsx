import { type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { shiftDate } from "./model";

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
  viewActions,
  start,
  today,
  onChangeDate,
  navigationSuffix,
}: {
  viewActions?: ReactNode;
  start: string;
  today: string;
  onChangeDate: (date: string) => void;
  navigationSuffix?: ReactNode;
}) {
  const move = (step: number) => onChangeDate(shiftDate(start, step * 7));
  return (
    <div className="timetable-compact-controls">
      <WeekDateHeading start={start} />
      <div className="timetable-main-navigation">
        <div
          className="timetable-week-nav"
          role="group"
          aria-label="주 이동"
        >
          <Button
            variant="ghost"
            aria-label="이전 주"
            title="이전 주"
            onClick={() => move(-1)}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            onClick={() => onChangeDate(today)}
          >
            이번주
          </Button>
          <Button
            variant="ghost"
            aria-label="다음 주"
            title="다음 주"
            onClick={() => move(1)}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>
      {navigationSuffix}
      {viewActions}
    </div>
  );
}
