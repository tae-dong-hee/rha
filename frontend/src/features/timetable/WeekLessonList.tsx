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

const dateLabel = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
  weekday: "long",
});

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
  const sorted = [...lessons].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  const columns = ["시간", "수업", "담당 강사 / 룸", "예약 / 정원"];
  if (zone) columns.push("유산소존");
  if (showStatus) columns.push("상태");

  function renderTable(pageLessons: Lesson[]) {
    const days = new Map<string, Lesson[]>();
    for (const lesson of pageLessons) {
      const date = dateInSeoul(lesson.startAt);
      const group = days.get(date);
      if (group) group.push(lesson);
      else days.set(date, [lesson]);
    }
    return (
      <Table
        variant="management"
        aria-label="이번 주 수업 목록"
        className="timetable-list-table studio-list-table"
      >
        <TableHeader>
          <TableRow>
            {columns.map((label) => (
              <TableHead key={label}>{label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        {Array.from(days, ([day, entries]) => (
          <TableBody key={day}>
            <TableRow className="lesson-date-row">
              <th
                scope="rowgroup"
                colSpan={columns.length}
              >
                <time dateTime={day}>{dateLabel.format(new Date(entries[0].startAt))}</time>
              </th>
            </TableRow>
            {entries.map((lesson) => (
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
                  </div>
                </TableCell>
                <TableCell>
                  <div className="timetable-list-primary">
                    <strong>{lesson.title}</strong>
                    <span className="studio-list-description">
                      <span>{lesson.lessonType.name}</span>{" "}
                      <span>
                        {dateInSeoul(lesson.endAt) !== day ? "익일 " : ""}
                        {timeInSeoul(lesson.endAt)} 종료
                      </span>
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
                    {lesson.status === "CANCELED" ? (
                      "—"
                    ) : (
                      <CardioSlot
                        zone={zone}
                        startAt={lesson.startAt}
                      />
                    )}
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
            ))}
          </TableBody>
        ))}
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
