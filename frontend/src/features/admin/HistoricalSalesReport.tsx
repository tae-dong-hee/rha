import { useState } from "react";
import { useGetHistoricalSalesSummary, type HistoricalSalesMonth } from "@/api/generated/api";
import { MenuEmpty, MenuPanel } from "@/components/layout/MenuPanel";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/Dialog";
import { QueryState, money } from "./AdminUI";
import { HistoricalSales } from "./HistoricalLedger";
import { salesByYear, salesTotals } from "./salesSummary";

const monthLabel = (key: string) => Number(key.slice(5)) + "월";
const monthNet = (row: HistoricalSalesMonth) => row.paymentTotal + row.refundTotal;

export function HistoricalSalesReport() {
  const query = useGetHistoricalSalesSummary();
  const months = query.data?.months ?? [];
  return (
    <QueryState query={query}>
      {months.length ? (
        <Report months={months} />
      ) : (
        <MenuEmpty
          title="등록된 엑셀 매출이 없습니다"
          description="새로 기록한 결제는 이용권 결제 탭에서 확인하세요."
        />
      )}
    </QueryState>
  );
}

function Report({ months }: { months: HistoricalSalesMonth[] }) {
  const [selectedYear, setSelectedYear] = useState("");
  const [detail, setDetail] = useState<string | null>(null);
  const years = salesByYear(months);
  const active = years.find((item) => item.year === selectedYear) ?? years[0];
  const total = salesTotals(months);
  const peak = Math.max(1, ...active.entries.map((item) => Math.abs(monthNet(item))));
  return (
    <div className="admin-stats-layout sales-overview">
      <MenuPanel className="sales-total">
        <div className="grid gap-3">
          <div className="grid gap-1">
            <span className="admin-stat-label">환불 차감 후 누적 매출</span>
            <strong className="admin-stat-value">{money(total.net)}</strong>
            <span className="admin-stat-note">
              {months[months.length - 1].sourceMonth} ~ {months[0].sourceMonth} / {months.length}
              개월 / {total.rows.toLocaleString("ko-KR")}건
            </span>
          </div>
          <dl className="grid gap-2 tabular-nums">
            <div className="flex flex-wrap justify-between gap-1">
              <dt>결제금액</dt>
              <dd>{money(total.paid)}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-1">
              <dt>환불지급액</dt>
              <dd>{money(Math.abs(total.refunds))}</dd>
            </div>
          </dl>
        </div>
        <p className="admin-stats-footnote mt-3 border-t pt-3">
          결제금액에 ‘미수금’ 분류 {money(total.receivables)}이 포함됩니다. 환불은 지급액이 적힌
          건만 반영합니다.
        </p>
      </MenuPanel>
      <section
        aria-label="연도별 매출"
        className="grid content-start gap-2"
      >
        <h2 className="font-semibold">연도별 매출</h2>
        <div className="grid gap-2">
          {years.map(({ year, entries, net }) => (
            <Button
              key={year}
              className="report-choice report-year"
              aria-pressed={active.year === year}
              variant={active.year === year ? "secondary" : "outline"}
              onClick={() => setSelectedYear(year)}
            >
              <span>
                {year}년{" "}
                <span className="text-xs text-muted-foreground">({entries.length}개월)</span>
              </span>
              <strong className="tabular-nums">{money(net)}</strong>
            </Button>
          ))}
        </div>
      </section>
      <section
        className="sales-comparison grid content-start gap-2"
        aria-label="월별 매출"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <h2 className="font-semibold">{active.year}년 월별 매출</h2>
          <span className="admin-stat-note">월을 누르면 판매내역이 열립니다.</span>
        </div>
        <MenuPanel className="sales-months">
          {active.entries.map((entry) => {
            const net = monthNet(entry);
            return (
              <Button
                key={entry.sourceMonth}
                variant="ghost"
                className="sales-month"
                onClick={() => setDetail(entry.sourceMonth)}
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
        </MenuPanel>
      </section>
      {detail && (
        <Dialog
          dialog={{
            title: detail.slice(0, 4) + "년 " + monthLabel(detail) + " 판매내역",
            body: "월별 결제금액과 환불지급액",
          }}
          onClose={() => setDetail(null)}
        >
          <HistoricalSales sourceMonth={detail} />
        </Dialog>
      )}
    </div>
  );
}
