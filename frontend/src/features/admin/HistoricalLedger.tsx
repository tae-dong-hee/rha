import { useState, type ReactNode } from "react";
import {
  useGetHistoricalMembers,
  useGetHistoricalSales,
  type HistoricalMember,
} from "@/api/generated/api";
import { mocksEnabled } from "@/api/runtime";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, Facts, Filters, QueryState, dateTime, money } from "./AdminUI";

const pageSize = 25;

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
  const query = useGetHistoricalMembers({ page, size: pageSize, keyword });
  if (selected)
    return (
      <>
        <Button
          variant="outline"
          onClick={() => setSelected(null)}
        >
          기존 회원 목록으로
        </Button>
        <h2>{selected.name} 판매내역</h2>
        <HistoricalSales memberId={selected.id} />
      </>
    );
  return (
    <>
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
            { label: "연락처", render: (r) => r.phone },
            { label: "판매 건수", render: (r) => r.saleCount },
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
    </>
  );
}

function HistoricalSales({ memberId }: { memberId?: number }) {
  const [page, setPage] = useState(1);
  const query = useGetHistoricalSales({ memberId, page, size: pageSize });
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
          { label: "연락처", render: (r) => r.phone },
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
