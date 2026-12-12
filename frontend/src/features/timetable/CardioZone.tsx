import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import {
  getGetCardioScheduleQueryKey,
  useUpdateCardioAssignment,
  type CardioAssignment,
  type CardioAssignmentEquipment,
  type Lesson,
  type UpdateCardioAssignmentBodyEquipment,
} from "@/api/generated/api";
import { useAllLessonReservations } from "@/features/admin/queries";
import { ReservationStatusBadge } from "@/components/ui/StatusBadge";
import { GroupContacts } from "./GroupContacts";
import { timeInSeoul } from "./model";
import "./cardio-zone.css";

const equipment = {
  CLIMB: ["클라이밋", "M2 21h20M3 18h4v-4h4v-4h4V6h4M19 4l2 17M19 4h-6l-3 3"],
  TREADMILL: [
    "러닝머신",
    "M4 17h16a2 2 0 0 1 0 4H4a2 2 0 0 1 0-4ZM17 17l3-13h-5M19 9h-6l-2 2M6 19h.2",
  ],
  BIKE: [
    "자전거",
    "M2 21h20M5 21l2-4M19 21l-1-3M15 14l3-10h3M17 8H8l-3 6h6M8 8 6 5M3 5h5M20 14a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM5 14l3 3h2",
  ],
} as const;
const machines = Object.keys(equipment) as CardioAssignmentEquipment[];
const duration = 30 * 60_000;
export type ZoneState = { assignments?: CardioAssignment[]; isError: boolean };

export function assignmentsFor(assignments: CardioAssignment[], startAt: string) {
  const from = Date.parse(startAt);
  return assignments.filter(
    (item) => Date.parse(item.startAt) < from + duration && Date.parse(item.endAt) > from,
  );
}

export function CardioMeter({ assignments }: { assignments: CardioAssignment[] }) {
  const active = new Set(assignments.map((item) => item.equipment));
  return (
    <span
      className="cardio-meter"
      data-count={active.size}
    >
      <span className="cardio-machines">
        {machines.map((key) => {
          const [name, path] = equipment[key];
          const label = name + (active.has(key) ? " 사용 중" : " 비어 있음");
          return (
            <svg
              key={key}
              viewBox="0 0 24 24"
              width={16}
              height={16}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              data-active={active.has(key)}
              role="img"
              aria-label={label}
            >
              <title>{label}</title>
              <path d={path} />
            </svg>
          );
        })}
      </span>
      유산소존 <b>{active.size}/3</b>
      <strong>{active.size === 3 ? "마감" : 3 - active.size + "대 남음"}</strong>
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
