import { useAllMembers, useAllPayments, useAllPasses } from "./queries";
import * as api from "@/api/generated/api";
import { MenuPanel } from "@/components/layout/MenuPanel";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { directoryLabels } from "./MemberDirectory";
import { HistoricalSalesReport } from "./HistoricalSalesReport";
import { AdminPage, QueryState, money } from "./AdminUI";

const seoulMonth = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
const shiftMonth = (month: string, offset: number) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
};
const monthEnd = (month: string) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
};
const localStart = (month: string) => new Date(`${month}-01T00:00:00+09:00`).toISOString();
const count = (query: { data?: { pageInfo: { totalElements: number } } }) =>
  query.data?.pageInfo.totalElements;
const sales = (query: { data?: api.PassPaymentPageResponse }) =>
  query.data && query.data.pageInfo.totalPages <= 1
    ? query.data.content
        .filter((payment) => !payment.refunded)
        .reduce((sum, payment) => sum + payment.amount, 0)
    : undefined;
/** 환불일이 그 달인 이용권의 환불 금액 합계. 매출은 결제한 달이 아니라 환불한 달에서 뺀다. */
const refunds = (query: { data?: api.PassPageResponse }, month: string) =>
  query.data && query.data.pageInfo.totalPages <= 1
    ? query.data.content
        .filter((pass) => pass.refundedAt?.startsWith(month))
        .reduce((sum, pass) => sum + pass.refundedAmount, 0)
    : undefined;
const net = (paid?: number, refunded?: number) =>
  paid === undefined || refunded === undefined ? undefined : paid - refunded;
const number = (value: number) => value.toLocaleString("ko-KR");

type Bar = { label: string; value?: number; tone: 1 | 2 | 3 | 4 };

function StatisticCard({
  title,
  value,
  note,
  featured = false,
}: {
  title: string;
  value: string | number;
  note: string;
  featured?: boolean;
}) {
  return (
    <MenuPanel className="admin-stat-card">
      <div
        className="admin-stat-card-content"
        data-featured={featured}
      >
        <span className="admin-stat-label">{title}</span>
        <strong className="admin-stat-value">{value}</strong>
        <span className="admin-stat-note">{note}</span>
      </div>
    </MenuPanel>
  );
}

function ComparisonBars({ title, bars }: { title: string; bars: Bar[] }) {
  const max = Math.max(1, ...bars.map((bar) => bar.value ?? 0));
  return (
    <MenuPanel
      title={title}
      className="admin-stats-panel"
    >
      <p className="admin-chart-caption">항목별 건수를 비교합니다.</p>
      <div className="admin-chart">
        {bars.map((bar) => (
          <div
            className="admin-chart-row"
            key={bar.label}
            data-tone={bar.tone}
          >
            <div className="admin-chart-row-heading">
              <span>{bar.label}</span>
              <strong>{bar.value === undefined ? "집계 불가" : `${number(bar.value)}건`}</strong>
            </div>
            <div
              className="admin-chart-track"
              aria-hidden="true"
            >
              <span
                className="admin-chart-bar"
                style={{ width: `${bar.value === undefined ? 0 : (bar.value / max) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </MenuPanel>
  );
}

function ReservationDonut({ bars }: { bars: Bar[] }) {
  const complete = bars.every((bar) => bar.value !== undefined);
  const total = complete ? bars.reduce((sum, bar) => sum + (bar.value ?? 0), 0) : undefined;
  let end = 0;
  const segments = bars.map((bar) => {
    const start = end;
    end += total ? ((bar.value ?? 0) / total) * 100 : 0;
    return `var(--chart-${bar.tone}) ${start}% ${end}%`;
  });
  return (
    <MenuPanel
      title="예약 상태 분포"
      className="admin-stats-panel"
    >
      <p className="admin-chart-caption">이번 달 수업에 연결된 예약의 현재 상태입니다.</p>
      <div className="admin-donut-layout">
        <div
          className="admin-donut"
          style={{
            background: total ? `conic-gradient(${segments.join(", ")})` : "var(--secondary)",
          }}
          aria-hidden="true"
        >
          <div className="admin-donut-center">
            <span>전체 예약</span>
            <strong>{total === undefined ? "—" : number(total)}</strong>
            <span>건</span>
          </div>
        </div>
        <div className="admin-donut-legend">
          {bars.map((bar) => (
            <div
              className="admin-donut-legend-row"
              key={bar.label}
              data-tone={bar.tone}
            >
              <span className="admin-donut-legend-label">
                <span
                  className="admin-donut-swatch"
                  aria-hidden="true"
                />
                {bar.label}
              </span>
              <strong>{bar.value === undefined ? "—" : `${number(bar.value)}건`}</strong>
              <span className="admin-donut-percent">
                {total && bar.value !== undefined
                  ? `${((bar.value / total) * 100).toFixed(1)}%`
                  : "—"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </MenuPanel>
  );
}

function SalesColumns({ bars }: { bars: (Bar & { period: string })[] }) {
  const max = Math.max(1, ...bars.map((bar) => bar.value ?? 0));
  return (
    <MenuPanel
      title="월별 매출 비교"
      className="admin-stats-panel"
    >
      <p className="admin-chart-caption">환불 표시된 결제 기록을 제외한 월별 합계입니다.</p>
      <div className="admin-sales-chart">
        {bars.map((bar) => (
          <div
            className="admin-sales-chart-column"
            key={bar.label}
            data-tone={bar.tone}
          >
            <strong className="admin-sales-chart-value">
              {bar.value === undefined ? "집계 불가" : money(bar.value)}
            </strong>
            <div
              className="admin-sales-chart-track"
              aria-hidden="true"
            >
              <span style={{ height: `${((bar.value ?? 0) / max) * 100}%` }} />
            </div>
            <span className="admin-sales-chart-label">{bar.label}</span>
            <span className="admin-sales-chart-period">{bar.period}</span>
          </div>
        ))}
      </div>
    </MenuPanel>
  );
}

export function StatisticsPage({
  onOpenGroup,
}: {
  onOpenGroup: (group: api.DirectoryGroup) => void;
}) {
  const directory = api.useGetMemberDirectory(
    { group: "UNKNOWN", page: 1, size: 1 },
    {
      query: { refetchInterval: 60_000, refetchOnWindowFocus: true },
    },
  );
  const counts = directory.data?.counts;
  const month = seoulMonth(),
    from = localStart(month),
    to = localStart(shiftMonth(month, 1));
  const members = useAllMembers({ role: "MEMBER", size: 100 });
  const passes = api.useGetPasses({ createdFrom: from, createdTo: to, size: 1 });
  const lessons = api.useGetLessons({ from, to, size: 1 });
  const reserved = api.useGetReservations({
    lessonFrom: from,
    lessonTo: to,
    status: "RESERVED",
    size: 1,
  });
  const canceled = api.useGetReservations({
    lessonFrom: from,
    lessonTo: to,
    status: "CANCELED",
    size: 1,
  });
  const attended = api.useGetReservations({
    lessonFrom: from,
    lessonTo: to,
    status: "ATTENDED",
    size: 1,
  });
  const noShow = api.useGetReservations({
    lessonFrom: from,
    lessonTo: to,
    status: "NO_SHOW",
    size: 1,
  });
  const registered =
    members.data && members.data.pageInfo.totalPages <= 1
      ? members.data.content.filter((member) => member.createdAt >= from && member.createdAt < to)
          .length
      : undefined;
  const passCount = count(passes),
    lessonCount = count(lessons);
  const completed = (count(attended) ?? 0) + (count(noShow) ?? 0);
  const noShowRate =
    completed > 0 ? `${(((count(noShow) ?? 0) / completed) * 100).toFixed(1)}%` : "—";
  const reservationBars: Bar[] = [
    { label: "예약 완료", value: count(reserved), tone: 1 },
    { label: "출석", value: count(attended), tone: 2 },
    { label: "노쇼", value: count(noShow), tone: 3 },
    { label: "취소", value: count(canceled), tone: 4 },
  ];
  const queries = [members, passes, lessons, reserved, canceled, attended, noShow];
  return (
    <AdminPage
      title="운영 통계"
      description="회원 수를 누르면 해당 명단에서 이용권을 입력하거나 수정할 수 있습니다."
    >
      <QueryState query={directory}>
        {counts && (
          <section
            aria-label="회원 현황"
            className="grid gap-3"
          >
            <h2 className="font-semibold">
              전체 회원 {number(counts.CURRENT + counts.ENDED + counts.UNKNOWN)}명
            </h2>
            <div className="grid grid-cols-3 gap-2 sm:gap-4">
              {(Object.keys(directoryLabels) as api.DirectoryGroup[]).map((group) => (
                <Button
                  key={group}
                  variant={group === "UNKNOWN" && counts.UNKNOWN > 0 ? "secondary" : "outline"}
                  className="report-choice"
                  onClick={() => onOpenGroup(group)}
                >
                  <span>{directoryLabels[group]}</span>
                  <strong className="admin-stat-value">{number(counts[group])}명</strong>
                </Button>
              ))}
            </div>
          </section>
        )}
      </QueryState>
      <h2 className="font-semibold">{month} 운영 현황</h2>
      <QueryState
        query={{
          isPending: queries.some((query) => query.isPending),
          isError: queries.some((query) => query.isError),
          error: queries.find((query) => query.isError)?.error,
          refetch: () => Promise.all(queries.map((query) => query.refetch())),
        }}
      >
        <div className="admin-stats-layout">
          <div className="admin-stats-grid">
            <StatisticCard
              title="신규 가입"
              value={registered === undefined ? "—" : `${number(registered)}명`}
              note={registered === undefined ? "가입 계정 집계 불가" : "이번 달 가입한 회원 계정"}
            />
            <StatisticCard
              title="이용권 발급"
              value={passCount === undefined ? "—" : `${number(passCount)}건`}
              note="이번 달 발급 건수"
            />
            <StatisticCard
              title="수업 운영"
              value={lessonCount === undefined ? "—" : `${number(lessonCount)}건`}
              note="이번 달 시작하는 수업"
            />
            <StatisticCard
              title="노쇼율"
              value={noShowRate}
              note="이번 달 수업의 노쇼 ÷ (출석 + 노쇼)"
            />
          </div>
          <div className="admin-stats-visuals">
            <ReservationDonut bars={reservationBars} />
            <ComparisonBars
              title="이번 달 활동 규모"
              bars={[
                { label: "신규 가입", value: registered, tone: 1 },
                { label: "이용권 발급", value: passCount, tone: 2 },
                { label: "수업 운영", value: lessonCount, tone: 3 },
              ]}
            />
          </div>
          <p className="admin-stats-footnote">
            회원 현황에는 엑셀로 등록한 회원도 포함됩니다. 이번 달 운영 현황은 시스템에서 기록한
            내역입니다.
          </p>
        </div>
      </QueryState>
    </AdminPage>
  );
}

export function SalesStatisticsPage() {
  return (
    <AdminPage
      title="매출 통계"
      description="엑셀로 등록한 매출과 새 이용권 결제를 구분해 보여줍니다."
    >
      <Tabs
        defaultValue="history"
        className="sales-reports"
      >
        <TabsList aria-label="매출 구분">
          <TabsTrigger value="history">엑셀 매출</TabsTrigger>
          <TabsTrigger value="current">이용권 결제</TabsTrigger>
        </TabsList>
        <TabsContent value="history">
          <HistoricalSalesReport />
        </TabsContent>
        <TabsContent value="current">
          <PaymentSalesReport />
        </TabsContent>
      </Tabs>
    </AdminPage>
  );
}

function PaymentSalesReport() {
  const month = seoulMonth(),
    last = shiftMonth(month, -1),
    lastYear = shiftMonth(month, -12);
  const current = useAllPayments({
    paidFrom: `${month}-01`,
    paidTo: monthEnd(month),
    size: 100,
  });
  const previous = useAllPayments({
    paidFrom: `${last}-01`,
    paidTo: monthEnd(last),
    size: 100,
  });
  const yearly = useAllPayments({
    paidFrom: `${lastYear}-01`,
    paidTo: monthEnd(lastYear),
    size: 100,
  });
  const refundedPasses = useAllPasses({ status: "REFUNDED", size: 100 });
  const queries = [current, previous, yearly, refundedPasses];
  const thisRefunds = refunds(refundedPasses, month);
  const thisSales = net(sales(current), thisRefunds),
    lastSales = net(sales(previous), refunds(refundedPasses, last)),
    yearSales = net(sales(yearly), refunds(refundedPasses, lastYear));
  const payments =
    current.data && current.data.pageInfo.totalPages <= 1
      ? current.data.content.filter((payment) => !payment.refunded)
      : undefined;
  const methodSales = payments?.reduce<Record<api.PaymentMethod, number>>(
    (totals, payment) => {
      totals[payment.method] += payment.amount;
      return totals;
    },
    { CARD: 0, CASH: 0, TRANSFER: 0, OTHER: 0 },
  );
  const methods: { label: string; method: api.PaymentMethod }[] = [
    { label: "카드 매출", method: "CARD" },
    { label: "현금 매출", method: "CASH" },
    { label: "계좌이체 매출", method: "TRANSFER" },
    { label: "기타 매출", method: "OTHER" },
  ];
  return (
    <QueryState
      query={{
        isPending: queries.some((query) => query.isPending),
        isError: queries.some((query) => query.isError),
        error: queries.find((query) => query.isError)?.error,
        refetch: () => Promise.all(queries.map((query) => query.refetch())),
      }}
    >
      <div className="admin-stats-layout">
        <div className="admin-stats-grid admin-sales-summary-grid">
          <StatisticCard
            title="이번 달 매출"
            value={thisSales === undefined ? "—" : money(thisSales)}
            note={
              payments === undefined || thisRefunds === undefined
                ? `${month} 집계 불가`
                : `결제 ${number(payments.length)}건 환불 ${money(thisRefunds)} 차감`
            }
            featured
          />
          {methods.map(({ label, method }) => (
            <StatisticCard
              key={method}
              title={label}
              value={methodSales === undefined ? "—" : money(methodSales[method])}
              note={
                payments === undefined ? "환불 차감 전 결제 집계 불가" : "환불 차감 전 결제 금액"
              }
            />
          ))}
        </div>
        <SalesColumns
          bars={[
            { label: "지난해 같은 달", period: lastYear, value: yearSales, tone: 3 },
            { label: "지난달", period: last, value: lastSales, tone: 2 },
            { label: "이번 달", period: month, value: thisSales, tone: 1 },
          ]}
        />
        <p className="admin-stats-footnote">
          매출은 결제일이 해당 월인 결제 합계에서 환불일이 해당 월인 이용권 환불 금액을 뺀
          금액입니다. 환불은 환불한 달에 차감되며 지난 달의 매출은 바뀌지 않습니다. 수단별 금액은
          환불 차감 전 결제 금액이고, 이전 방식으로 환불 표시된 결제 기록은 제외합니다.
        </p>
      </div>
    </QueryState>
  );
}
