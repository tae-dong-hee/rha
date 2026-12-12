import { useState, type CSSProperties } from "react";
import type { Lesson } from "@/api/generated/api";
import type { DashboardUser } from "@/features/dashboard/model";
import { useAllLessonReservations, useAllReservations } from "@/features/admin/queries";
import { UsersRound } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { DayLessons } from "./MemberDaySchedule";
import { dateInSeoul, layoutDay, shiftDate, scheduleRange, timeInSeoul } from "./model";
import "./week-cards.css";

const testPrefix = "[Test] ";
const weekdays = ["월", "화", "수", "목", "금", "토", "일"];

type Props = {
  user: DashboardUser;
  start: string;
  today: string;
  lessons: Lesson[];
  colors: Record<string, string>;
  onChangeDate: (date: string) => void;
  onSelect: (id: number) => void;
};

type RosterState = { isError: boolean; isPending: boolean };

function MemberNames({ names, query }: { names?: string[]; query?: RosterState }) {
  const text = query?.isError
    ? "명단 조회 실패"
    : query?.isPending
      ? "명단 조회 중"
      : names?.join(", ") || "예약 없음";
  return (
    <span className="week-cards-roster">
      <UsersRound
        size={14}
        aria-hidden="true"
      />
      <span>
        <span className="sr-only">예약 회원 </span>
        {text}
      </span>
    </span>
  );
}

// The lesson endpoint restricts instructors to their own classes.
function InstructorRoster({ lessonId }: { lessonId: number }) {
  const query = useAllLessonReservations(lessonId);
  const names = query.data?.content
    .filter((item) => item.status !== "CANCELED")
    .map((item) => item.member.name);
  return (
    <MemberNames
      query={query}
      names={names}
    />
  );
}

export function WeekCards({ user, start, today, lessons, colors, onChangeDate, onSelect }: Props) {
  const range = scheduleRange(start);
  const reservations = useAllReservations(
    { lessonFrom: range.queryFrom, lessonTo: range.to },
    user.role === "ADMIN" && lessons.length > 0,
    30_000,
  );
  const rosters = new Map<number, string[]>();
  if (user.role === "ADMIN" && reservations.data && !reservations.isError) {
    for (const reservation of reservations.data.content) {
      if (reservation.status === "CANCELED") continue;
      const id = reservation.lesson.id;
      const names = rosters.get(id) ?? [];
      names.push(reservation.member.name);
      rosters.set(id, names);
    }
  }
  const [openDay, setOpenDay] = useState<string | null>(null);
  const dates = weekdays.map((_, day) => shiftDate(start, day));
  const testSchedule =
    lessons.length > 0 &&
    lessons.every(
      (item) => item.title.startsWith(testPrefix) && item.title.length > testPrefix.length,
    );
  const dayLessons = (date: string) => layoutDay(lessons, date).map((row) => row.lesson);
  const active = openDay ? dayLessons(openDay) : [];
  const showDay = (date: string) => {
    onChangeDate(date);
    setOpenDay(date);
  };
  return (
    <section
      className="week-cards"
      aria-label="주간 수업 카드"
    >
      <div className="week-cards-summary">
        <strong>
          {testSchedule ? "테스트 수업" : "전체 수업"} {lessons.length}개
        </strong>
        {[1, 2, 4].map((size) => {
          const count = lessons.filter((item) => item.capacity === size).length;
          if (!count) return null;
          return (
            <span key={size}>
              <small data-ratio={size}>1:{size}</small>
              {count}개
            </span>
          );
        })}
      </div>
      <div className="week-cards-calendar">
        <div
          className="week-cards-head"
          aria-hidden="true"
        >
          {weekdays.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="week-cards-grid">
          {dates.map((date, index) => {
            const number = Number(date.slice(8));
            const rows = dayLessons(date);
            const label = date + " " + weekdays[index] + "요일";
            return (
              <div
                key={date}
                className="week-cards-cell"
                data-today={date === today}
              >
                <button
                  type="button"
                  className="week-cards-date"
                  aria-current={date === today ? "date" : undefined}
                  aria-label={label + " 수업 " + rows.length + "개"}
                  disabled={!rows.length}
                  onClick={() => showDay(date)}
                >
                  <b>{number}</b>
                  {rows.length > 0 && <span className="week-cards-count">{rows.length}개</span>}
                </button>
                <div className="week-cards-lessons">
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
                        className="week-cards-lesson instructor-tone"
                        style={
                          { "--instructor-color": colors[lesson.instructor.id] } as CSSProperties
                        }
                        title={description}
                        onClick={() => {
                          onChangeDate(date);
                          onSelect(lesson.id);
                        }}
                      >
                        <span className="sr-only">{label}</span>
                        <span className="week-cards-slot">
                          <b>{time}</b>
                          <small data-ratio={lesson.capacity}>{ratio}</small>
                          <span className="week-cards-teacher">{lesson.instructor.name} 강사</span>
                        </span>
                        <span className="week-cards-title">
                          {testSchedule ? lesson.title.slice(testPrefix.length) : lesson.title}
                        </span>
                        {user.role === "ADMIN" && (
                          <MemberNames
                            query={reservations}
                            names={rosters.get(lesson.id)}
                          />
                        )}
                        {user.role === "INSTRUCTOR" &&
                          lesson.instructor.id === user.id &&
                          (lesson.reservedCount > 0 ? (
                            <InstructorRoster lessonId={lesson.id} />
                          ) : (
                            <MemberNames />
                          ))}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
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
