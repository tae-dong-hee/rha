import { useState, type ReactNode } from "react";
import {
  useGetHistoricalMembers,
  useGetHistoricalSales,
  type HistoricalMember,
  type HistoricalSale,
} from "@/api/generated/api";
import { mocksEnabled } from "@/api/runtime";
import { ArrowLeft, ChevronDown, Phone } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/Pagination";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, Facts, Filters, QueryState, dateTime, money } from "./AdminUI";

const pageSize = 25;

function displayPhone(phone: string) {
  if (phone.startsWith("02")) return phone.replace(/^(02)(\d{3,4})(\d{4})$/, "$1-$2-$3");
  return phone.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3");
}

export function HistoricalLedgerTabs({
  members,
  children,
}: {
  members?: boolean;
  children: ReactNode;
}) {
  return (
    <Tabs defaultValue={mocksEnabled ? "current" : "history"}>
      <TabsList aria-label={members ? "회원 목록 구분" : "결제 내역 구분"}>
        <TabsTrigger value="history">{members ? "기존 회원" : "기존 판매내역"}</TabsTrigger>
        <TabsTrigger value="current">{members ? "가입 회원" : "이용권 결제"}</TabsTrigger>
      </TabsList>
      <TabsContent value="history">
        {members ? <HistoricalMembers /> : <HistoricalSales />}
      </TabsContent>
      <TabsContent value="current">{children}</TabsContent>
    </Tabs>
  );
}

function HistoricalMembers() {
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState("");
  const [selected, setSelected] = useState<HistoricalMember | null>(null);
  const search = /^[\d\s-]+$/.test(keyword) ? keyword.replace(/[\s-]/g, "") : keyword;
  const query = useGetHistoricalMembers({ page, size: pageSize, keyword: search });
  if (selected)
    return (
      <MemberLedger
        member={selected}
        onBack={() => setSelected(null)}
      />
    );
  return (
    <div className="grid min-w-0 gap-5 pt-2">
      <Filters
        fields={[{ name: "keyword", label: "이름 또는 연락처" }]}
        initial={{ keyword }}
        onApply={(v) => {
          setKeyword(String(v.keyword ?? "").trim());
          setPage(1);
        }}
      />
      <QueryState query={query}>
        <DataTable
          rows={query.data?.content ?? []}
          pageInfo={query.data?.pageInfo}
          onPage={setPage}
          columns={[
            { label: "이름", render: (r) => r.name },
            { label: "연락처", render: (r) => displayPhone(r.phone) },
            { label: "판매 건수", render: (r) => `${r.saleCount}건` },
            {
              label: "상세",
              render: (r) => (
                <Button
                  variant="outline"
                  onClick={() => setSelected(r)}
                >
                  판매내역 보기
                </Button>
              ),
            },
          ]}
        />
      </QueryState>
    </div>
  );
}

function HistoricalSales() {
  const [page, setPage] = useState(1);
  const query = useGetHistoricalSales({ page, size: pageSize });
  const data = query.data;
  return (
    <QueryState query={query}>
      {data && (
        <Facts
          items={[
            ["판매 건수", `${data.pageInfo.totalElements}건`],
            ["결제액 합계", money(data.paymentTotal)],
            ["기재된 환불지급액 합계", money(Math.abs(data.refundTotal))],
          ]}
        />
      )}
      <DataTable
        rows={data?.content ?? []}
        pageInfo={data?.pageInfo}
        onPage={setPage}
        columns={[
          { label: "결제일시", render: (r) => dateTime(r.paidAt) },
          { label: "회원명", render: (r) => r.name },
          { label: "연락처", render: (r) => displayPhone(r.phone) },
          { label: "상품", render: (r) => r.product },
          { label: "판매상태", render: (r) => r.status },
          { label: "결제분류", render: (r) => r.category },
          { label: "결제수단", render: (r) => r.method },
          {
            label: "결제액",
            money: true,
            render: (r) => (r.paymentAmount == null ? "미기재" : money(r.paymentAmount)),
          },
          {
            label: "환불지급액",
            money: true,
            render: (r) => (r.refundAmount == null ? "미기재" : money(r.refundAmount)),
          },
          { label: "판매번호", render: (r) => r.saleNumber },
          { label: "원본 위치", render: (r) => `${r.sourceMonth} / ${r.sourceRow}행` },
        ]}
      />
    </QueryState>
  );
}

function MemberLedger({ member, onBack }: { member: HistoricalMember; onBack: () => void }) {
  const [page, setPage] = useState(1);
  const query = useGetHistoricalSales({ memberId: member.id, page, size: pageSize });
  const data = query.data;
  return (
    <section
      aria-label="회원별 판매내역"
      className="grid min-w-0 gap-5 pt-2"
    >
      <Button
        variant="ghost"
        size="sm"
        className="justify-self-start text-muted-foreground"
        onClick={onBack}
      >
        <ArrowLeft aria-hidden="true" /> 기존 회원 목록으로
      </Button>
      <Card className="gap-0 py-0">
        <header className="grid gap-2 border-b bg-muted/40 px-5 py-5 sm:px-6">
          <h2 className="text-xl font-semibold tracking-tight">{member.name} 판매내역</h2>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Phone
              aria-hidden="true"
              className="size-3.5"
            />
            {displayPhone(member.phone)}
          </div>
        </header>
        <QueryState query={query}>
          {data && (
            <dl className="grid grid-cols-1 gap-4 px-5 py-5 min-[420px]:grid-cols-2 sm:px-6">
              <div>
                <dt className="text-sm text-muted-foreground">결제액 합계</dt>
                <dd className="mt-1 text-2xl font-semibold tracking-tight text-primary tabular-nums">
                  {money(data.paymentTotal)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">기재된 환불지급액 합계</dt>
                <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                  {money(Math.abs(data.refundTotal))}
                </dd>
              </div>
            </dl>
          )}
        </QueryState>
      </Card>
      {data && (
        <section
          aria-label="거래 목록"
          className="grid min-w-0 gap-3"
        >
          <h3 className="flex items-baseline gap-2 font-semibold">
            판매내역{" "}
            <span className="text-sm font-medium text-muted-foreground">
              {data.pageInfo.totalElements}건
            </span>
          </h3>
          <Card className="gap-0 divide-y py-0">
            {data.content.map((sale) => (
              <SaleEntry
                key={sale.id}
                sale={sale}
              />
            ))}
          </Card>
          {data.pageInfo.totalPages > 1 && (
            <Pagination
              page={page}
              total={data.pageInfo.totalElements}
              totalPages={data.pageInfo.totalPages}
              onPageChange={setPage}
            />
          )}
        </section>
      )}
    </section>
  );
}

function SaleEntry({ sale }: { sale: HistoricalSale }) {
  const isPayout = sale.refundAmount !== null;
  const amount = isPayout ? sale.refundAmount : sale.paymentAmount;
  return (
    <details className="group/entry">
      <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:px-6 [&::-webkit-details-marker]:hidden">
        <div className="grid min-w-0 gap-1.5">
          <time
            className="text-xs text-muted-foreground tabular-nums"
            dateTime={sale.paidAt}
          >
            {dateTime(sale.paidAt)}
          </time>
          <strong className="break-words text-base font-semibold">{sale.product}</strong>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="secondary">{sale.status}</Badge>
            <span>{sale.category}</span>
            <span>{sale.method}</span>
          </div>
        </div>
        <span className="col-start-1 row-start-2 text-sm font-semibold tabular-nums sm:col-start-auto sm:row-start-auto sm:text-right">
          <span className="mr-2 text-xs font-normal text-muted-foreground">
            {isPayout ? "환불지급액" : "결제액"}
          </span>
          {amount == null ? "미기재" : money(amount)}
        </span>
        <ChevronDown
          aria-hidden="true"
          className="col-start-2 row-start-1 size-4 text-muted-foreground transition-transform group-open/entry:rotate-180 sm:col-start-auto sm:row-start-auto"
        />
      </summary>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-4 border-t bg-muted/30 px-5 py-4 text-sm sm:grid-cols-4 sm:px-6">
        {[
          ["결제액", sale.paymentAmount == null ? "미기재" : money(sale.paymentAmount)],
          ["환불지급액", sale.refundAmount == null ? "미기재" : money(sale.refundAmount)],
          ["판매번호", sale.saleNumber],
          ["원본 위치", `${sale.sourceMonth} / ${sale.sourceRow}행`],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
