import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { PassBalance } from "@/components/ui/PassBalance";
import { PassBalanceImport } from "./PassBalanceImport";
import { useEffect, useState } from "react";
import {
  useGetMemberDirectory,
  useSaveHistoricalPassBalance,
  type DirectoryMember,
  type DirectoryGroup,
  type HistoricalMember,
} from "@/api/generated/api";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ActionDialog,
  AdminPage,
  DataTable,
  Filters,
  QueryState,
  numValue,
  textValue,
} from "./AdminUI";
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
  const [editing, setEditing] = useState<DirectoryMember | null>(null);
  const save = useSaveHistoricalPassBalance();
  const query = useGetMemberDirectory(
    { group, keyword, page, size: 25 },
    {
      query: { enabled: !saleMember, refetchInterval: 60_000 },
    },
  );
  const totalPages = query.data?.pageInfo.totalPages;
  useEffect(() => {
    if (!saleMember && totalPages !== undefined && page > Math.max(1, totalPages)) {
      onChange({ ...view, page: Math.max(1, totalPages) }, true);
    }
  }, [onChange, page, saleMember, totalPages, view]);
  return (
    <AdminPage
      title="회원 관리"
      description="회원별 이용권과 판매 내역을 확인합니다."
    >
      {saleMember ? (
        <HistoricalSales member={saleMember} />
      ) : (
        <Tabs
          className="member-directory"
          value={group}
          onValueChange={(value) => onChange({ ...view, group: value as DirectoryGroup, page: 1 })}
        >
          <div className="directory-toolbar">
            <TabsList aria-label="회원 이용권 상태">
              {(Object.keys(labels) as DirectoryGroup[]).map((key) => (
                <TabsTrigger
                  key={key}
                  value={key}
                >
                  {labels[key]}
                  {query.data && <span className="directory-count">{query.data.counts[key]}</span>}
                </TabsTrigger>
              ))}
            </TabsList>
            <Filters
              fields={[
                {
                  name: "keyword",
                  label: "이름, 연락처 또는 이메일",
                  render: ({ id, value, onChange, onBlur }) => (
                    <div className="directory-search">
                      <Search aria-hidden="true" />
                      <Input
                        id={id}
                        type="search"
                        placeholder="이름, 연락처 또는 이메일"
                        value={value}
                        onChange={(event) => onChange(event.target.value)}
                        onBlur={onBlur}
                      />
                    </div>
                  ),
                },
              ]}
              initial={{ keyword }}
              onApply={(values) =>
                onChange({ ...view, keyword: String(values.keyword ?? "").trim(), page: 1 }, true)
              }
            />
          </div>
          <TabsContent
            value={group}
            className="member-directory-results min-w-0"
          >
            {group === "UNKNOWN" && (
              <p className="text-sm text-muted-foreground">
                이용권 기록이 없어 잔여 횟수와 만료일을 확인할 수 없는 회원입니다.
              </p>
            )}
            {group === "UNKNOWN" && <PassBalanceImport />}
            <QueryState query={query}>
              <DataTable
                tableClassName="roster-table"
                rows={query.data?.content ?? []}
                pageInfo={query.data?.pageInfo}
                onPage={(value) => onChange({ ...view, page: value })}
                columns={[
                  { label: "이름", render: (row) => <strong>{row.name}</strong> },
                  { label: "연락처", render: (row) => displayPhone(row.phone) },
                  {
                    label: "잔여 횟수",
                    render: (row) =>
                      row.remainingCount === null ? (
                        "미확인"
                      ) : (
                        <PassBalance remaining={row.remainingCount} />
                      ),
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
                            onClick={() => setEditing(row)}
                          >
                            {row.historicalEndDate ? "이용권 수정" : "이용권 입력"}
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
      {editing && editing.historicalId !== null && (
        <ActionDialog
          onClose={() => setEditing(null)}
          action={{
            title: editing.name + " 기존 이용권",
            description:
              "만료일까지 1회 이상 남으면 현재 회원으로 표시됩니다. 가입 후 발급한 이용권도 함께 반영됩니다.",
            submitLabel: "저장",
            fields: [
              { name: "endDate", label: "만료일", type: "date", required: true },
              {
                name: "remainingCount",
                label: "남은 횟수",
                type: "number",
                required: true,
                min: 0,
                max: 2147483647,
              },
            ],
            initial: {
              endDate: editing.historicalEndDate ?? "",
              remainingCount: String(editing.historicalRemainingCount ?? ""),
            },
            onSubmit: (values) =>
              save.mutateAsync({
                id: editing.historicalId!,
                data: {
                  endDate: textValue(values, "endDate"),
                  remainingCount: numValue(values, "remainingCount"),
                },
              }),
          }}
        />
      )}
    </AdminPage>
  );
}
