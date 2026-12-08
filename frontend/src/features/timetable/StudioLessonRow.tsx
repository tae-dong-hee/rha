import { ChevronRight } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { timeInSeoul } from "./model";

type Props = {
  title: string;
  startAt: string;
  endAt: string;
  instructor: string;
  room: string;
  color: string;
  dateLabel?: string;
  action?: string;
  children: ReactNode;
  onClick: () => void;
};

export function StudioLessonRow({ title, startAt, endAt, instructor, room, color, dateLabel, action, children, onClick }: Props) {
  return (
    <button type="button" className="studio-lesson" onClick={onClick}>
      <span className="studio-time">
        {dateLabel && <small>{dateLabel}</small>}
        <b>{timeInSeoul(startAt)}</b><small>{timeInSeoul(endAt)}</small>
      </span>
      <span className="studio-lesson-copy" style={{ "--teacher-ink": color } as CSSProperties}>
        <strong>{title}</strong>
        <span>{instructor} 강사 <i aria-hidden="true">/</i> {room}</span>
        <small>{children}</small>
      </span>
      <span className="studio-row-action">{action && <span>{action}</span>}<ChevronRight size={16} aria-hidden /></span>
    </button>
  );
}
