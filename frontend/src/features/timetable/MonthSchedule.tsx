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
                <span className="studio-month-day">
                  <b>{number}</b>
                  <span className="studio-month-weekday">{weekdays[index % 7]}</span>
                </span>
                {rows.length > 0 && <span className="studio-month-count">{rows.length}개</span>}
              </button>
              <div className="studio-month-lessons">
                {rows.map((lesson) => {
                  const time =
                    dateInSeoul(lesson.startAt) < date ? "계속" : timeInSeoul(lesson.startAt);
                  const ratio = "1:" + lesson.capacity;
                  const description = [
                    time,
                    ratio,
                    lesson.title,
                    lesson.instructor.name,
                    "강사",
                  ].join(" ");
                  return (
                    <button
                      type="button"
                      key={lesson.id}
                      className="studio-month-lesson instructor-tone"
                      style={
                        { "--instructor-color": colors[lesson.instructor.id] } as CSSProperties
                      }
                      title={description}
                      aria-label={label + " " + description}
                      onClick={() => {
                        onChangeDate(date);
                        onSelect(lesson.id);
                      }}
                    >
                      <b>{time}</b>
                      <small>{ratio}</small>
                      <span>{lesson.title}</span>
                    </button>
                  );
                })}
              </div>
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
