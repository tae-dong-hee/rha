import { useState, type CSSProperties } from "react";
import type { Lesson } from "@/api/generated/api";
import { Dialog } from "@/components/ui/Dialog";
import { DayLessons } from "./MemberDaySchedule";
import { dateInSeoul, layoutDay, monthDates, timeInSeoul } from "./model";
import "./month-schedule.css";

const weekdays = ["월", "화", "수", "목", "금", "토", "일"];

type Props = {
  start: string;
  today: string;
  lessons: Lesson[];
  colors: Record<string, string>;
  onChangeDate: (date: string) => void;
  onSelect: (id: number) => void;
};

export function MonthSchedule({ start, today, lessons, colors, onChangeDate, onSelect }: Props) {
  const [openDay, setOpenDay] = useState<string | null>(null);
  const dates = monthDates(start);
  const dayLessons = (date: string) => layoutDay(lessons, date).map((row) => row.lesson);
  const active = openDay ? dayLessons(openDay) : [];
  const showDay = (date: string) => {
    onChangeDate(date);
    setOpenDay(date);
  };
  return (
    <section
      className="studio-month"
      aria-label="월간 수업 시간표"
    >
      <div
        className="studio-month-head"
        aria-hidden="true"
      >
        {weekdays.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="studio-month-grid">
        {dates.map((date, index) => {
          const number = Number(date.slice(8));
          if (date.slice(0, 7) !== start.slice(0, 7))
            return (
              <div
                className="studio-month-outside"
                key={date}
                aria-hidden="true"
              >
                {number}
              </div>
            );
          const rows = dayLessons(date);
          const label = date + " " + weekdays[index % 7] + "요일";
          return (
            <div
              key={date}
              className="studio-month-cell"
              data-today={date === today}
            >
              <button
                type="button"
                className="studio-month-date"
                aria-current={date === today ? "date" : undefined}
                aria-label={label + " 수업 " + rows.length + "개"}
                disabled={!rows.length}
                onClick={() => showDay(date)}
              >
                <b>{number}</b>
                {rows.length > 0 && (
                  <span>
                    {rows.length > 2 && <span className="studio-month-total">전체 </span>}
                    {rows.length}개
                    <span className="studio-month-colors" aria-hidden="true">
                      {[...new Set(rows.map((row) => row.instructor.id))].map((id) => (
                        <i key={id} className="instructor-tone" style={{ "--instructor-color": colors[id], backgroundColor: "var(--instructor-ink)" } as CSSProperties} />
                      ))}
                    </span>
                  </span>
                )}
              </button>
              {rows.slice(0, 2).map((lesson) => {
                const time =
                  dateInSeoul(lesson.startAt) < date ? "계속" : timeInSeoul(lesson.startAt);
                const description =
                  time + " " + lesson.title + " " + lesson.instructor.name + " 강사";
                return (
                  <button
                    type="button"
                    key={lesson.id}
                    className="studio-month-lesson instructor-tone"
                    style={{ "--instructor-color": colors[lesson.instructor.id] } as CSSProperties}
                    title={description}
                    aria-label={label + " " + description}
                    onClick={() => {
                      onChangeDate(date);
                      onSelect(lesson.id);
                    }}
                  >
                    <b>{time}</b>
                    <span>{lesson.title}</span>
                  </button>
                );
              })}
              {rows.length > 2 && (
                <button
                  className="studio-month-more"
                  type="button"
                  aria-label={label + " 전체 수업 보기"}
                  onClick={() => showDay(date)}
                >
                  +{rows.length - 2}개 더 보기
                </button>
              )}
            </div>
          );
        })}
      </div>
      {openDay && (
        <Dialog
          dialog={{
            title:
              Number(openDay.slice(5, 7)) +
              "월 " +
              Number(openDay.slice(8)) +
              "일 수업 " +
              active.length +
              "개",
            body: "수업을 선택하면 상세 정보를 확인할 수 있습니다.",
          }}
          onClose={() => setOpenDay(null)}
        >
          <DayLessons
            lessons={active}
            colors={colors}
            onSelect={(id) => {
              setOpenDay(null);
              onSelect(id);
            }}
          />
        </Dialog>
      )}
    </section>
  );
}
