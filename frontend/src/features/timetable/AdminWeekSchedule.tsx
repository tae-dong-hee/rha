import { useState, type CSSProperties } from "react";
import { ChevronRight, MapPin, UsersRound } from "lucide-react";
import type { Lesson } from "@/api/generated/api";
import { Button } from "@/components/ui/button";
import { getStatusLabel } from "@/components/ui/StatusBadge";
import { useAllReservations } from "@/features/admin/queries";
import { layoutDay, shiftDate, weekRange, timeInSeoul } from "./model";
import "./admin-week-schedule.css";

const weekdays = ["월", "화", "수", "목", "금", "토", "일"];
type Props = {
  start: string;
  today: string;
  lessons: Lesson[];
  colors: Record<string, string>;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onDetail: (id: number) => void;
};
export function AdminWeekSchedule({
  start,
  today,
  lessons,
  colors,
  selectedId,
  onSelect,
  onDetail,
}: Props) {
  const [focusDate, setFocusDate] = useState<string | null>(null);
  const dates = weekdays.map((weekday, i) => {
    const date = shiftDate(start, i);
    return { date, weekday, events: layoutDay(lessons, date) };
  });
  const range = weekRange(start);
  const reservations = useAllReservations(
    { lessonFrom: weekRange(shiftDate(start, -1)).from, lessonTo: range.to },
    true,
    30_000,
  );
  const names = new Map<number, string[]>();
  for (const reservation of reservations.data?.content ?? []) {
    if (reservation.status === "CANCELED") continue;
    const group = names.get(reservation.lesson.id) ?? [];
    group.push(reservation.member.name);
    names.set(reservation.lesson.id, group);
  }
  const visible = dates.filter((day) =>
    focusDate ? day.date === focusDate : day.events.length > 0,
  );
  return (
    <section
      className="admin-week"
      aria-label="관리자 주간 시간표"
    >
      <div className="admin-week-title">
        <h2>주간 시간표</h2>
        <button
          type="button"
          aria-pressed={focusDate === null}
          onClick={() => setFocusDate(null)}
        >
          주 전체
        </button>
      </div>
      <div
        className="admin-week-days"
        aria-label="요일 선택"
      >
        {dates.map(({ date, weekday, events }) => (
          <button
            key={date}
            type="button"
            aria-pressed={date === focusDate}
            aria-label={date + " " + weekday + "요일 수업 " + events.length + "개"}
            data-today={date === today}
            onClick={() => setFocusDate(date === focusDate ? null : date)}
          >
            <span>
              {weekday} <b>{Number(date.slice(8))}</b>
            </span>
            <small>
              {date === today ? "오늘 / " : ""}
              {events.length}개
            </small>
          </button>
        ))}
      </div>
      {reservations.isError && (
        <div
          role="alert"
          className="admin-week-error"
        >
          예약 회원을 불러오지 못했습니다.{" "}
          <Button
            size="sm"
            variant="outline"
            onClick={() => void reservations.refetch()}
          >
            다시 시도
          </Button>
        </div>
      )}
      {visible.map(({ date, weekday, events }) => (
        <section
          key={date}
          className="admin-day"
          aria-label={date + " 수업"}
        >
          <header>
            <h3>
              {Number(date.slice(5, 7))}월 {Number(date.slice(8))}일 <span>{weekday}요일</span>
            </h3>
            <span>{events.length}개 수업</span>
          </header>
          {events.length === 0 ? (
            <p className="admin-week-empty">예정된 수업이 없습니다.</p>
          ) : (
            <>
              <div
                className="admin-week-columns"
                aria-hidden="true"
              >
                <span>시간</span>
                <span>수업 / 룸</span>
                <span>담당 강사</span>
                <span>예약 회원</span>
                <span />
              </div>
              {events.map(({ lesson, columns, start: beg, end }) => {
                const roster = names.get(lesson.id) ?? [];
                const booked = reservations.data ? roster.length : lesson.reservedCount;
                const selected = selectedId === lesson.id;
                const begins = beg === 0 ? "00:00" : timeInSeoul(lesson.startAt),
                  ends = end === 1440 ? "24:00" : timeInSeoul(lesson.endAt);
                return (
                  <div
                    key={lesson.id}
                    className="admin-schedule-entry"
                    data-selected={selected}
                  >
                    <button
                      type="button"
                      className="admin-schedule-row"
                      aria-pressed={selected}
                      onClick={() => onSelect(lesson.id)}
                      style={
                        {
                          "--lesson-color": colors[lesson.instructor.id],
                        } as CSSProperties
                      }
                    >
                      <span className="admin-class-time">
                        <b>{begins}</b>
                        <span>{ends}</span>
                        {columns > 1 && <small>동시 진행</small>}
                      </span>
                      <span className="admin-class-info">
                        <strong>{lesson.title}</strong>
                        <span>
                          <MapPin
                            size={13}
                            aria-hidden
                          />
                          {lesson.room.name}
                          {lesson.status !== "PUBLISHED" &&
                            " / " + getStatusLabel({ domain: "lesson", status: lesson.status })}
                        </span>
                      </span>
                      <span className="admin-class-teacher">
                        <i aria-hidden />
                        {lesson.instructor.name}
                      </span>
                      <span className="admin-class-roster">
                        <span>
                          <UsersRound
                            size={14}
                            aria-hidden
                          />{" "}
                          예약 {booked}/{lesson.capacity}명
                        </span>
                        <strong>
                          {reservations.isError
                            ? "명단 조회 실패"
                            : reservations.isPending
                              ? "명단 조회 중"
                              : roster.length
                                ? roster.join(", ")
                                : "예약 회원 없음"}
                        </strong>
                      </span>
                      <ChevronRight
                        className="admin-class-arrow"
                        size={16}
                        aria-hidden
                      />
                    </button>
                    {selected && (
                      <div className="admin-class-actions">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onDetail(lesson.id)}
                        >
                          수업 상세 보기
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </section>
      ))}
    </section>
  );
}
