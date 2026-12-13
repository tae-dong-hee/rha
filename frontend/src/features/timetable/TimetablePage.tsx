import {
  useAllLessons,
  useAllLessonTypes,
  useAllRooms,
  useAllMyReservations,
} from "@/features/admin/queries";
import { SchedulePreview, isSchedulePreviewLink } from "./SchedulePreview";
import { BookingDetails, LessonEquipment, CardioSlot, useCardioZone } from "./CardioZone";
import { WeekCards } from "./WeekCards";
import { MemberDaySchedule } from "./MemberDaySchedule";
import { AdminWeekSchedule } from "./AdminWeekSchedule";
import { LessonEditor } from "@/features/admin/LessonPages";
import type { Values } from "@/features/admin/AdminUI";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useCreateReservation, type Lesson } from "@/api/generated/api";
import type { Screen } from "@/config/access";
import type { DashboardUser } from "@/features/dashboard/model";
import { MenuEmpty, MenuPanel } from "@/components/layout/MenuPanel";
import { Dialog } from "@/components/ui/Dialog";
import type { DialogState } from "@/app/routes";
import { Button } from "@/components/ui/button";
import { WeekLessonList } from "./WeekLessonList";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getStatusLabel } from "@/components/ui/StatusBadge";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/api/client";
import { fallbackInstructorColor } from "@/features/instructor/colors";
import { LessonSelectionCard } from "./LessonSelectionCard";
import { WeekToolbarControls } from "./WeekToolbarControls";
import { useLessonPermissions } from "./lessonPermissions";
import {
  dateInSeoul,
  layoutDayItems,
  scheduleRange,
  shiftDate,
  timeInSeoul,
  weekStart,
} from "./model";
import "./timetable.css";
import "./simultaneous.css";

function isTriple(lessons: Lesson[]) {
  if (lessons.length !== 3) return false;
  const { startAt, endAt } = lessons[0];
  return (
    Date.parse(endAt) - Date.parse(startAt) >= 45 * 60_000 &&
    lessons.every((lesson) => lesson.startAt === startAt && lesson.endAt === endAt)
  );
}

const weekdays = ["월", "화", "수", "목", "금", "토", "일"];

export type LessonView = "day" | "week" | "cards" | "list";
type CalendarMode = Exclude<LessonView, "list"> | "roster";

export function TimetablePage({
  compact,
  compactRoster,
  user,
  onNavigate,
  canReserve = false,
  view: activeView = "day",
  initialDate,
  selectedLessonId,
  onSelectLesson,
  initialInstructorId,
  fixedInstructorId,
  legendHost,
}: {
  compact: boolean;
  compactRoster: ReactNode;
  user: DashboardUser;
  onNavigate: (screen: Screen, id?: number) => void;
  canReserve?: boolean;
  view?: LessonView;
  initialDate?: string;
  selectedLessonId?: number | null;
  onSelectLesson?: (id: number | null) => void;
  initialInstructorId?: number;
  fixedInstructorId?: number;
  legendHost?: HTMLElement | null;
}) {
  const view = activeView === "list" ? "list" : "calendar";
  const today = dateInSeoul();
  const [preview, setPreview] = useState(() => user.role === "MEMBER" && view === "calendar" && isSchedulePreviewLink());
  const closePreview = useCallback(() => setPreview(false), []);
  const [date, setDate] = useState(initialDate ?? today);
  const [room, setRoom] = useState("all");
  const [lessonType, setLessonType] = useState("all");
  const [instructor, setInstructor] = useState(
    initialInstructorId ? String(initialInstructorId) : "all",
  );
  const [scope, setScope] = useState("all");
  const [status, setStatus] = useState("all");
  const [editing, setEditing] = useState(false);
  const [editor, setEditor] = useState<{ id?: number; initialValues?: Values } | null>(null);
  const [localSelectedId, setLocalSelectedId] = useState<number | null>(null);
  const selectedId = selectedLessonId === undefined ? localSelectedId : selectedLessonId;
  const setSelectedId = (id: number | null) => {
    setLocalSelectedId(id);
    onSelectLesson?.(id);
  };
  const changeDate = (nextDate: string) => {
    setDate(nextDate);
    setSelectedId(null);
  };
  const [rosterOpen, setRosterOpen] = useState(false);
  const [cardsExpanded, setCardsExpanded] = useState(user.role === "ADMIN");
  useLayoutEffect(() => {
    setRosterOpen(false);
    setCardsExpanded(user.role === "ADMIN");
    setEditing(false);
    setEditor(null);
    setLocalSelectedId(null);
  }, [activeView, user.role]);
  const calendarMode = activeView === "list" || editing ? "day" : rosterOpen ? "roster" : activeView;
  const showCards = calendarMode === "cards" ||
    (calendarMode === "day" && user.role === "ADMIN" && !editing && view === "calendar");
  const start = weekStart(date);
  // 관리자와, 수업 개설·수정 권한을 받은 강사만 시간표를 편집한다.
  const lessonPermissions = useLessonPermissions(user);
  const canEdit = lessonPermissions.canManage && fixedInstructorId === undefined;
  const openCreate = (day = start < today ? shiftDate(today, 1) : start, hour = 9) => {
    if (!lessonPermissions.canCreate) return;
    setSelectedId(null);
    const endDay = hour === 23 ? shiftDate(day, 1) : day;
    setEditor({
      initialValues: {
        startAt: `${day}T${String(hour).padStart(2, "0")}:00`,
        endAt: `${endDay}T${String((hour + 1) % 24).padStart(2, "0")}:00`,
        ...(room !== "all" ? { roomId: room } : {}),
        ...(lessonType !== "all" ? { lessonTypeId: lessonType } : {}),
      },
    });
  };
  if (preview && user.role === "MEMBER" && view === "calendar")
    return <SchedulePreview start={start} today={today} onClose={closePreview} />;
  if (editor && canEdit)
    return (
      <LessonEditor
        id={editor.id}
        initialValues={editor.initialValues}
        allowedTypeCodes={lessonPermissions.createCodes}
        updateTypeCodes={lessonPermissions.updateCodes}
        ownInstructor={user.role === "INSTRUCTOR" ? user : undefined}
        onNavigate={onNavigate}
        onBack={() => setEditor(null)}
        onSaved={(lesson) => {
          setDate(dateInSeoul(lesson.startAt));
          setRoom("all");
          setLessonType("all");
          setInstructor("all");
          setScope("all");
          setStatus("all");
          setSelectedId(lesson.id);
          setEditor(null);
        }}
      />
    );
  const renderToolbar = (filters?: ReactNode) => (
    <div
      className="timetable-toolbar timetable-main-toolbar"
      data-editing={editing}
      data-view={view}
    >
      <WeekToolbarControls
        compact
        calendarHeading
        navigationPrefix={showCards && (
          <Button variant="outline" onClick={() => setCardsExpanded((expanded) => !expanded)}>
            {cardsExpanded ? "기본 보기" : "크게 보기"}
          </Button>
        )}
        viewActions={user.role === "ADMIN" && view === "calendar" && !editing && (
          <div className="studio-view-actions">
            <Button
              variant="ghost"
              size="sm"
              aria-pressed={rosterOpen}
              onClick={() => {
                setSelectedId(null);
                setCardsExpanded(false);
                setRosterOpen((open) => !open);
              }}
            >
              {rosterOpen ? "시간표로 돌아가기" : "예약 명단 보기"}
            </Button>
          </div>
        )}
        inlineActions={!compact}
        monthId="timetable-month"
        date={date}
        start={start}
        today={today}
        onChangeDate={changeDate}
        filters={filters}
        navigationSuffix={
          canEdit && (
            <div className="menu-actions timetable-edit-actions">
              {editing ? (
                <>
                  {lessonPermissions.canCreate && (
                    <Button
                      variant="outline"
                      onClick={() => openCreate()}
                    >
                      수업 추가
                    </Button>
                  )}
                  <Button onClick={() => setEditing(false)}>편집 완료</Button>
                </>
              ) : (
                <Button onClick={() => setEditing(true)}>시간표 편집</Button>
              )}
            </div>
          )
        }
      />
    </div>
  );
  return (
    <section
      className="menu-page timetable-page"
      data-studio={view === "calendar"}
      data-cards-expanded={showCards && cardsExpanded}
      onKeyDown={(event) => {
        if (event.key === "Escape" && event.currentTarget.contains(event.target as Node))
          setCardsExpanded(false);
      }}
    >
      <ScheduleQuery
        key={`${user.role}-${user.id}-${start}`}
        mode={calendarMode}
        date={date}
        onChangeDate={changeDate}
        compact={compact}
        compactRoster={compactRoster}
        start={start}
        today={today}
        user={user}
        onNavigate={onNavigate}
        canReserve={canReserve}
        room={room}
        setRoom={setRoom}
        lessonType={lessonType}
        setLessonType={setLessonType}
        instructor={lessonPermissions.ownOnly ? "all" : instructor}
        setInstructor={setInstructor}
        restrictedInstructorId={lessonPermissions.ownOnly ? user.id : fixedInstructorId}
        scope={lessonPermissions.ownOnly ? "own" : scope}
        setScope={setScope}
        status={status}
        setStatus={setStatus}
        editing={editing && canEdit}
        canReadMembers={lessonPermissions.canReadMembers}
        canCreate={lessonPermissions.canCreate}
        canUpdate={lessonPermissions.canUpdate}
        onCreate={openCreate}
        onEdit={(id) => {
          if (canEdit) setEditor({ id });
        }}
        selectedId={selectedId}
        onSelect={setSelectedId}
        renderToolbar={renderToolbar}
        legendHost={legendHost}
        view={view}
      />
    </section>
  );
}

type ScheduleProps = {
  mode: CalendarMode;
  date: string;
  onChangeDate: (date: string) => void;
  compact: boolean;
  compactRoster: ReactNode;
  view: "calendar" | "list";
  lessonType: string;
  setLessonType: (value: string) => void;
  instructor: string;
  setInstructor: (value: string) => void;
  editing: boolean;
  canReadMembers: boolean;
  canCreate: boolean;
  canUpdate: (lesson: Lesson) => boolean;
  onCreate: (day: string, hour: number) => void;
  onEdit: (id: number) => void;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  start: string;
  today: string;
  user: DashboardUser;
  onNavigate: (screen: Screen, id?: number) => void;
  canReserve: boolean;
  room: string;
  setRoom: (value: string) => void;
  restrictedInstructorId?: number;
  scope: string;
  setScope: (value: string) => void;
  status: string;
  setStatus: (value: string) => void;
  legendHost?: HTMLElement | null;
  renderToolbar: (filters?: ReactNode) => ReactNode;
};

function ScheduleQuery({
  start,
  today,
  user,
  onNavigate,
  renderToolbar,
  ...filters
}: ScheduleProps) {
  const range = scheduleRange(start);
  // Include the preceding day for lessons continuing past midnight.
  const query = useAllLessons({
    to: range.to,
    instructorId: filters.restrictedInstructorId,
    from: range.queryFrom,
    order: "ASC",
  });
  const loading = query.isPending;
  const lessons = (query.data?.content ?? []).filter(
    (lesson) =>
      Date.parse(lesson.endAt) > Date.parse(range.from) &&
      Date.parse(lesson.startAt) < Date.parse(range.to) &&
      (filters.restrictedInstructorId === undefined ||
        lesson.instructor.id === filters.restrictedInstructorId) &&
      (user.role !== "INSTRUCTOR" ||
        lesson.instructor.id === user.id ||
        lesson.status === "PUBLISHED"),
  );
  if (query.isError) {
    const status = query.error instanceof ApiError ? query.error.problem.status : undefined;
    return (
      <>
        {renderToolbar()}
        <Alert variant="destructive">
          <AlertTitle>
            {status === 401
              ? "로그인이 만료되었습니다"
              : status === 403
                ? "조회 권한이 없습니다"
                : "시간표를 불러오지 못했습니다"}
          </AlertTitle>
          <AlertDescription>
            {status === 401 ? "다시 로그인한 뒤 이용해 주세요." : "잠시 후 다시 시도해 주세요."}
            <Button
              variant="outline"
              onClick={() => query.refetch()}
            >
              다시 시도
            </Button>
          </AlertDescription>
        </Alert>
      </>
    );
  }
  if (loading)
    return (
      <>
        {renderToolbar()}
        <div
          role="status"
          aria-label="시간표 불러오는 중"
        >
          <Skeleton className="timetable-loading" />
        </div>
      </>
    );
  return (
    <Schedule
      lessons={lessons}
      start={start}
      today={today}
      user={user}
      onNavigate={onNavigate}
      renderToolbar={renderToolbar}
      {...filters}
    />
  );
}

function Schedule({
  mode,
  date,
  onChangeDate,
  compact,
  compactRoster,
  lessons,
  start,
  today,
  user,
  onNavigate,
  canReserve,
  room,
  setRoom,
  lessonType,
  setLessonType,
  instructor,
  setInstructor,
  restrictedInstructorId,
  scope,
  setScope,
  status,
  setStatus,
  editing,
  canReadMembers,
  canCreate,
  canUpdate,
  onCreate,
  onEdit,
  selectedId,
  onSelect,
  renderToolbar,
  legendHost,
  view,
}: ScheduleProps & { lessons: Lesson[] }) {
  const client = useQueryClient();
  const showCards = mode === "cards" ||
    (mode === "day" && user.role === "ADMIN" && !editing && view === "calendar");
  const reserve = useCreateReservation();
  const catalogTypes = useAllLessonTypes();
  const catalogRooms = useAllRooms();
  const [reservationDialog, setReservationDialog] = useState<DialogState>(null);
  const [groupDialog, setGroupDialog] = useState<{ date: string; lessons: Lesson[] } | null>(null);
  const layoutRef = useRef<HTMLDivElement>(null);
  const range = scheduleRange(start);
  const showZone = user.role !== "MEMBER" && (showCards || mode === "week" || view === "list");
  const zone = useCardioZone(start, showZone);
  const myReservations = useAllMyReservations(
    { lessonFrom: range.queryFrom, lessonTo: range.to, status: "RESERVED" },
    user.role === "MEMBER",
  );
  const myLessonIds = new Set(
    myReservations.data?.content.map((reservation) => reservation.lesson.id),
  );
  const rows = lessons.filter(
    (lesson) =>
      (view !== "calendar" || lesson.status !== "CANCELED") &&
      (lessonType === "all" || String(lesson.lessonType.id) === lessonType) &&
      (room === "all" || String(lesson.room.id) === room) &&
      (instructor === "all" || String(lesson.instructor.id) === instructor) &&
      (scope === "all" ||
        (user.role === "MEMBER" ? myLessonIds.has(lesson.id) : lesson.instructor.id === user.id)) &&
      (status === "all" || lesson.status === status),
  );
  const visibleRows =
    view === "list" && !editing ? rows : rows.filter((lesson) => lesson.status !== "CANCELED");
  const instructors = [
    ...new Map(visibleRows.map((lesson) => [lesson.instructor.id, lesson.instructor])).values(),
  ].sort((a, b) => a.name.localeCompare(b.name, "ko"));
  const instructorOptions = [
    ...new Map(lessons.map((lesson) => [lesson.instructor.id, lesson.instructor])).values(),
  ].sort((a, b) => a.name.localeCompare(b.name, "ko"));
  const instructorColors: Record<number, string> = {};
  for (const { id, color } of instructorOptions) {
    instructorColors[id] = color ?? fallbackInstructorColor(id);
  }
  const selected = visibleRows.find((lesson) => lesson.id === selectedId);
  const dates = Array.from({ length: 7 }, (_, i) => shiftDate(start, i));
  const showGrid = editing || mode === "week";
  const testGrid = showGrid && visibleRows.every((row) => row.title.startsWith("[Test] ") && row.title.length > 7);
  const days = showGrid ? dates.map((date) => layoutDayItems(visibleRows, date)) : [];
  const events = days.flat();
  const hasTriple = events.some((item) => item.kind === "group" && isTriple(item.lessons));
  const fromHour = Math.min(9, ...events.map((event) => Math.floor(event.start / 60)));
  const toHour = Math.max(21, ...events.map((event) => Math.ceil(event.end / 60)));
  const hours = Array.from({ length: toHour - fromHour }, (_, i) => fromHour + i);
  useLayoutEffect(() => {
    const layout = layoutRef.current;
    if (!showGrid || view !== "calendar" || !layout) return;
    const scroll = layout.querySelector<HTMLElement>(".timetable-scroll");
    const header = layout.querySelector<HTMLElement>(".timetable-header");
    const workspace = layout.closest<HTMLElement>(".lesson-workspace");
    const tab = layout.closest<HTMLElement>('[role="tabpanel"]');
    const toolbar = tab?.querySelector(".timetable-main-toolbar");
    if (!scroll || !header || !workspace || !tab) return;
    const fitHours = () => {
      const styles = getComputedStyle(layout);
      const token = (name: string) => Number.parseFloat(styles.getPropertyValue(name));
      const top =
        scroll.getBoundingClientRect().top -
        workspace.getBoundingClientRect().top +
        workspace.scrollTop +
        tab.scrollTop;
      const borders = scroll.offsetHeight - scroll.clientHeight;
      const available = workspace.clientHeight - top - header.offsetHeight - borders;
      const minimum = token(hasTriple ? "--triple-hour-min" : "--timetable-fit-hour-min");
      const hourHeight = Math.max(minimum, available / hours.length);
      const value = `${hourHeight}px`;
      if (layout.style.getPropertyValue("--timetable-hour-height") !== value)
        layout.style.setProperty("--timetable-hour-height", value);
      layout.dataset.compact = String(hourHeight < token("--timetable-fit-compact-at"));
    };
    fitHours();
    const observer = new ResizeObserver(fitHours);
    observer.observe(workspace);
    if (toolbar) observer.observe(toolbar);
    const viewHeader = workspace.querySelector(".lesson-view-header");
    if (viewHeader) observer.observe(viewHeader);
    return () => observer.disconnect();
  });
  const lessonTypes = [
    ...new Map(
      [...(catalogTypes.data?.content ?? []), ...lessons.map((lesson) => lesson.lessonType)].map(
        (item) => [item.id, item],
      ),
    ).values(),
  ];
  const rooms = [
    ...new Map(
      [...(catalogRooms.data?.content ?? []), ...lessons.map((lesson) => lesson.room)].map(
        (item) => [item.id, item],
      ),
    ).values(),
  ];
  const filtersPanel = (
    <div className="timetable-toolbar timetable-filters">
      <div className="menu-actions">
        {restrictedInstructorId === undefined && (user.role === "INSTRUCTOR" || user.role === "MEMBER") && (
          <Field>
            <FieldLabel
              htmlFor="timetable-scope"
              className="sr-only"
            >
              수업 범위
            </FieldLabel>
            <Select
              value={scope}
              onValueChange={setScope}
            >
              <SelectTrigger id="timetable-scope">
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                position="popper"
                align="start"
              >
                <SelectItem value="all">조회 가능한 전체 수업</SelectItem>
                <SelectItem value="own">
                  {user.role === "INSTRUCTOR" ? "내 담당 수업" : "내 예약 수업"}
                </SelectItem>
              </SelectContent>
            </Select>
          </Field>
        )}
        {user.role === "ADMIN" && (
          <Field>
            <FieldLabel
              htmlFor="timetable-status"
              className="sr-only"
            >
              수업 상태
            </FieldLabel>
            <Select
              value={status}
              onValueChange={setStatus}
            >
              <SelectTrigger id="timetable-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                position="popper"
                align="start"
              >
                <SelectItem value="all">전체 수업 상태</SelectItem>
                {(["CREATED", "PUBLISHED", "UNPUBLISHED", "SCHEDULED", "CANCELED"] as const)
                  .filter((value) => view !== "calendar" || value !== "CANCELED")
                  .map((value) => (
                    <SelectItem
                      key={value}
                      value={value}
                    >
                      {getStatusLabel({ domain: "lesson", status: value })}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <Field>
          <FieldLabel
            htmlFor="timetable-type"
            className="sr-only"
          >
            수업 유형
          </FieldLabel>
          <Select
            value={lessonType}
            onValueChange={setLessonType}
          >
            <SelectTrigger id="timetable-type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              position="popper"
              align="start"
            >
              <SelectItem value="all">전체 수업 유형</SelectItem>
              {lessonType !== "all" &&
                !lessonTypes.some((item) => String(item.id) === lessonType) && (
                  <SelectItem value={lessonType}>선택한 유형 (수업 없음)</SelectItem>
                )}
              {lessonTypes.map((item) => (
                <SelectItem
                  key={item.id}
                  value={String(item.id)}
                >
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {restrictedInstructorId === undefined && <Field>
          <FieldLabel
            htmlFor="timetable-instructor"
            className="sr-only"
          >
            담당 강사
          </FieldLabel>
          <Select
            value={instructor}
            onValueChange={setInstructor}
          >
            <SelectTrigger id="timetable-instructor">
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              position="popper"
              align="start"
            >
              <SelectItem value="all">전체 강사</SelectItem>
              {instructor !== "all" &&
                !instructorOptions.some((item) => String(item.id) === instructor) && (
                  <SelectItem value={instructor}>선택한 강사 (수업 없음)</SelectItem>
                )}
              {instructorOptions.map((item) => (
                <SelectItem
                  key={item.id}
                  value={String(item.id)}
                >
                  {user.role === "MEMBER" ? `담당 강사 수업 (${item.name})` : item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>}
        <Field>
          <FieldLabel
            htmlFor="timetable-room"
            className="sr-only"
          >
            룸
          </FieldLabel>
          <Select
            value={room}
            onValueChange={setRoom}
          >
            <SelectTrigger id="timetable-room">
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              position="popper"
              align="start"
            >
              <SelectItem value="all">전체 룸</SelectItem>
              {room !== "all" && !rooms.some((item) => String(item.id) === room) && (
                <SelectItem value={room}>선택한 룸 (수업 없음)</SelectItem>
              )}
              {rooms.map((item) => (
                <SelectItem
                  key={item.id}
                  value={String(item.id)}
                >
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
    </div>
  );
  const legend =
    view === "calendar" && instructors.length > 0 ? (
      <div className="timetable-legend">
        <strong>강사별 색상</strong>
        <ul>
          {instructors.map((instructor) => (
            <li key={instructor.id}>
              <span
                className="timetable-legend-swatch instructor-tone"
                style={
                  {
                    "--instructor-color":
                      instructorColors[instructor.id] ?? fallbackInstructorColor(instructor.id),
                  } as CSSProperties
                }
                aria-hidden="true"
              />
              {instructor.name}
            </li>
          ))}
        </ul>
        {showZone && showGrid && (
          <div className="zone-key">
            <strong>유산소존 남은 기구</strong>
            {zone.isError ? "조회 실패" : (
              <>
                <span>시작 후 30분</span>
                {["3대", "2대", "1대", "마감"].map((text, count) => (
                  <span key={text} data-count={count} className="zone-mini">{text}</span>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    ) : undefined;
  const selectionCard = (
    <LessonSelectionCard
      weekly={showCards}
      lesson={selected}
      emptyMessage={editing && canCreate ? "빈 시간칸을 선택해 수업을 등록하세요." : undefined}
    >
      {selected && (
        <>
          {showZone && !showCards && selected.status !== "CANCELED" && (
            <CardioSlot zone={zone} startAt={selected.startAt} />
          )}
          {showCards && (user.role === "ADMIN" ||
            (user.role === "INSTRUCTOR" && selected.instructor.id === user.id)) && (
            <BookingDetails lesson={selected} zone={zone} canRead={canReadMembers} />
          )}
          {user.role === "MEMBER" &&
            selected.status === "PUBLISHED" &&
            Date.parse(selected.startAt) > Date.now() &&
            (() => {
              const alreadyReserved = myReservations.data?.content.some(
                (reservation) =>
                  reservation.lesson.id === selected.id && reservation.status === "RESERVED",
              );
              if (alreadyReserved) return <p className="menu-note">이미 신청한 수업입니다.</p>;
              if (selected.reservedCount >= selected.capacity) return null;
              if (!canReserve) return <p className="menu-note">수업 신청 권한이 없습니다.</p>;
              return (
                <Button
                  disabled={myReservations.isPending || reserve.isPending}
                  onClick={() =>
                    setReservationDialog({
                      title: "수업 신청 확인",
                      body: `${selected.title} ${dateInSeoul(selected.startAt)} ${timeInSeoul(selected.startAt)}`,
                      action: "신청하기",
                      details: [
                        ["수업", selected.title],
                        [
                          "일시",
                          `${dateInSeoul(selected.startAt)} ${timeInSeoul(selected.startAt)}`,
                        ],
                        ["담당 강사", selected.instructor.name],
                        ["룸", selected.room.name],
                      ].map(([label, value]) => ({ label, value })),
                      notice: "신청이 완료되면 사용 가능한 이용권에서 1회가 차감됩니다.",
                    })
                  }
                >
                  수업 신청하기
                </Button>
              );
            })()}
          {editing &&
            canUpdate(selected) &&
            selected.status !== "CANCELED" &&
            Date.parse(selected.startAt) > Date.now() && (
              <Button onClick={() => onEdit(selected.id)}>수업 수정</Button>
            )}
          {(user.role === "ADMIN" || user.role === "INSTRUCTOR") && (
            <Button
              onClick={() =>
                onNavigate(
                  user.role === "ADMIN" ? "admin-lesson-detail" : "instructor-lesson-detail",
                  selected.id,
                )
              }
            >
              수업 상세 보기
            </Button>
          )}
        </>
      )}
    </LessonSelectionCard>
  );
  return (
    <>
      {legendHost && legend && createPortal(legend, legendHost)}
      {renderToolbar(filtersPanel)}
      {!visibleRows.length && !editing && view === "list" ? (
        <MenuPanel>
          <MenuEmpty
            title="이번 주에 표시할 수업이 없습니다"
            description="다른 주를 선택하거나 수업 유형, 범위 또는 룸을 변경해 주세요."
          />
        </MenuPanel>
      ) : user.role === "ADMIN" && mode === "roster" ? (
        <AdminWeekSchedule
          start={start}
          today={today}
          lessons={visibleRows}
          colors={instructorColors}
          selectedId={selectedId}
          onSelect={onSelect}
          onDetail={(id) => onNavigate("admin-lesson-detail", id)}
        />
      ) : (
        <div
          ref={layoutRef}
          className="timetable-layout"
          data-cards={showCards}
          data-weekly={mode === "week"}
          data-editing={editing}
          data-view={view}
          data-role={user.role}
          style={{ "--timetable-hours": hours.length } as CSSProperties}
        >
          {view === "list" && !editing ? (
            <WeekLessonList
              key={`${start}:${room}:${lessonType}:${instructor}:${scope}:${status}`}
              lessons={rows}
              zone={showZone ? zone : undefined}
              selectedId={selectedId}
              onSelect={onSelect}
              showStatus={user.role !== "MEMBER"}
            />
          ) : showCards ? (
            <WeekCards
              dailyDate={mode === "day" ? date : undefined}
              canReadMembers={canReadMembers}
              zone={zone}
              user={user}
              start={start}
              today={today}
              lessons={visibleRows}
              colors={instructorColors}
              onChangeDate={onChangeDate}
              onSelect={onSelect}
            />
          ) : !showGrid ? (
            <MemberDaySchedule
              key={start}
              start={start}
              today={today}
              lessons={visibleRows}
              colors={instructorColors}
              onSelect={onSelect}
              date={date}
              onChangeDay={onChangeDate}
            />
          ) : (
            <div
              className="timetable-scroll"
              role="region"
              aria-label={editing ? "수업 시간표 편집" : "주간 수업 시간표"}
              tabIndex={0}
            >
              <div className="timetable-grid">
                <div className="timetable-header timetable-corner">시간</div>
                {dates.map((date, i) => (
                  <div
                    key={date}
                    className="timetable-header"
                    data-today={date === today}
                  >
                    <span>{weekdays[i]}</span>
                    <strong>
                      <span className="timetable-date-month">{date.slice(5, 7)}.</span>
                      {date.slice(8)}
                    </strong>
                    {date === today && <span className="timetable-today">오늘</span>}
                  </div>
                ))}
                <div
                  className="timetable-times"
                  aria-hidden="true"
                >
                  {hours.map((hour) => (
                    <div key={hour}>{String(hour).padStart(2, "0")}:00</div>
                  ))}
                </div>
                {days.map((day, i) => (
                  <div
                    key={dates[i]}
                    className="timetable-day"
                    data-today={dates[i] === today}
                    aria-label={`${dates[i]} ${weekdays[i]}요일`}
                  >
                    {hours.map((hour) =>
                      editing && canCreate ? (
                        <button
                          key={hour}
                          type="button"
                          className="timetable-hour timetable-slot"
                          aria-label={`${dates[i]} ${String(hour).padStart(2, "0")}:00 수업 등록`}
                          disabled={
                            Date.parse(`${dates[i]}T${String(hour).padStart(2, "0")}:00+09:00`) <=
                            Date.now()
                          }
                          onClick={() => onCreate(dates[i], hour)}
                        >
                          <span aria-hidden="true">수업 추가</span>
                        </button>
                      ) : (
                        <div
                          key={hour}
                          className="timetable-hour"
                          aria-hidden="true"
                        />
                      ),
                    )}
                    {day.map((item) => {
                      const { start: eventStart, end } = item;
                      const position = {
                        top: `${((eventStart - fromHour * 60) / (hours.length * 60)) * 100}%`,
                        "--timetable-event-height": `${((end - eventStart) / (hours.length * 60)) * 100}%`,
                      } as CSSProperties;
                      if (item.kind === "group" && isTriple(item.lessons)) {
                        const { startAt } = item.lessons[0];
                        const time = timeInSeoul(startAt);
                        return (
                          <div className="triple" style={position} key={`triple-${eventStart}`}>
                            <div className="triple-head">
                              <b>{time}</b>
                              {showZone && <CardioSlot zone={zone} startAt={startAt} compact />}
                            </div>
                            {item.lessons.map((lesson) => {
                              const { id, instructor, capacity, status } = lesson;
                              const title = testGrid ? lesson.title.slice(7) : lesson.title;
                              const label = `${time} ${instructor.name} 강사 / 1:${capacity} / ${title} / ${lesson.room.name}`;
                              return (
                                <button
                                  key={id}
                                  type="button"
                                  className="triple-row instructor-tone"
                                  style={{ "--instructor-color": instructorColors[instructor.id] } as CSSProperties}
                                  onClick={() => onSelect(id)}
                                  aria-pressed={selectedId === id}
                                  aria-label={`${dates[i]} ${label} 예약 ${lesson.reservedCount}/${capacity} ${getStatusLabel({ domain: "lesson", status })}`}
                                  data-status={status}
                                  title={label}
                                >
                                  <b>{instructor.name}</b>
                                  <small>1:{capacity}</small>
                                  <span className="triple-name">{title}</span>
                                  {showZone && !zone.isError && status !== "CANCELED" && (
                                    <LessonEquipment assignments={zone.assignments ?? []} lessonId={id} />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        );
                      }
                      if (item.kind === "group")
                        return (
                          <button
                            type="button"
                            key={`group-${eventStart}`}
                            className="timetable-event timetable-event-group"
                            data-short={end - eventStart < 45}
                            style={position}
                            aria-label={`${dates[i]} ${String(Math.floor(eventStart / 60)).padStart(2, "0")}:${String(eventStart % 60).padStart(2, "0")} 겹치는 수업 ${item.lessons.length}개 보기`}
                            onClick={() =>
                              setGroupDialog({ date: dates[i], lessons: item.lessons })
                            }
                          >
                            <span className="timetable-event-meta">
                              <span className="timetable-event-time">
                                {String(Math.floor(eventStart / 60)).padStart(2, "0")}:
                                {String(eventStart % 60).padStart(2, "0")}
                              </span>
                              {showZone && <CardioSlot zone={zone} startAt={item.lessons[0].startAt} compact />}
                            </span>
                            <strong>수업 {item.lessons.length}개 보기</strong>
                          </button>
                        );
                      const { lesson, column, columns } = item.event;
                      return (
                        <button
                          type="button"
                          key={lesson.id}
                          className="timetable-event instructor-tone"
                          data-short={end - eventStart < 45}
                          data-status={lesson.status}
                          data-instructor-color={lesson.instructor.id % 6}
                          aria-pressed={selectedId === lesson.id}
                          aria-label={`${dates[i]} ${timeInSeoul(lesson.startAt)} ${lesson.title} ${lesson.instructor.name} ${lesson.room.name} 예약 ${lesson.reservedCount}/${lesson.capacity} ${getStatusLabel({ domain: "lesson", status: lesson.status })}`}
                          title={`${timeInSeoul(lesson.startAt)}–${timeInSeoul(lesson.endAt)} ${lesson.title} ${lesson.instructor.name} ${lesson.room.name}`}
                          style={
                            {
                              ...position,
                              left: `${(column / columns) * 100}%`,
                              width: `${100 / columns}%`,
                              ...(instructorColors[lesson.instructor.id]
                                ? { "--instructor-color": instructorColors[lesson.instructor.id] }
                                : {}),
                            } as CSSProperties
                          }
                          onClick={() => onSelect(lesson.id)}
                        >
                          <span className="timetable-event-meta">
                            <span className="timetable-event-time">
                              {timeInSeoul(lesson.startAt)}
                            </span>
                            {showZone && <CardioSlot zone={zone} startAt={lesson.startAt} compact />}
                            <span className="event-bookings">
                              {lesson.reservedCount}/{lesson.capacity}
                            </span>
                          </span>
                          <strong>
                            {testGrid ? lesson.title.slice(7) : lesson.title}
                            {lesson.status !== "PUBLISHED" && (
                              <span className="timetable-event-status">
                                {" "}
                                {getStatusLabel({ domain: "lesson", status: lesson.status })}
                              </span>
                            )}
                          </strong>
                          <span>{lesson.instructor.name}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}
          {compact || showCards || mode === "week" ? (
            selected && (
              <Dialog
                dialog={{ title: selected.title, body: "선택한 수업 정보" }}
                onClose={() => onSelect(null)}
              >
                {selectionCard}
                {compactRoster}
              </Dialog>
            )
          ) : view === "calendar" && !editing && !selected ? null : (
            <aside
              className="timetable-preview"
              aria-label="선택한 수업 요약"
              aria-live="polite"
            >
              {selectionCard}
            </aside>
          )}
        </div>
      )}
      {reservationDialog && (
        <Dialog
          dialog={reservationDialog}
          onClose={() => setReservationDialog(null)}
          onConfirm={() => {
            const selectedLesson = selected;
            if (!selectedLesson) return;
            void reserve
              .mutateAsync({ data: { lessonId: selectedLesson.id } })
              .then(async () => {
                await client.invalidateQueries();
                toast.success("수업 신청이 완료되었습니다.");
              })
              .catch((error) =>
                toast.error(error instanceof Error ? error.message : "수업 신청에 실패했습니다."),
              );
          }}
        />
      )}
      {groupDialog && (
        <Dialog
          dialog={{
            title: `${groupDialog.date} 겹치는 수업 ${groupDialog.lessons.length}개`,
            body: "수업을 선택하면 상세 정보를 확인할 수 있습니다.",
          }}
          onClose={() => setGroupDialog(null)}
        >
          <div className="timetable-group-list">
            {groupDialog.lessons.map((lesson) => (
              <Button
                key={lesson.id}
                variant="outline"
                className="timetable-group-lesson"
                onClick={() => {
                  onSelect(lesson.id);
                  setGroupDialog(null);
                }}
              >
                <strong>
                  {timeInSeoul(lesson.startAt)}–{timeInSeoul(lesson.endAt)} {lesson.title}
                </strong>
                <span>
                  {lesson.instructor.name} {lesson.room.name} 예약 {lesson.reservedCount}/
                  {lesson.capacity}
                </span>
                {showZone && <CardioSlot zone={zone} startAt={lesson.startAt} />}
              </Button>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
}
