import { useEffect, useState, type ReactNode } from "react";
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

const artwork = [
  "reformer", "barrel", "mat", "chair", "roller", "spine",
  "treadmill", "cadillac", "tower", "combo", "stairs", "elliptical",
];
const lastArtKey = "studio-home-art";

function chooseArtwork() {
  let previous: string | null = null;
  try {
    previous = sessionStorage.getItem(lastArtKey);
  } catch {
    // Storage can be blocked in private browsing.
  }
  const choices = artwork.filter((name) => name !== previous);
  return choices[Math.floor(Math.random() * choices.length)];
}

export function StudioHomeHeading({ title, children }: { title: string; children?: ReactNode }) {
  const now = currentTime();
  const [art] = useState(chooseArtwork);
  useEffect(() => {
    try {
      sessionStorage.setItem(lastArtKey, art);
    } catch {
      // The illustration still works without remembering the last visit.
    }
  }, [art]);

  return (
    <header className="studio-home-heading">
      <div>
        <time dateTime={seoulDate(now)}>{dateFormat.format(new Date(now))}</time>
        <h1>{title}</h1>
        {children}
      </div>
      <img src={`/studio/home-1/${art}.png`} width={720} height={240} alt="" />
    </header>
  );
}

type MetricProps = {
  icon: LucideIcon;
  label: string;
  value: string;
  low?: boolean;
  onClick: () => void;
  children?: ReactNode;
};

export function HomeMetric({ icon: Icon, label, value, low, onClick, children }: MetricProps) {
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
        <strong data-pass-low={low}>{value}</strong>
        {children}
      </span>
      <ChevronRight
        className="home-metric-arrow"
        aria-hidden="true"
      />
    </Button>
  );
}
