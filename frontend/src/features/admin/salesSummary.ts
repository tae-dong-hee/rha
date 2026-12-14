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
  return Array.from(years, ([year, entries]) => {
    const totals = salesTotals(entries);
    const previous = years.get(String(Number(year) - 1));
    const end = Number(entries[0].sourceMonth.slice(5));
    const start = Number(entries[entries.length - 1].sourceMonth.slice(5));
    const period =
      entries.length === 1
        ? start + "월"
        : end - start + 1 === entries.length
          ? start + "~" + end + "월"
          : entries.length + "개월";
    return {
      year,
      entries,
      ...totals,
      period,
      difference: previous ? totals.net - salesTotals(previous).net : null,
    };
  });
}
