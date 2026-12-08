import { useState } from "react";
import { getStatusLabel } from "@/components/ui/StatusBadge";
import { StudioLessonRow } from "./StudioLessonRow";
import type { Lesson } from "@/api/generated/api";
import { layoutDay, shiftDate } from "./model";

const weekdays = ["월", "화", "수", "목", "금", "토", "일"];

export function MemberDaySchedule({ start, today, lessons, colors, onSelect, onChangeDay, showDayCount = true }: {
  showDayCount?: boolean;
  start: string;
  today: string;
  lessons: Lesson[];
  colors: Record<string, string>;
  onSelect: (id: number) => void;
  onChangeDay: () => void;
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
            aria-label={day + " " + weekdays[i] + "요일"} onClick={() => { setDate(day); onChangeDay(); }}>
            <span>{weekdays[i]}{showDayCount && day === date && <small className="studio-day-count"> {rows.length}개</small>}</span><b>{Number(day.slice(8))}</b>
          </button>
        ))}
      </div>
      <div className="sr-only" aria-live="polite">
        <h2>{Number(date.slice(5, 7))}월 {Number(date.slice(8))}일 {weekdays[dates.indexOf(date)]}요일</h2>
        <span>수업 {rows.length}개</span>
      </div>
      {rows.map(({ lesson }) => (
        <StudioLessonRow key={lesson.id} title={lesson.title} startAt={lesson.startAt} endAt={lesson.endAt}
          instructor={lesson.instructor.name} room={lesson.room.name} color={colors[lesson.instructor.id]}
          onClick={() => onSelect(lesson.id)}>
          예약 {lesson.reservedCount}/{lesson.capacity}명{lesson.status !== "PUBLISHED" && " / " + getStatusLabel({ domain: "lesson", status: lesson.status })}
        </StudioLessonRow>
      ))}
      {!rows.length && <p className="studio-empty">이날 예정된 수업이 없습니다.</p>}
    </section>
  );
}
