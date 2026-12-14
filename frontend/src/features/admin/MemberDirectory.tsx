import { Search } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/input";
import { HistoricalPassEditor } from "./HistoricalPassEditor";
import { DirectoryRegistrationDialog } from "./DirectoryRegistrationDialog";
import { PassBalance } from "@/components/ui/PassBalance";
import { PassBalanceImport } from "./PassBalanceImport";
import { useEffect, useState } from "react";
import {
  useGetMemberDirectory,
  getGetMemberDirectoryQueryKey,
  getGetMemberDirectoryQueryOptions,
  useMoveDirectoryMember,
  type DirectoryMove,
  type DirectoryMember,
  type DirectoryGroup,
  type HistoricalMember,
} from "@/api/generated/api";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { errorMessage, AdminPage, DataTable, Filters, QueryState } from "./AdminUI";
import { displayPhone, HistoricalSales } from "./HistoricalLedger";
import type { Navigate } from "./MemberPages";

export type DirectoryView = {
  group: DirectoryGroup;
  keyword: string;
  page: number;
  saleMember?: HistoricalMember;
};
export const initialDirectory: DirectoryView = { group: "CURRENT", keyword: "", page: 1 };
export const directoryLabels = { CURRENT: "현재 회원", ENDED: "종료 회원", UNKNOWN: "확인 필요" };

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
  const [registering, setRegistering] = useState(false);
  const [editing, setEditing] = useState<DirectoryMember | null>(null);
  const client = useQueryClient();
  const [dragging, setDragging] = useState<DirectoryMember | null>(null);
  const [moving, setMoving] = useState<{ row: DirectoryMember; change: DirectoryMove } | null>(
    null,
  );
  const move = useMoveDirectoryMember();
  const destination = group === "CURRENT" ? "ENDED" : "CURRENT";
  const params = { group, keyword, page, size: 25 };
  const query = useGetMemberDirectory(params, {
    query: { enabled: !saleMember, refetchInterval: 60_000 },
  });
  const totalPages = query.data?.pageInfo.totalPages;
  const refresh = () => client.invalidateQueries({ queryKey: getGetMemberDirectoryQueryKey() });
  function findRegistered(phone: string, group: DirectoryGroup) {
    setRegistering(false);
    onChange({ group, keyword: phone, page: 1 });
  }
  function requestMove(row: DirectoryMember) {
    if (group === "UNKNOWN") return;
    setDragging(null);
    move.reset();
    setMoving({ row, change: { from: group, to: destination } });
  }
  function confirmMove() {
    if (!moving || move.isPending) return;
    const { row, change } = moving;
    move.mutate(
      { id: row.id, data: change },
      {
        onSuccess: async () => {
          await refresh();
          setMoving(null);
          toast.success(row.name + "님을 " + directoryLabels[change.to] + "으로 옮겼습니다.");
        },
        onError: () => void refresh(),
      },
    );
  }
  async function afterSave(next: boolean) {
    const index = Math.max(0, query.data?.content.findIndex((r) => r.id === editing?.id) ?? 0);
    await refresh();
    if (!next) return setEditing(null);
    const updated = client.getQueryData<typeof query.data>(getGetMemberDirectoryQueryKey(params));
    const rows = updated?.content ?? [];
    const editable = (row: DirectoryMember) => row.historicalId !== null && row.id !== editing?.id;
    const candidate = [...rows.slice(index), ...rows.slice(0, index)].find(editable);
    if (candidate) return setEditing(candidate);
    // Some pages contain only sign-ups with no historical sales to review.
    try {
      for (let p = page + 1; p <= (updated?.pageInfo.totalPages ?? 0); p++) {
        const other = await client.fetchQuery({
          ...getGetMemberDirectoryQueryOptions({ ...params, page: p }),
          staleTime: 0,
        });
        const member = other.content.find(editable);
        if (member) {
          onChange({ ...view, page: p }, true);
          return setEditing(member);
        }
      }
    } catch {
      toast.error("저장했지만 다음 회원을 불러오지 못했습니다.");
    }
    setEditing(null);
  }
  useEffect(() => {
    if (!saleMember && totalPages !== undefined && page > Math.max(1, totalPages)) {
      onChange({ ...view, page: Math.max(1, totalPages) }, true);
    }
  }, [onChange, page, saleMember, totalPages, view]);
  return (
    <AdminPage
      title="회원 관리"
      description="회원별 이용권과 판매 내역을 확인합니다."
      action={!saleMember && <Button onClick={() => setRegistering(true)}>회원 등록</Button>}
    >
      {registering && (
        <DirectoryRegistrationDialog
          onClose={() => setRegistering(false)}
          onFind={findRegistered}
          onSaved={(name, phone, target) => {
            setRegistering(false);
            void refresh();
            onChange({ ...initialDirectory, group: target }, true);
            toast.success(name + "님을 " + directoryLabels[target] + " 목록에 등록했습니다.", {
              action: { label: "회원 보기", onClick: () => findRegistered(phone, target) },
            });
          }}
        />
      )}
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
              {(Object.keys(directoryLabels) as DirectoryGroup[]).map((key) => (
                <TabsTrigger
                  key={key}
                  value={key}
                  data-drop-target={dragging && key === destination ? "true" : undefined}
                  onDragOver={(event) => {
                    if (dragging && key === destination) {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                    }
                  }}
                  onDrop={(event) => {
                    if (dragging && key === destination) {
                      event.preventDefault();
                      requestMove(dragging);
                    }
                  }}
                >
                  {directoryLabels[key]}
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
            <p className="text-sm text-muted-foreground">
              {group === "UNKNOWN"
                ? "기존 이용권을 입력하면 남은 횟수와 만료일에 따라 자동 분류됩니다."
                : "회원을 ‘" +
                  directoryLabels[destination] +
                  "’ 탭으로 끌거나 이동 버튼을 누르면 목록 분류만 바뀝니다."}
            </p>
            {group === "UNKNOWN" && <PassBalanceImport />}
            <QueryState query={query}>
              <DataTable
                tableClassName="roster-table"
                onRowDragStart={
                  group === "UNKNOWN"
                    ? undefined
                    : (row, event) => {
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData(
                          "application/x-rha-directory-id",
                          String(row.id),
                        );
                        setDragging(row);
                      }
                }
                onRowDragEnd={() => setDragging(null)}
                rows={query.data?.content ?? []}
                pageInfo={query.data?.pageInfo}
                onPage={(value) => onChange({ ...view, page: value })}
                columns={[
                  {
                    label: "이름",
                    render: (row) => (
                      <div className="flex min-w-0 flex-wrap items-center justify-center gap-1 text-center wrap-anywhere">
                        <strong>{row.name}</strong>
                        {row.manualProduct && (
                          <span className="basis-full text-xs text-muted-foreground">
                            {row.manualProduct} / 총 {row.manualTotalCount}회
                          </span>
                        )}
                        {row.manuallyGrouped && <Badge variant="outline">직접 분류</Badge>}
                      </div>
                    ),
                  },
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
                          render: (row: { endDate: string | null }) => row.endDate ?? "—",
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
                            {row.entriesConfirmed || row.historicalEndDate
                              ? "이용권 수정"
                              : "이용권 입력"}
                          </Button>
                        )}
                        {row.historicalId !== null && row.saleCount > 0 && (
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
                        {group !== "UNKNOWN" && (
                          <Button
                            variant="ghost"
                            onClick={() => requestMove(row)}
                          >
                            {directoryLabels[destination]}으로 이동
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
        <HistoricalPassEditor
          key={editing.historicalId}
          member={editing}
          onClose={() => setEditing(null)}
          offerNext={
            group === "UNKNOWN" &&
            Boolean(
              query.data?.content.some((r) => r.historicalId !== null && r.id !== editing.id) ||
              page < (totalPages ?? 0),
            )
          }
          onSaved={afterSave}
        />
      )}
      {moving && (
        <Dialog
          dialog={{
            title: directoryLabels[moving.change.to] + "으로 이동할까요?",
            body: "회원 목록의 분류만 변경됩니다.",
            details: [
              { label: "회원", value: moving.row.name + " / " + displayPhone(moving.row.phone) },
              { label: "남은 횟수", value: (moving.row.remainingCount ?? 0) + "회" },
            ],
            notice:
              "이용권과 예약은 그대로 유지됩니다. 이용권을 저장하거나 새로 발급하면 자동으로 다시 분류됩니다.",
          }}
          onClose={() => {
            if (!move.isPending) setMoving(null);
          }}
          closeLabel="취소"
          footerAction={
            <Button
              onClick={confirmMove}
              disabled={move.isPending || move.isError}
            >
              {move.isPending ? "이동 중" : "이동"}
            </Button>
          }
        >
          {move.isError && (
            <p
              role="alert"
              className="text-sm text-destructive"
            >
              {errorMessage(move.error)}
            </p>
          )}
        </Dialog>
      )}
    </AdminPage>
  );
}
