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
        <div className="sales-summary-title">
          <span>환불 차감 후 누적 매출</span>
          <Button
            variant="ghost"
            className="sales-toggle-totals"
            aria-haspopup="dialog"
            onClick={() => setShowTotals(true)}
          >
            집계 기준
          </Button>
        </div>
        <strong className="sales-summary-value">{money(total.net)}</strong>
        <div className="sales-summary-period">
          {months[months.length - 1].sourceMonth.replace("-", ".")} –{" "}
          {months[0].sourceMonth.replace("-", ".")}
          <span>{months.length}개월</span>
          <span>{total.rows.toLocaleString("ko-KR")}건</span>
        </div>
      </MenuPanel>
      {showTotals && (
        <Dialog
          dialog={{ title: "누적 매출 집계 기준", body: "엑셀에 기재된 결제금액과 환불지급액" }}
          onClose={() => setShowTotals(false)}
        >
          <dl className="grid gap-3 tabular-nums">
            <div className="flex flex-wrap justify-between gap-1">
              <dt>결제금액</dt>
              <dd>{money(total.paid)}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-1">
              <dt>환불지급액</dt>
              <dd>{money(Math.abs(total.refunds))}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-1 border-t pt-3 font-semibold">
              <dt>매출 합계</dt>
              <dd>{money(total.net)}</dd>
            </div>
          </dl>
          <p className="admin-stats-footnote mt-3">
            결제금액에 ‘미수금’ 분류 {money(total.receivables)}이 포함됩니다. 환불은 지급액이 적힌
            건만 반영합니다.
          </p>
          <p className="admin-stats-footnote mt-3">
            전년 대비 차액은 각 연도에 등록된 기간의 매출 합계를 비교합니다. 집계 기간이 다를 수
            있습니다.
          </p>
        </Dialog>
      )}
      <MenuPanel className="sales-years">
        <div className="sales-year-heading">
          <h2 className="font-semibold">연도별 매출</h2>
          <span>매출 합계</span>
        </div>
        <div className="sales-year-list">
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
              variant="ghost"
              onClick={() => setSelectedYear(year)}
            >
              <span className="sales-year-label">
                {year}년 <span className="text-xs text-muted-foreground">{period}</span>
              </span>
              <span className="sales-year-values">
                <strong>{money(net)}</strong>
                <span className="sales-year-caption">
                  {difference === null ? "전년 자료 없음" : "전년 대비 차액"}
                  <span
                    className="sales-difference"
                    data-direction={Math.sign(difference ?? 0)}
                  >
                    {difference === null ? "" : (difference > 0 ? "+" : "") + money(difference)}
                  </span>
                </span>
              </span>
            </Button>
          ))}
        </div>
      </MenuPanel>
      <MenuPanel className="sales-comparison">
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
            <div className="sales-chart-panel">
              <SalesTrendChart
                key={active.year}
                entries={active.entries}
                priorDecember={months.find(
                  (month) => month.sourceMonth === Number(active.year) - 1 + "-12",
                )}
                onOpen={setDetail}
              />
            </div>
          </TabsContent>
          <TabsContent value="list">
            <SalesMonthList
              entries={active.entries}
              onOpen={setDetail}
            />
          </TabsContent>
        </Tabs>
      </MenuPanel>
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
