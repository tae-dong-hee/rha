import { useState, type CSSProperties } from "react";
import { getStatusLabel } from "@/components/ui/StatusBadge";
import { ChevronRight } from "lucide-react";
import type { Lesson } from "@/api/generated/api";
import { layoutDay, shiftDate, timeInSeoul } from "./model";

const weekdays = ["월", "화", "수", "목", "금", "토", "일"];

export function MemberDaySchedule({ start, today, lessons, colors, onSelect }: {
  start: string;
  today: string;
  lessons: Lesson[];
  colors: Record<string, string>;
  onSelect: (id: number) => void;
}) {
  const dates = weekdays.map((_, index) => shiftDate(start, index));
  const [date, setDate] = useState(dates.includes(today) ? today : start);
  const rows = layoutDay(lessons, date);
  return (
    <section className="studio-agenda" aria-label="요일별 수업 시간표">
      <div className="studio-days" role="group" aria-label="요일 선택">
        {dates.map((day, i) => (
          <button key={day} type="button" aria-pressed={day === date}
            aria-current={day === today ? "date" : undefined}
            aria-label={day + " " + weekdays[i] + "요일"} onClick={() => setDate(day)}>
            <span>{weekdays[i]}</span><b>{Number(day.slice(8))}</b>
          </button>
        ))}
      </div>
      <div className="studio-day-heading">
        <h2>{Number(date.slice(5, 7))}월 {Number(date.slice(8))}일 {weekdays[dates.indexOf(date)]}요일</h2>
        <span>수업 {rows.length}개</span>
      </div>
      {rows.map(({ lesson }) => (
        <button className="studio-lesson" key={lesson.id} type="button" onClick={() => onSelect(lesson.id)}>
          <span className="studio-time"><b>{timeInSeoul(lesson.startAt)}</b><small>{timeInSeoul(lesson.endAt)}</small></span>
          <span className="studio-lesson-copy" style={{ "--teacher-ink": colors[lesson.instructor.id] } as CSSProperties}>
            <strong>{lesson.title}</strong>
            <span>{lesson.instructor.name} 강사 <i aria-hidden="true">/</i> {lesson.room.name}</span>
            <small>예약 {lesson.reservedCount}/{lesson.capacity}명{lesson.status !== "PUBLISHED" && " / " + getStatusLabel({ domain: "lesson", status: lesson.status })}</small>
          </span>
          <ChevronRight size={16} aria-hidden />
        </button>
      ))}
      {!rows.length && <p className="studio-empty">이날 예정된 수업이 없습니다.</p>}
    </section>
  );
}
