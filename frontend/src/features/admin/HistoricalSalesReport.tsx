import { useState } from "react";
import { useGetHistoricalSalesSummary, type HistoricalSalesMonth } from "@/api/generated/api";
import { MenuEmpty, MenuPanel } from "@/components/layout/MenuPanel";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/Dialog";
import { QueryState, money } from "./AdminUI";
import { HistoricalSales } from "./HistoricalLedger";
import { salesByYear, salesTotals } from "./salesSummary";

import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { SalesTrendChart, SalesMonthList } from "./SalesTrendChart";
import { monthLabel } from "./salesTrend";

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
  const [showTotals, setShowTotals] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const years = salesByYear(months);
  const active = years.find((item) => item.year === selectedYear) ?? years[0];
  const total = salesTotals(months);
  return (
    <div className="admin-stats-layout sales-overview">
      <MenuPanel className="sales-total">
        <div className="grid gap-3">
          <div className="sales-total-heading grid gap-1">
            <span className="admin-stat-label">환불 차감 후 누적 매출</span>
            <strong className="admin-stat-value">{money(total.net)}</strong>
            <Button
              variant="outline"
              className="sales-toggle-totals"
              aria-expanded={showTotals}
              aria-controls="sales-totals"
              onClick={() => setShowTotals(!showTotals)}
            >
              {showTotals ? "접기" : "집계 기준"}
            </Button>
            <span className="admin-stat-note">
              {months[months.length - 1].sourceMonth} ~ {months[0].sourceMonth} / {months.length}
              개월 / {total.rows.toLocaleString("ko-KR")}건
            </span>
          </div>
          <div
            id="sales-totals"
            data-expanded={showTotals}
          >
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
            <p className="admin-stats-footnote mt-3 border-t pt-3">
              결제금액에 ‘미수금’ 분류 {money(total.receivables)}이 포함됩니다. 환불은 지급액이 적힌
              건만 반영합니다.
            </p>
          </div>
        </div>
      </MenuPanel>
      <section
        aria-label="연도별 매출"
        className="sales-years grid content-start gap-2"
      >
        <div className="sales-year-heading">
          <h2 className="font-semibold">
            연도<span>별 매출</span>
          </h2>
          <span>매출 합계</span>
          <span>전년 대비 차액</span>
        </div>
        <div className="sales-year-list grid gap-2">
          {years.map(({ year, period, difference, net }) => (
            <Button
              key={year}
              className="report-choice report-year"
              aria-label={
                year +
                "년 " +
                period +
                " 매출 " +
                money(net) +
                (difference === null
                  ? " 전년도 자료 없음"
                  : " 전년 대비 차액 " + (difference > 0 ? "+" : "") + money(difference))
              }
              aria-pressed={active.year === year}
              variant={active.year === year ? "secondary" : "outline"}
              onClick={() => setSelectedYear(year)}
            >
              <span className="sales-year-label">
                {year}년 <span className="text-xs text-muted-foreground">{period}</span>
              </span>
              <strong className="tabular-nums">{money(net)}</strong>
              <span
                className="sales-difference"
                data-direction={Math.sign(difference ?? 0)}
              >
                {difference === null ? "—" : (difference > 0 ? "+" : "") + money(difference)}
              </span>
            </Button>
          ))}
        </div>
      </section>
      <section
        className="sales-comparison grid content-start gap-2"
        aria-label="월별 매출"
      >
        <Tabs
          defaultValue="chart"
          className="sales-presentation"
        >
          <div className="flex flex-wrap items-center justify-between gap-1">
            <div>
              <h2 className="font-semibold">{active.year}년 월별 매출</h2>
            </div>
            <TabsList aria-label="월별 매출 보기 방식">
              <TabsTrigger value="chart">그래프</TabsTrigger>
              <TabsTrigger value="list">목록</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="chart">
            <MenuPanel className="sales-chart-panel">
              <SalesTrendChart
                key={active.year}
                entries={active.entries}
                priorDecember={months.find(
                  (month) => month.sourceMonth === Number(active.year) - 1 + "-12",
                )}
                onOpen={setDetail}
              />
            </MenuPanel>
          </TabsContent>
          <TabsContent value="list">
            <MenuPanel>
              <SalesMonthList
                entries={active.entries}
                onOpen={setDetail}
              />
            </MenuPanel>
          </TabsContent>
        </Tabs>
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
