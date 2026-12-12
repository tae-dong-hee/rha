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
    <button type="button" className="studio-lesson instructor-tone" style={{ "--instructor-color": color } as CSSProperties} onClick={onClick}>
      <span className="studio-time">
        {dateLabel && <small>{dateLabel}</small>}
        <b>{timeInSeoul(startAt)}</b><small>{timeInSeoul(endAt)}</small>
      </span>
      <span className="studio-lesson-copy">
        <strong>{title}</strong>
        <span className="studio-lesson-location"><span className="studio-teacher-name">{instructor} 강사</span><span>{room}</span></span>
        <small className="studio-lesson-facts">{children}</small>
      </span>
      <span className="studio-row-action">{action && <span>{action}</span>}<ChevronRight size={16} aria-hidden /></span>
    </button>
  );
}
