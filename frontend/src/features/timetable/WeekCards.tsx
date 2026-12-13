import { useState, type CSSProperties } from "react";
import type { Lesson, Reservation } from "@/api/generated/api";
import type { DashboardUser } from "@/features/dashboard/model";
import { useAllLessonReservations, useAllReservations } from "@/features/admin/queries";
import { Activity, UserRound, UsersRound } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { DayLessons } from "./MemberDaySchedule";
import { dateInSeoul, layoutDay, shiftDate, scheduleRange, timeInSeoul } from "./model";
import { GroupContacts } from "./GroupContacts";
import {
  assignmentsFor,
  BookingDetails,
  cardioAvailability,
  CardioMeter,
  type ZoneState,
} from "./CardioZone";
import { useWeekFit } from "./useWeekFit";
import "./week-cards.css";

const testPrefix = "[Test] ";
const weekdays = ["월", "화", "수", "목", "금", "토", "일"];

type Props = {
  user: DashboardUser;
  zone: ZoneState;
  canReadMembers: boolean;
  fit: boolean;
  onFit: (value: boolean) => void;
  start: string;
  today: string;
  lessons: Lesson[];
  colors: Record<string, string>;
  onChangeDate: (date: string) => void;
  onSelect: (id: number) => void;
};

type RosterState = { isError: boolean; isPending: boolean };

function MemberNames({
  bookings = [],
  query,
  canRead,
}: {
  bookings?: Reservation[];
  query?: RosterState;
  canRead: boolean;
}) {
  const MemberIcon = bookings.length === 1 ? UserRound : UsersRound;
  return (
    <span className="week-cards-roster">
      <MemberIcon
        size={16}
        aria-hidden
      />
      <span className="sr-only">예약 회원 </span>
      {query?.isError ? (
        "명단 조회 실패"
      ) : query?.isPending ? (
        "명단 조회 중"
      ) : bookings.length ? (
        <GroupContacts
          members={bookings.map((b) => b.member)}
          canRead={canRead}
        />
      ) : (
        "예약 없음"
      )}
    </span>
  );
}

function InstructorRoster({ lessonId, canRead }: { lessonId: number; canRead: boolean }) {
  const query = useAllLessonReservations(lessonId);
  return (
    <MemberNames
      query={query}
      canRead={canRead}
      bookings={query.data?.content.filter((item) => item.status !== "CANCELED")}
    />
  );
}

export function WeekCards({
  user,
  zone,
  canReadMembers,
  fit,
  onFit,
  start,
  today,
  lessons,
  colors,
  onChangeDate,
  onSelect,
}: Props) {
  const calendar = useWeekFit(fit);
  const [zoneTime, setZoneTime] = useState<string | null>(null);
  const canManage = (lesson: Lesson) =>
    user.role === "ADMIN" || (user.role === "INSTRUCTOR" && lesson.instructor.id === user.id);
  const range = scheduleRange(start);
  const reservations = useAllReservations(
    { lessonFrom: range.queryFrom, lessonTo: range.to },
    user.role === "ADMIN" && lessons.length > 0,
    30_000,
  );
  const rosters = new Map<number, Reservation[]>();
  if (user.role === "ADMIN" && reservations.data && !reservations.isError) {
    for (const reservation of reservations.data.content) {
      if (reservation.status === "CANCELED") continue;
      const id = reservation.lesson.id;
      const names = rosters.get(id) ?? [];
      names.push(reservation);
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
  const days = dates.map((date) => {
    const events = layoutDay(lessons, date);
    const slots = new Map<number, Lesson[]>();
    for (const { start, lesson } of events) {
      const minute = Math.floor(start);
      const group = slots.get(minute) ?? [];
      group.push(lesson);
      slots.set(minute, group);
    }
    return { date, events, slots };
  });
  // Keep the same time rows across all seven days, including empty half hours.
  const starts = new Set(days.flatMap(({ slots }) => [...slots.keys()]));
  const first = starts.size ? Math.floor(Math.min(...starts) / 30) * 30 : 8 * 60;
  const last = starts.size ? Math.max(...starts) : 20 * 60 + 30;
  const ticks = new Set(starts);
  for (let minute = first; minute <= last; minute += 30) ticks.add(minute);
  const times = [...ticks].sort((a, b) => a - b);
  const active = days.find(({ date }) => date === openDay)?.events.map((row) => row.lesson) ?? [];
  const showDay = (date: string) => {
    onChangeDate(date);
    setOpenDay(date);
  };
  return (
    <section
      className="week-cards"
      aria-label="주간 수업 카드"
      data-fit={fit}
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
        {user.role !== "MEMBER" && (
          <span className="week-zone-legend">
            {zone.isError ? "유산소존 조회 실패" : "유산소존 3대"}
            <small>파란색은 사용 중</small>
          </span>
        )}
        <div
          className="week-size"
          role="group"
          aria-label="주간표 크기"
        >
          <button
            type="button"
            aria-pressed={!fit}
            onClick={() => onFit(false)}
          >
            큰 카드 보기
          </button>
          <button
            type="button"
            aria-pressed={fit}
            onClick={() => onFit(true)}
          >
            한눈에 보기
          </button>
        </div>
      </div>
      <div className="week-day-switch">
        {days.map(({ date }, index) => (
          <button
            type="button"
            key={date}
            onClick={() => {
              const root = calendar.current;
              const cell = root?.querySelectorAll<HTMLElement>(".week-cards-cell")[index];
              const first = root?.querySelector<HTMLElement>(".week-cards-cell");
              if (root && cell && first) root.scrollLeft = cell.offsetLeft - first.offsetLeft;
            }}
          >
            {weekdays[index]} {Number(date.slice(8))}
          </button>
        ))}
      </div>
      <div
        className="week-cards-calendar"
        ref={calendar}
      >
        <div
          className="week-cards-head"
          aria-hidden="true"
        >
          <b>시간</b>
          {weekdays.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div
          className="week-cards-body"
          style={{
            gridTemplateRows:
              "auto " +
              times
                .map((minute) =>
                  fit
                    ? days.some((day) => day.slots.has(minute))
                      ? "auto"
                      : "max-content"
                    : "minmax(var(--week-row-height), auto)",
                )
                .join(" "),
          }}
        >
          <div
            className="week-cards-axis"
            aria-hidden="true"
          >
            <span className="week-cards-axis-date">날짜</span>
            {times.map((minute) => (
              <span
                key={minute}
                data-hour={minute % 60 === 0}
                data-empty={!days.some((day) => day.slots.has(minute))}
              >
                {String(Math.floor(minute / 60)).padStart(2, "0")}:
                {String(minute % 60).padStart(2, "0")}
              </span>
            ))}
          </div>
          <div className="week-cards-grid">
            {days.map(({ date, events, slots }, index) => {
              const number = Number(date.slice(8));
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
                    aria-label={label + " 수업 " + events.length + "개"}
                    disabled={!events.length}
                    onClick={() => showDay(date)}
                  >
                    <b>{number}</b>
                    {events.length > 0 && (
                      <span className="week-cards-count">{events.length}개</span>
                    )}
                  </button>
                  {times.map((minute) => {
                    const group = slots.get(minute) ?? [];
                    const startAt = group[0]?.startAt;
                    const used =
                      startAt && zone.assignments && !zone.isError
                        ? assignmentsFor(zone.assignments, startAt)
                        : [];
                    return (
                      <div
                        key={minute}
                        className="week-cards-lessons"
                        data-hour={minute % 60 === 0}
                      >
                        {startAt && used.length > 0 && (
                          <button
                            type="button"
                            className="week-zone-open"
                            onClick={() => setZoneTime(startAt)}
                            aria-label={
                              label +
                              " " +
                              timeInSeoul(startAt) +
                              " 유산소존 사용 현황, " +
                              cardioAvailability(used)
                            }
                          >
                            <CardioMeter
                              assignments={used}
                              summary
                            />
                          </button>
                        )}
                        {group.map((lesson) => {
                          const count = used.filter((a) => a.lessonId === lesson.id).length;
                          const time =
                            dateInSeoul(lesson.startAt) < date
                              ? "계속"
                              : timeInSeoul(lesson.startAt);
                          const ratio = "1:" + lesson.capacity;
                          const description = [
                            time,
                            ratio,
                            lesson.title,
                            lesson.instructor.name,
                            "강사",
                          ].join(" ");
                          return (
                            <div
                              key={lesson.id}
                              className="week-cards-lesson instructor-tone"
                              style={
                                {
                                  "--instructor-color": colors[lesson.instructor.id],
                                } as CSSProperties
                              }
                            >
                              <button
                                className="week-open-lesson"
                                type="button"
                                aria-label={label + " " + description}
                                onClick={() => {
                                  onChangeDate(date);
                                  onSelect(lesson.id);
                                }}
                              >
                                <span className="sr-only">{description}</span>
                              </button>
                              <span className="week-cards-slot">
                                <b>{time}</b>
                                <small data-ratio={lesson.capacity}>{ratio}</small>
                                <span className="week-cards-teacher">
                                  {lesson.instructor.name}
                                  <span> 강사</span>
                                </span>
                              </span>
                              <span className="week-cards-title">
                                {testSchedule
                                  ? lesson.title.slice(testPrefix.length)
                                  : lesson.title}
                              </span>
                              {count > 0 && (
                                <span className="zone-person">
                                  <Activity
                                    size={14}
                                    aria-hidden
                                  />
                                  유산소 {count}명
                                </span>
                              )}
                              {user.role === "ADMIN" && (
                                <MemberNames
                                  query={reservations}
                                  bookings={rosters.get(lesson.id)}
                                  canRead={canReadMembers}
                                />
                              )}
                              {user.role === "INSTRUCTOR" &&
                                lesson.instructor.id === user.id &&
                                (lesson.reservedCount > 0 ? (
                                  <InstructorRoster
                                    lessonId={lesson.id}
                                    canRead={canReadMembers}
                                  />
                                ) : (
                                  <MemberNames canRead={false} />
                                ))}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {zoneTime && (
        <Dialog
          dialog={{ title: "유산소존 사용 현황", body: "수업 시작 후 30분간 배정되는 기구입니다." }}
          onClose={() => setZoneTime(null)}
        >
          <div className="menu-stack">
            <strong>
              {dateInSeoul(zoneTime)} {timeInSeoul(zoneTime)} 시작
            </strong>
            {zone.assignments && !zone.isError && (
              <CardioMeter assignments={assignmentsFor(zone.assignments, zoneTime)} />
            )}
            {lessons
              .filter(
                (item) => Date.parse(item.startAt) === Date.parse(zoneTime) && canManage(item),
              )
              .map((item) => (
                <section
                  className="zone-lesson"
                  key={item.id}
                >
                  <h3>
                    {item.title} / {item.instructor.name} 강사
                  </h3>
                  <BookingDetails
                    lesson={item}
                    zone={zone}
                    canRead={canReadMembers}
                    combined
                  />
                </section>
              ))}
          </div>
        </Dialog>
      )}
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
