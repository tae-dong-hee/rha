import { useEffect, useState } from "react";
import type { Lesson } from "@/api/generated/api";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/Dialog";
import { fallbackInstructorColor } from "@/features/instructor/colors";
import { LessonSelectionCard } from "./LessonSelectionCard";
import { WeekDateHeading } from "./WeekToolbarControls";
import { MemberDaySchedule } from "./MemberDaySchedule";
import { shiftDate } from "./model";

export function isSchedulePreviewLink() {
  return new URLSearchParams(window.location.search).get("schedulePreview") === "1";
}

const examples = [
  { name: "유진", title: "리포머 밸런스", room: "리포머룸", hour: 16 },
  { name: "지안", title: "체어 코어", room: "체어룸", hour: 16 },
  { name: "서현", title: "전신 스트레칭", room: "매트룸", hour: 18 },
];

export function SchedulePreview({ start, today, onClose }: {
  start: string;
  today: string;
  onClose: () => void;
}) {
  const [date, setDate] = useState(today);
  const [selected, setSelected] = useState<Lesson>();
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("schedulePreview");
    window.history.replaceState(window.history.state, "", url);
    const timer = window.setTimeout(onClose, 10 * 60_000);
    return () => window.clearTimeout(timer);
  }, [onClose]);

  const lessons: Lesson[] = Array.from({ length: 7 }, (_, day) =>
    examples.map((example, i) => {
      const hour = String(example.hour + day % 2);
      const prefix = shiftDate(start, day) + "T" + hour;
      return {
        id: -(1 + day * examples.length + i), title: example.title,
        instructor: { id: i + 1, name: example.name }, room: { id: i + 1, name: example.room },
        lessonType: { id: 1, name: "그룹 수업", code: "GROUP" },
        startAt: prefix + ":00:00+09:00", endAt: prefix + ":50:00+09:00",
        createdAt: start + "T00:00:00+09:00", status: "PUBLISHED" as const,
        capacity: 6, reservedCount: 2 + i,
      };
    })
  ).flat();
  const colors = Object.fromEntries(examples.map((_, i) => [i + 1, fallbackInstructorColor(i + 1)]));
  return (
    <section className="menu-page timetable-page" data-studio="true">
      <WeekDateHeading start={start} />
      <div className="schedule-preview-notice">
        <p><strong>디자인 미리보기</strong>　예시 수업을 10분간 표시합니다.</p>
        <Button size="sm" variant="outline" onClick={onClose}>미리보기 종료</Button>
      </div>
      <MemberDaySchedule start={start} today={today} lessons={lessons} colors={colors}
        onSelect={id => setSelected(lessons.find(lesson => lesson.id === id))}
        date={date} onChangeDay={day => { setDate(day); setSelected(undefined); }} />
      {selected && (
        <Dialog dialog={{ title: "예시 수업 상세", body: selected.title }} onClose={() => setSelected(undefined)}>
          <LessonSelectionCard lesson={selected} />
        </Dialog>
      )}
    </section>
  );
}
