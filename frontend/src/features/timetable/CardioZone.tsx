import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import {
  getGetCardioScheduleQueryKey,
  useUpdateCardioAssignment,
  useGetCardioSchedule,
  type CardioAssignment,
  type CardioAssignmentEquipment,
  type Lesson,
  type UpdateCardioAssignmentBodyEquipment,
} from "@/api/generated/api";
import { useAllLessonReservations } from "@/features/admin/queries";
import { ReservationStatusBadge } from "@/components/ui/StatusBadge";
import climbIcon from "@/assets/cardio/climb.svg";
import treadmillIcon from "@/assets/cardio/treadmill.svg";
import bikeIcon from "@/assets/cardio/bike.svg";
import { GroupContacts } from "./GroupContacts";
import { scheduleRange, timeInSeoul } from "./model";
import "./cardio-zone.css";

const equipment = {
  CLIMB: ["클라이밋", climbIcon],
  TREADMILL: ["러닝머신", treadmillIcon],
  BIKE: ["사이클", bikeIcon],
} as const;
const machines = Object.keys(equipment) as CardioAssignmentEquipment[];
const duration = 30 * 60_000;
export type ZoneState = { assignments?: CardioAssignment[]; isError: boolean };

export function useCardioZone(start: string, enabled: boolean): ZoneState {
  const range = scheduleRange(start);
  const query = useGetCardioSchedule(
    { from: range.queryFrom, to: range.to },
    { query: { enabled, refetchInterval: 30_000, retry: false } },
  );
  return {
    assignments: enabled ? query.data?.assignments : undefined,
    isError: enabled && query.isError,
  };
}

export function assignmentsFor(assignments: CardioAssignment[], startAt: string) {
  const from = Date.parse(startAt);
  return assignments.filter(
    (item) => Date.parse(item.startAt) < from + duration && Date.parse(item.endAt) > from,
  );
}

export function cardioAvailability(assignments: CardioAssignment[]) {
  const free = machines.length - new Set(assignments.map((item) => item.equipment)).size;
  return free === 0 ? "마감" : free + "대 남음";
}

export function LessonEquipment({
  assignments,
  lessonId,
}: {
  assignments: CardioAssignment[];
  lessonId: number;
}) {
  const assigned = machines.filter((key) =>
    assignments.some((item) => item.lessonId === lessonId && item.equipment === key),
  );
  if (!assigned.length) return null;
  return (
    <span className="lesson-equipment">
      {assigned.map((key) => {
        const [name, icon] = equipment[key];
        return (
          <img
            key={key}
            src={icon}
            alt={name}
            width={16}
            height={16}
          />
        );
      })}
    </span>
  );
}

export function CardioMeter({
  assignments,
  summary = false,
}: {
  assignments: CardioAssignment[];
  summary?: boolean;
}) {
  const active = new Set(assignments.map((item) => item.equipment));
  return (
    <span
      className="cardio-meter"
      data-count={active.size}
      data-summary={summary}
    >
      <span className="cardio-status">
        {summary ? (
          <strong>{cardioAvailability(assignments)}</strong>
        ) : (
          <>
            <span>유산소존</span>
            <b>
              {machines.length}대 중 {active.size}대 사용 중
            </b>
          </>
        )}
      </span>
      <span className="cardio-machines">
        {machines.map((key) => {
          const [name, icon] = equipment[key];
          const label = name + (active.has(key) ? " 사용 중" : " 비어 있음");
          return (
            <span
              className="cardio-machine"
              key={key}
              data-active={active.has(key)}
              title={label}
            >
              <img
                src={icon}
                width={18}
                height={18}
                alt={label}
              />
              {!summary && <span aria-hidden="true">{name}</span>}
            </span>
          );
        })}
      </span>
    </span>
  );
}

export function CardioSlot({
  zone,
  startAt,
  compact = false,
}: {
  zone: ZoneState;
  startAt: string;
  compact?: boolean;
}) {
  if (zone.isError || !zone.assignments)
    return compact ? null : (
      <span className="zone-time">{zone.isError ? "유산소존 조회 실패" : "조회 중"}</span>
    );
  const used = assignmentsFor(zone.assignments, startAt);
  const count = new Set(used.map((item) => item.equipment)).size;
  const available = cardioAvailability(used);
  const period =
    timeInSeoul(startAt) +
    "–" +
    timeInSeoul(new Date(Date.parse(startAt) + duration).toISOString());
  const label = "유산소존 " + period + " " + available;
  if (compact)
    return (
      <span
        className="zone-mini"
        data-count={count}
        title={label}
        role="img"
        aria-label={label}
      >
        <span>
          {count === machines.length ? (
            "마감"
          ) : (
            <>
              {machines.length - count}대<span className="zone-suffix"> 남음</span>
            </>
          )}
        </span>
      </span>
    );
  return (
    <span
      className="zone-slot"
      title={label}
    >
      <CardioMeter
        assignments={used}
        summary
      />
      <span className="zone-time">
        <span>유산소존 </span>
        {period}
      </span>
    </span>
  );
}

type RosterProps = { combined?: boolean; lesson: Lesson; zone: ZoneState; canRead: boolean };
export function BookingDetails({ lesson, zone, canRead, combined }: RosterProps) {
  const query = useAllLessonReservations(lesson.id);
  const client = useQueryClient();
  const update = useUpdateCardioAssignment({
    mutation: {
      onError: (error) =>
        toast.error(
          error instanceof ApiError ? error.problem.detail : "기구 배정을 변경하지 못했습니다.",
        ),
      onSettled: () => client.invalidateQueries({ queryKey: getGetCardioScheduleQueryKey() }),
    },
  });
  if (query.isError) return <p role="alert">명단 조회 실패</p>;
  if (!query.data) return <p>명단 조회 중</p>;
  const roster = query.data.content.filter((item) => item.status !== "CANCELED");
  const members = roster.map((item) => item.member);
  const assignments = assignmentsFor(zone.assignments ?? [], lesson.startAt);
  const own = assignments.filter((item) => item.lessonId === lesson.id);
  return (
    <section className="booking-details">
      <h3>
        예약 회원 {roster.length} / {lesson.capacity}명
      </h3>
      {!roster.length && <p>예약 없음</p>}
      {roster.map((item) => {
        const current = own.find((a) => a.reservationId === item.id)?.equipment ?? "NONE";
        return (
          <div
            key={item.id}
            className="booking-person"
          >
            <strong>
              <GroupContacts
                label={item.member.name}
                members={members}
                canRead={canRead}
              />
            </strong>
            <ReservationStatusBadge reservation={item} />
            {zone.assignments && !zone.isError && item.status !== "NO_SHOW" && (
              <select
                aria-label={item.member.name + " 유산소 기구"}
                value={current}
                disabled={update.isPending}
                onChange={(event) =>
                  update.mutate({
                    reservationId: item.id,
                    data: { equipment: event.target.value as UpdateCardioAssignmentBodyEquipment },
                  })
                }
              >
                <option value="NONE">미사용</option>
                {machines.map((key) => {
                  const busy = assignments.some(
                    (a) => a.equipment === key && a.reservationId !== item.id,
                  );
                  return (
                    <option
                      key={key}
                      value={key}
                      disabled={busy}
                    >
                      {equipment[key][0]}
                      {busy ? " (사용 중)" : ""}
                    </option>
                  );
                })}
              </select>
            )}
          </div>
        );
      })}
      {combined ? null : zone.isError ? (
        <p role="alert">유산소존 조회 실패</p>
      ) : zone.assignments ? (
        <>
          <CardioMeter assignments={assignments} />
          <div className="zone-time">
            <b>
              {timeInSeoul(lesson.startAt)} –{" "}
              {timeInSeoul(new Date(Date.parse(lesson.startAt) + duration).toISOString())}
            </b>
            <span>
              이 수업 {own.length}명 / 다른 수업 {assignments.length - own.length}명
            </span>
          </div>
        </>
      ) : (
        <p>유산소존 조회 중</p>
      )}
    </section>
  );
}
