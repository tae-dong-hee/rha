import type { HistoricalSalesMonth } from "@/api/generated/api";

export const monthLabel = (key: string) => Number(key.slice(5)) + "월";
export const monthNet = (row: HistoricalSalesMonth) => row.paymentTotal + row.refundTotal;

type Point = { month: number; x: number; y: number };

// Keep consecutive months smooth without inventing peaks or interpolating missing files.
function paths(points: Point[], baseline: number) {
  let line = "",
    area = "",
    start = 0;
  for (const [i, point] of points.entries()) {
    const prev = points[i - 1],
      next = points[i + 1];
    const continuous = prev && point.month === prev.month + 1;
    if (!continuous) start = point.x;
    const dx = continuous ? (point.x - prev.x) / 3 : 0;
    const segment = continuous
      ? [
          "C",
          prev.x + dx,
          prev.y + tangent(points, i - 1),
          point.x - dx,
          point.y - tangent(points, i),
          point.x,
          point.y,
        ].join(" ")
      : "M " + point.x + " " + point.y;
    line += segment;
    area += segment;
    if (!next || next.month !== point.month + 1) {
      area += " L " + point.x + " " + baseline + " H " + start + " Z";
    }
  }
  return { line, area };
}

function tangent(points: Point[], index: number) {
  const before = points[index - 1],
    current = points[index],
    after = points[index + 1];
  if (!before || !after || after.month - before.month !== 2) return 0;
  const left = current.y - before.y,
    right = after.y - current.y;
  return left * right > 0 ? (2 * left * right) / (3 * (left + right)) : 0;
}

export function salesTrend(entries: HistoricalSalesMonth[]) {
  const rows = [...entries].reverse();
  const values = rows.map(monthNet);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const rough = Math.max(1, (high - low) / 5);
  const factor = 10 ** Math.floor(Math.log10(rough));
  const step = Math.ceil([1, 2, 2.5, 5, 10].find((x) => x * factor >= rough)! * factor);
  const min = Math.floor(low / step) * step;
  const max = high || low ? Math.ceil(high / step) * step : 4;
  const y = (amount: number) => (100 * (max - amount)) / (max - min);
  const ticks = Array.from({ length: (max - min) / step + 1 }, (_, i) => {
    const value = max - step * i;
    return { value, y: y(value) };
  });
  const first = Number(rows[0].sourceMonth.slice(5));
  const slots = Number(rows[rows.length - 1].sourceMonth.slice(5)) - first + 1;
  const points = rows.map((entry, i) => {
    const month = Number(entry.sourceMonth.slice(5));
    return {
      entry,
      month,
      value: values[i],
      x: ((month - first + 0.5) * 100) / slots,
      y: y(values[i]),
    };
  });
  const average = values.reduce((sum, v) => sum + v, 0) / values.length;
  const peak = points.reduce((best, p) => (p.value >= best.value ? p : best));
  return {
    ...paths(points, y(0)),
    ticks,
    points,
    slots,
    peak,
    average,
    averageY: y(average),
    unit: step >= 10000 ? 10000 : 1,
  };
}

export function changePercent(value: number, previous?: number) {
  if (previous == null || previous <= 0) return null;
  return Math.round(((value - previous) * 1000) / previous) / 10;
}
