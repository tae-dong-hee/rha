import { test } from "node:test";
import assert from "node:assert/strict";
import { salesByYear, salesTotals } from "../src/features/admin/salesSummary.ts";

const months = [
  {
    sourceMonth: "2026-03",
    rowCount: 5,
    paymentTotal: 600000,
    refundTotal: -200000,
    receivablePaymentTotal: 50000,
  },
  {
    sourceMonth: "2026-01",
    rowCount: 1,
    paymentTotal: 0,
    refundTotal: -35000,
    receivablePaymentTotal: 0,
  },
  {
    sourceMonth: "2025-12",
    rowCount: 2,
    paymentTotal: 400000,
    refundTotal: 0,
    receivablePaymentTotal: 0,
  },
];

test("미수금은 결제액에 이미 포함되고 환불은 원본 부호로 한 번만 반영한다", () => {
  assert.deepEqual(salesTotals(months), {
    paid: 1000000,
    refunds: -235000,
    rows: 8,
    receivables: 50000,
    net: 765000,
  });
  assert.equal(salesTotals([]).net, 0);
});

test("환불만 있는 월도 포함하고 자료가 없는 달은 만들지 않는다", () => {
  const years = salesByYear(months);
  assert.deepEqual(
    years.map(({ year, rows, net, entries }) => [year, rows, net, entries.length]),
    [
      ["2026", 6, 365000, 2],
      ["2025", 2, 400000, 1],
    ],
  );
  assert.equal(salesTotals([years[0].entries[1]]).net, -35000);
  assert.deepEqual(salesByYear([]), []);
});

test("연도별 차액은 전년 합계와 비교하고 이전 연도가 빠지면 생략한다", () => {
  const sample = (year, paymentTotal) => ({
    ...months[0],
    sourceMonth: year + "-03",
    paymentTotal,
    refundTotal: 0,
  });
  const years = salesByYear([
    sample(2026, 100),
    sample(2025, 150),
    sample(2024, 120),
    sample(2023, 120),
    sample(2021, 10),
  ]);
  assert.deepEqual(
    years.map((year) => year.difference),
    [-50, 30, 0, null, null],
  );
  assert.equal(salesByYear(months)[0].period, "2개월");
});
