import { useId, useState } from "react";
import type { HistoricalSalesMonth } from "@/api/generated/api";
import { Button } from "@/components/ui/button";
import { money } from "./AdminUI";
import { changePercent, monthLabel, monthNet, salesTrend } from "./salesTrend";
import "./sales-trend.css";

type ChartProps = {
  entries: HistoricalSalesMonth[];
  onOpen: (month: string) => void;
};

export function YearSparkline({ entries }: Pick<ChartProps, "entries">) {
  if (entries.length < 2) return null;
  const { line } = salesTrend(entries);
  return (
    <svg
      className="sales-spark"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        vectorEffect="non-scaling-stroke"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SalesTrendChart({
  entries,
  onOpen,
  priorDecember,
}: ChartProps & { priorDecember?: HistoricalSalesMonth }) {
  const [selected, setSelected] = useState(entries[0].sourceMonth);
  const gradient = useId();
  const { points, line, area, slots, ticks, unit, average, averageY, peak } = salesTrend(entries);
  const active = points.find((p) => p.entry.sourceMonth === selected) ?? points[points.length - 1];
  const previous =
    active.month === 1 ? priorDecember : points.find((p) => p.month === active.month - 1)?.entry;
  const change = changePercent(active.value, previous && monthNet(previous));
  return (
    <div className="sales-trend">
      <div className="sales-readout">
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold">{active.month}월 매출</span>
            {change !== null && (
              <span
                className="sales-change"
                data-direction={Math.sign(change)}
              >
                전월 대비 {change > 0 ? "+" : ""}
                {change.toLocaleString("ko-KR", { minimumFractionDigits: 1 })}%
              </span>
            )}
          </div>
          <strong className="admin-stat-value">{money(active.value)}</strong>
        </div>
        <Button
          variant="outline"
          onClick={() => onOpen(active.entry.sourceMonth)}
          aria-haspopup="dialog"
        >
          {active.entry.rowCount}건 보기
        </Button>
      </div>
      <div
        className="sales-plot"
        role="group"
        aria-label="월별 매출 추이와 판매내역"
      >
        <span
          className="sales-axis-unit"
          aria-hidden="true"
        >
          {unit === 10000 ? "만원" : "원"}
        </span>
        {ticks.map((tick) => (
          <div
            key={tick.value}
            aria-hidden="true"
            className="sales-grid-line"
            data-zero={tick.value === 0}
            style={{ top: tick.y + "%" }}
          >
            <span>{(tick.value / unit).toLocaleString("ko-KR")}</span>
          </div>
        ))}
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="sales-curve"
        >
          <defs>
            <linearGradient
              id={gradient}
              x1="0"
              x2="0"
              y1="0"
              y2="1"
              gradientUnits="objectBoundingBox"
            >
              <stop
                offset="0%"
                stopColor="var(--chart-2)"
                stopOpacity=".54"
              />
              <stop
                offset="100%"
                stopColor="var(--chart-2)"
                stopOpacity=".04"
              />
            </linearGradient>
          </defs>
          <path
            d={area}
            fill={"url(#" + gradient + ")"}
          />
          <path
            d={line}
            fill="none"
            stroke="var(--chart-1)"
            vectorEffect="non-scaling-stroke"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {points.length > 1 && (
          <span
            className="sales-average-line"
            style={{ top: averageY + "%" }}
            aria-hidden="true"
          />
        )}
        {points.map((p) => (
          <Button
            variant="ghost"
            className="sales-point"
            key={p.month}
            aria-label={p.month + "월 " + money(p.value) + " " + p.entry.rowCount + "건"}
            aria-haspopup="dialog"
            aria-current={p.month === active.month ? "true" : undefined}
            style={{ left: p.x - 50 / slots + "%", width: 100 / slots + "%" }}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") setSelected(p.entry.sourceMonth);
            }}
            onFocus={() => setSelected(p.entry.sourceMonth)}
            onClick={() => onOpen(p.entry.sourceMonth)}
            onKeyDown={(event) => {
              const target =
                event.key === "ArrowRight"
                  ? event.currentTarget.nextElementSibling
                  : event.key === "ArrowLeft"
                    ? event.currentTarget.previousElementSibling
                    : null;
              if (target instanceof HTMLButtonElement) {
                event.preventDefault();
                target.focus();
              }
            }}
          >
            <span
              className="sales-marker"
              style={{ top: p.y + "%" }}
            />
            <span className="sales-month-label">
              {p.month}
              <span>월</span>
            </span>
          </Button>
        ))}
      </div>
      <dl className="sales-trend-footer">
        <div>
          <dt>
            <span className="sales-average-key" />
            월평균
          </dt>
          <dd>{money(Math.round(average))}</dd>
        </div>
        <div>
          <dt>최고 매출 {peak.month}월</dt>
          <dd>{money(peak.value)}</dd>
        </div>
      </dl>
    </div>
  );
}

export function SalesMonthList({ entries, onOpen }: ChartProps) {
  const peak = Math.max(1, ...entries.map((entry) => Math.abs(monthNet(entry))));
  return (
    <div className="sales-months">
      {entries.map((entry) => {
        const net = monthNet(entry);
        return (
          <Button
            key={entry.sourceMonth}
            variant="ghost"
            className="sales-month"
            onClick={() => onOpen(entry.sourceMonth)}
            aria-haspopup="dialog"
          >
            <span>{monthLabel(entry.sourceMonth)}</span>
            <span
              aria-hidden="true"
              className="h-2 overflow-hidden rounded-full bg-muted"
            >
              <span
                className={net < 0 ? "block h-full bg-destructive" : "block h-full bg-primary"}
                style={{ width: (Math.abs(net) / peak) * 100 + "%" }}
              />
            </span>
            <strong className="text-right">{money(net)}</strong>
            <span className="text-right text-xs text-muted-foreground">{entry.rowCount}건</span>
          </Button>
        );
      })}
    </div>
  );
}
