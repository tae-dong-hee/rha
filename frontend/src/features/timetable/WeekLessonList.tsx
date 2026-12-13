import type { CSSProperties } from "react";
import type { Lesson } from "@/api/generated/api";
import { MenuPanel } from "@/components/layout/MenuPanel";
import { PaginatedList } from "@/components/ui/PaginatedList";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fallbackInstructorColor } from "@/features/instructor/colors";
import { CardioSlot, type ZoneState } from "./CardioZone";
import { dateInSeoul, timeInSeoul } from "./model";

const weekdays = ["월", "화", "수", "목", "금", "토", "일"];

export function WeekLessonList({
  lessons,
  selectedId,
  onSelect,
  showStatus,
  zone,
  paginate = true,
}: {
  lessons: Lesson[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  /** 수업 공개 상태. 회원에게는 공개된 수업만 보이므로 표시하지 않는다. */
  showStatus: boolean;
  zone?: ZoneState;
  paginate?: boolean;
}) {
  const sorted = [...lessons].sort((a, b) => a.startAt.localeCompare(b.startAt));
  function renderTable(pageLessons: Lesson[]) {
    return (
      <Table
        variant="management"
        aria-label="이번 주 수업 목록"
        className="timetable-list-table studio-list-table"
      >
        <TableHeader>
          <TableRow>
            {["일시", "수업", "담당 강사 / 룸", "예약 / 정원", ...(zone ? ["유산소존"] : []), ...(showStatus ? ["상태"] : [])].map(
              (label) => (
                <TableHead key={label}>{label}</TableHead>
              ),
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {pageLessons.map((lesson) => {
            const day = dateInSeoul(lesson.startAt);
            const weekday = weekdays[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7];
            return (
              <TableRow
                key={lesson.id}
                className="instructor-tone"
                style={
                  {
                    "--instructor-color":
                      lesson.instructor.color ?? fallbackInstructorColor(lesson.instructor.id),
                  } as CSSProperties
                }
                data-selected={selectedId === lesson.id}
                data-selectable="true"
                aria-selected={selectedId === lesson.id}
                tabIndex={0}
                onClick={() => onSelect(lesson.id)}
                onKeyDown={(event) => {
                  if (
                    event.target === event.currentTarget &&
                    (event.key === "Enter" || event.key === " ")
                  ) {
                    event.preventDefault();
                    onSelect(lesson.id);
                  }
                }}
              >
                <TableCell>
                  <div className="timetable-list-primary">
                    <strong className="studio-list-time">{timeInSeoul(lesson.startAt)}</strong>
                    <span>
                      {day.slice(5).replace("-", ".")} ({weekday})
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="timetable-list-primary">
                    <strong>{lesson.title}</strong>
                    <span className="studio-list-description">
                      <span>{lesson.lessonType.name}</span>{" "}
                      <span>{dateInSeoul(lesson.endAt) !== day ? "익일 " : ""}{timeInSeoul(lesson.endAt)} 종료</span>
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="timetable-list-primary">
                    <strong className="studio-teacher-name">{lesson.instructor.name} 강사</strong>
                    <span>{lesson.room.name}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <span className="studio-list-bookings">예약 </span>
                  <b>{lesson.reservedCount}</b> / {lesson.capacity}명
                </TableCell>
                {zone && (
                  <TableCell>
                    {lesson.status === "CANCELED" ? "—" : <CardioSlot zone={zone} startAt={lesson.startAt} />}
                  </TableCell>
                )}
                {showStatus && (
                  <TableCell>
                    <StatusBadge
                      domain="lesson"
                      status={lesson.status}
                    />
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  }
  return (
    <MenuPanel
      variant="table"
      className="timetable-list-panel"
      title="이번 주 수업"
      action={<span className="timetable-list-count">{lessons.length}건</span>}
    >
      {!sorted.length ? (
        <p className="studio-empty">이번 주에 표시할 수업이 없습니다</p>
      ) : paginate ? (
        <PaginatedList items={sorted}>{renderTable}</PaginatedList>
      ) : (
        renderTable(sorted)
      )}
    </MenuPanel>
  );
}
