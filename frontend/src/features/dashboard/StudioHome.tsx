import type { ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { currentTime } from "@/api/runtime";
import { Button } from "@/components/ui/button";
import { seoulDate } from "./model";
import "./studio-home.css";

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
  weekday: "long",
});

export function StudioHomeHeading({ title, children }: { title: string; children?: ReactNode }) {
  const now = currentTime();
  return (
    <header className="studio-home-heading">
      <div>
        <time dateTime={seoulDate(now)}>{dateFormat.format(new Date(now))}</time>
        <h1>{title}</h1>
        {children}
      </div>
    </header>
  );
}

type MetricProps = {
  icon: LucideIcon;
  label: string;
  value: string;
  onClick: () => void;
  children?: ReactNode;
};

export function HomeMetric({ icon: Icon, label, value, onClick, children }: MetricProps) {
  return (
    <Button
      variant="ghost"
      className="home-metric"
      onClick={onClick}
    >
      <span className="home-metric-icon">
        <Icon
          aria-hidden="true"
          strokeWidth={1.7}
        />
      </span>
      <span className="home-metric-label">{label}</span>
      <span className="home-metric-value">
        <strong>{value}</strong>
        {children}
      </span>
      <ChevronRight
        className="home-metric-arrow"
        aria-hidden="true"
      />
    </Button>
  );
}
