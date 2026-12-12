import { getStatusLabel } from "@/components/ui/StatusBadge";
import { StudioLessonRow } from "./StudioLessonRow";
import type { Lesson } from "@/api/generated/api";
import { layoutDay, shiftDate } from "./model";

const weekdays = ["월", "화", "수", "목", "금", "토", "일"];

type DayLessonsProps = {
  lessons: Lesson[];
  colors: Record<string, string>;
  onSelect: (id: number) => void;
};

export function MemberDaySchedule({ start, today, date, lessons, colors, onSelect, onChangeDay }: DayLessonsProps & {
  start: string;
  today: string;
  date: string;
  onChangeDay: (day: string) => void;
}) {
  const dates = weekdays.map((_, index) => shiftDate(start, index));
  const rows = layoutDay(lessons, date);
  return (
    <section className="studio-agenda" aria-label="요일별 수업 시간표">
      <div className="studio-days" role="group" aria-label="요일 선택">
        {dates.map((day, i) => (
          <button key={day} type="button" aria-pressed={day === date}
            aria-current={day === today ? "date" : undefined}
            aria-label={day + " " + weekdays[i] + "요일"} onClick={() => onChangeDay(day)}>
            <span>{weekdays[i]}</span><b>{Number(day.slice(8))}</b>
          </button>
        ))}
      </div>
      <div className="sr-only" aria-live="polite">
        <h2>{Number(date.slice(5, 7))}월 {Number(date.slice(8))}일 {weekdays[dates.indexOf(date)]}요일</h2>
        <span>수업 {rows.length}개</span>
      </div>
      <DayLessons lessons={rows.map(row => row.lesson)} colors={colors} onSelect={onSelect} />
    </section>
  );
}

export function DayLessons({ lessons, colors, onSelect }: DayLessonsProps) {
  return (
    <>
      {lessons.map((lesson) => (
        <StudioLessonRow key={lesson.id} title={lesson.title} startAt={lesson.startAt} endAt={lesson.endAt}
          instructor={lesson.instructor.name} room={lesson.room.name} color={colors[lesson.instructor.id]}
          onClick={() => onSelect(lesson.id)}>
          <span>{lesson.lessonType.name}</span>
          <span>예약 {lesson.reservedCount}/{lesson.capacity}명</span>
          {lesson.status !== "PUBLISHED" && <span>{getStatusLabel({ domain: "lesson", status: lesson.status })}</span>}
        </StudioLessonRow>
      ))}
      {!lessons.length && <p className="studio-empty">이날 예정된 수업이 없습니다.</p>}
    </>
  );
}
