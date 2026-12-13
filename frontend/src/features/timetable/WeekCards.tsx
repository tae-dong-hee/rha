import { useState, type CSSProperties } from "react";
import type { Lesson, Reservation } from "@/api/generated/api";
import type { DashboardUser } from "@/features/dashboard/model";
import { useAllLessonReservations, useAllReservations } from "@/features/admin/queries";
import { Activity, UserRound, UsersRound } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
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
  dailyDate?: string;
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
  dailyDate,
  start,
  today,
  lessons,
  colors,
  onChangeDate,
  onSelect,
}: Props) {
  const calendar = useWeekFit();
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
  const focus = dailyDate ?? openDay;
  const dates = weekdays.map((_, day) => shiftDate(start, day));
  const testSchedule =
    lessons.length > 0 &&
    lessons.every(
      (item) => item.title.startsWith(testPrefix) && item.title.length > testPrefix.length,
    );
  const allDays = dates.map((date) => {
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
  const days = allDays.filter(({ date }) => !focus || date === focus);
  const total = days.reduce((n, day) => n + day.events.length, 0);
  const starts = new Set(days.flatMap(({ slots }) => [...slots.keys()]));
  const first = Math.floor(Math.min(480, ...starts) / 30) * 30;
  const last = Math.max(1320, ...starts);
  const ticks = new Set(starts);
  for (let minute = first; minute <= last; minute += 30) ticks.add(minute);
  const times = [...ticks].sort((a, b) => a - b);
  const showDay = (date: string) => {
    onChangeDate(date);
    if (!dailyDate) setOpenDay(date);
  };
  return (
    <section
      className="week-cards"
      aria-label={focus ? "일간 수업 카드" : "주간 수업 카드"}
      data-daily={!!focus}
    >
      <div className="week-cards-summary">
        <strong>
          {focus && !total
            ? "이날 예정된 수업이 없습니다."
            : (testSchedule ? "테스트 수업 " : "전체 수업 ") + total + "개"}
        </strong>
        {[1, 2, 4].map((size) => {
          const count = days.reduce(
            (n, d) => n + d.events.filter(({ lesson }) => lesson.capacity === size).length,
            0,
          );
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
        {openDay && !dailyDate && (
          <button
            type="button"
            className="back-to-week"
            onClick={() => setOpenDay(null)}
          >
            주간으로 돌아가기
          </button>
        )}
      </div>
      <div
        className="week-cards-calendar"
        ref={calendar}
      >
        <div className="week-cards-head">
          <b>시간</b>
          {allDays.map(({ date, events }, i) => (
            <button
              key={date}
              type="button"
              className="week-cards-date"
              disabled={!focus && !events.length}
              onClick={() => showDay(date)}
              aria-current={date === today ? "date" : undefined}
              aria-pressed={date === focus}
              aria-label={date + " " + weekdays[i] + "요일 수업 " + events.length + "개"}
            >
              <b>
                {Number(date.slice(8))} {weekdays[i]}
              </b>
              <span>{events.length}개</span>
            </button>
          ))}
        </div>
        <div
          className="week-cards-body"
          style={{
            gridTemplateRows: times
              .map((minute) => (starts.has(minute) ? "auto" : "max-content"))
              .join(" "),
          }}
        >
          <div
            className="week-cards-axis"
            aria-hidden="true"
          >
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
            {days.map(({ date, slots }) => {
              const label = date + " " + weekdays[dates.indexOf(date)] + "요일";
              return (
                <div
                  key={date}
                  className="week-cards-cell"
                  data-date={date}
                  data-today={date === today}
                >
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
                        data-parallel={group.length > 1}
                        style={
                          focus && group.length
                            ? {
                                gridTemplateColumns:
                                  "repeat(" + Math.min(3, group.length) + ",minmax(0,1fr))",
                              }
                            : undefined
                        }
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
                              {count > 0 && group.length > 1 && (
                                <span className="zone-person">
                                  <Activity
                                    size={14}
                                    aria-hidden
                                  />
                                  {count}명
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
    </section>
  );
}
