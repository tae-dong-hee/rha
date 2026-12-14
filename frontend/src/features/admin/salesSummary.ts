import type { HistoricalSalesMonth } from "@/api/generated/api";

export function salesTotals(months: HistoricalSalesMonth[]) {
  let paid = 0,
    refunds = 0,
    rows = 0,
    receivables = 0;
  for (const month of months) {
    paid += month.paymentTotal;
    refunds += month.refundTotal;
    rows += month.rowCount;
    receivables += month.receivablePaymentTotal;
  }
  // Refund payouts already carry the sign recorded in the spreadsheet.
  return { paid, refunds, rows, receivables, net: paid + refunds };
}

export function salesByYear(months: HistoricalSalesMonth[]) {
  const years = new Map<string, HistoricalSalesMonth[]>();
  for (const month of months) {
    const year = month.sourceMonth.slice(0, 4);
    if (!years.has(year)) years.set(year, []);
    years.get(year)!.push(month);
  }
  return Array.from(years, ([year, entries]) => ({
    year,
    entries,
    ...salesTotals(entries),
  }));
}
