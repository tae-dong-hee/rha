import {
  useGetMemberDirectory,
  type DirectoryGroup,
  type HistoricalMember,
} from "@/api/generated/api";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminPage, DataTable, Filters, QueryState } from "./AdminUI";
import { displayPhone, HistoricalSales } from "./HistoricalLedger";
import type { Navigate } from "./MemberPages";

export type DirectoryView = {
  group: DirectoryGroup;
  keyword: string;
  page: number;
  saleMember?: HistoricalMember;
};
export const initialDirectory: DirectoryView = { group: "CURRENT", keyword: "", page: 1 };
const labels = { CURRENT: "현재 회원", ENDED: "종료 회원", UNKNOWN: "확인 필요" };

export function MemberDirectory({
  view,
  onChange,
  onNavigate,
}: {
  view: DirectoryView;
  onChange: (view: DirectoryView, replace?: boolean) => void;
  onNavigate: Navigate;
}) {
  const { group, keyword, page, saleMember } = view;
  const query = useGetMemberDirectory(
    { group, keyword, page, size: 25 },
    {
      query: { enabled: !saleMember, refetchInterval: 60_000 },
    },
  );
  return (
    <AdminPage
      title="회원 관리"
      description="회원별 이용권과 판매내역을 확인합니다."
    >
      {saleMember ? (
        <HistoricalSales member={saleMember} />
      ) : (
        <Tabs
          value={group}
          onValueChange={(value) => onChange({ ...view, group: value as DirectoryGroup, page: 1 })}
        >
          <TabsList aria-label="회원 이용권 상태">
            {(Object.keys(labels) as DirectoryGroup[]).map((key) => (
              <TabsTrigger
                key={key}
                value={key}
              >
                {labels[key]}
                {query.data && <span className="ml-1 tabular-nums">{query.data.counts[key]}</span>}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent
            value={group}
            className="grid min-w-0 gap-5 pt-2"
          >
            {group === "UNKNOWN" && (
              <p className="text-sm text-muted-foreground">
                이용권 기록이 없어 잔여 횟수와 만료일을 확인할 수 없는 회원입니다.
              </p>
            )}
            <Filters
              fields={[{ name: "keyword", label: "이름, 연락처 또는 이메일" }]}
              initial={{ keyword }}
              onApply={(values) =>
                onChange({ ...view, keyword: String(values.keyword ?? "").trim(), page: 1 }, true)
              }
            />
            <QueryState query={query}>
              <DataTable
                rows={query.data?.content ?? []}
                pageInfo={query.data?.pageInfo}
                onPage={(value) => onChange({ ...view, page: value })}
                columns={[
                  { label: "이름", render: (row) => <strong>{row.name}</strong> },
                  { label: "연락처", render: (row) => displayPhone(row.phone) },
                  {
                    label: "잔여 횟수",
                    render: (row) =>
                      row.remainingCount === null ? "미확인" : row.remainingCount + "회",
                  },
                  ...(group === "CURRENT"
                    ? [
                        {
                          label: "만료일",
                          render: (row: { endDate: string | null }) => row.endDate,
                        },
                      ]
                    : []),
                  { label: "기존 판매 건수", render: (row) => row.saleCount + "건" },
                  {
                    label: "상세",
                    render: (row) => (
                      <div className="flex flex-wrap justify-center gap-2">
                        {row.memberId !== null && (
                          <Button
                            variant="outline"
                            onClick={() => onNavigate("admin-member-detail", row.memberId!)}
                          >
                            회원 상세
                          </Button>
                        )}
                        {row.historicalId !== null && (
                          <Button
                            variant="outline"
                            onClick={() =>
                              onChange({
                                ...view,
                                saleMember: {
                                  id: row.historicalId!,
                                  name: row.name,
                                  phone: row.phone,
                                  saleCount: row.saleCount,
                                },
                              })
                            }
                          >
                            판매내역 보기
                          </Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </QueryState>
          </TabsContent>
        </Tabs>
      )}
    </AdminPage>
  );
}
