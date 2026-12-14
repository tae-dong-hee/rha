import { test } from "node:test";
import assert from "node:assert/strict";
import { salesTrend, changePercent, placeAmounts } from "../src/features/admin/salesTrend.ts";

const month = (sourceMonth, paymentTotal, refundTotal = 0) => ({
  sourceMonth,
  paymentTotal,
  refundTotal,
});

test("월순으로 배치하고 누락된 달은 선으로 연결하거나 평균에 넣지 않는다", () => {
  const rows = [month("2025-05", 100), month("2025-03", 80), month("2025-02", 30)];
  const result = salesTrend(rows);
  assert.deepEqual(
    result.points.map((p) => p.month),
    [2, 3, 5],
  );
  assert.equal(result.slots, 4);
  assert.equal(result.average, 70);
  assert.equal(result.peak.month, 5);
  assert.equal(result.line.match(/M/g).length, 2);
  assert.equal(result.area.match(/Z/g).length, 2);
  assert.equal(rows[0].sourceMonth, "2025-05");
});

test("환불로 매출이 음수인 달과 0원, 단일 자료에서 기준선과 눈금이 유효하다", () => {
  for (const rows of [
    [month("2025-07", 0)],
    [month("2025-06", 0, -60000)],
    [month("2025-03", 100000), month("2025-02", 0, -150000)],
  ]) {
    const { ticks, points, line, area } = salesTrend(rows);
    const zero = ticks.find((t) => t.value === 0);
    assert.ok(zero);
    assert.doesNotMatch(line + area, /NaN|Infinity/);
    for (const p of points) {
      assert.ok(p.y >= 0 && p.y <= 100);
      assert.equal(Math.sign(zero.y - p.y), Math.sign(p.value));
    }
  }
});

test("전월 금액이 양수인 경우만 증감률을 표시한다", () => {
  assert.equal(changePercent(1050, 1000), 5);
  assert.equal(changePercent(1200, 1800), -33.3);
  assert.equal(changePercent(-300, 1000), -130);
  assert.equal(changePercent(200, 0), null);
  assert.equal(changePercent(200), null);
  assert.equal(changePercent(200, -200), null);
});

test("비슷한 금액이 이어지더라도 월별 금액이 겹치지 않는다", () => {
  for (const [width, labelWidth] of [
    [540, 84],
    [250, 34],
  ]) {
    const labels = Array.from({ length: 12 }, (_, i) => ({
      x: ((i + 0.5) * width) / 12,
      y: 80,
      width: labelWidth,
      height: 18,
    }));
    const placed = placeAmounts(labels, width, 165);
    for (const [i, a] of placed.entries()) {
      assert.ok(a.x >= a.width / 2 && a.x <= width - a.width / 2);
      assert.ok(
        placed
          .slice(0, i)
          .every((b) => Math.abs(b.x - a.x) >= a.width || Math.abs(b.y - a.y) >= a.height),
      );
    }
  }
});
