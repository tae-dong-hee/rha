import { useAllMembers } from "./queries";
import { todayInSeoul, yesterdayInSeoul } from "@/api/runtime";
import { PAGE_SIZE } from "@/components/ui/Pagination";
import { useEffect, useState } from "react";
import * as api from "@/api/generated/api";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { MenuPanel } from "@/components/layout/MenuPanel";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  AdminPage,
  AdminForm,
  DataTable,
  QueryState,
  Filters,
  Facts,
  ActionDialog,
  ALL,
  options,
  filterValue,
  money,
  dateTime,
  textValue,
  numValue,
  type Values,
  type Action,
} from "./AdminUI";
import { ActivityList } from "./ActivityPages";
import type { Navigate } from "./MemberPages";
export function SettlementsPage({
  instructorId,
  onNavigate,
  embedded = false,
}: {
  instructorId?: number;
  onNavigate: Navigate;
  embedded?: boolean;
}) {
  const [page, setPage] = useState(1),
    [filters, setFilters] = useState<Values>(
      instructorId ? { instructorId: String(instructorId) } : {},
    );
  const instructors = useAllMembers({ role: "INSTRUCTOR", size: 100 });
  useEffect(() => {
    setPage(1);
    setFilters(instructorId ? { instructorId: String(instructorId) } : {});
  }, [instructorId]);
  const selectedInstructorId = instructorId
    ? String(instructorId)
    : filterValue(filters, "instructorId");
  const query = api.useGetSettlements({
    instructorId: selectedInstructorId ? Number(selectedInstructorId) : undefined,
    status: filterValue(filters, "status") as api.SettlementStatus | undefined,
    periodFrom: filterValue(filters, "from"),
    periodTo: filterValue(filters, "to"),
    page,
    size: PAGE_SIZE,
  });
  const instructorName =
    instructors.data?.content.find((instructor) => instructor.id === instructorId)?.name ??
    query.data?.content[0]?.instructor.name;
  const content = (
    <>
      <Filters
        key={instructorId ?? "all-instructors"}
        initial={instructorId ? { instructorId: String(instructorId) } : {}}
        action={
          <Button
            onClick={() =>
              onNavigate(
                "admin-settlement-create",
                selectedInstructorId ? Number(selectedInstructorId) : 0,
              )
            }
          >
            정산 계산
          </Button>
        }
        fields={[
          { name: "from", label: "기간 시작일", type: "date" },
          { name: "to", label: "기간 종료일", type: "date" },
          ...(!instructorId
            ? [
                {
                  name: "instructorId",
                  label: "강사",
                  type: "search" as const,
                  options: [ALL, ...options(instructors.data?.content)],
                },
              ]
            : []),
          {
            name: "status",
            label: "상태",
            type: "select",
            options: [
              ALL,
              { value: "CALCULATED", label: "계산 완료" },
              { value: "REVIEW_REQUESTED", label: "검토 요청" },
              { value: "CONFIRMED", label: "확정" },
              { value: "PAID", label: "지급 기록 완료" },
            ],
          },
        ]}
        onApply={(v) => {
          setFilters(v);
          setPage(1);
        }}
      />
      <QueryState query={query}>
        <DataTable
          rows={query.data?.content ?? []}
          pageInfo={query.data?.pageInfo}
          onPage={setPage}
          columns={[
            { label: "강사", render: (r) => r.instructor.name },
            { label: "정산 기간", render: (r) => `${r.periodStart} ~ ${r.periodEnd}` },
            { label: "수업 수", render: (r) => `${r.settledLessonCount}개` },
            { label: "미정산 수업", render: (r) => `${r.excludedLessonCount}개` },
            { label: "정산 금액", money: true, render: (r) => money(r.totalAmount) },
            {
              label: "상태",
              render: (r) => (
                <StatusBadge
                  domain="settlement"
                  status={r.status}
                />
              ),
            },
            {
              label: "상세",
              render: (r) => (
                <Button
                  variant="ghost"
                  onClick={() => onNavigate("admin-settlement-detail", r.id)}
                >
                  상세 보기
                </Button>
              ),
            },
          ]}
        />
      </QueryState>
    </>
  );
  return embedded ? (
    <div className="menu-stack">{content}</div>
  ) : (
    <AdminPage
      title={instructorId ? `${instructorName ?? "강사"} 정산 내역` : "정산 내역"}
      description="강사 정산은 수업별 출결과 단가를 기준으로 계산합니다. 엑셀 매출은 매출 통계에서 확인하세요."
    >
      {content}
    </AdminPage>
  );
}
const previousMonthEnd = () =>
  new Date(Date.parse(`${todayInSeoul().slice(0, 7)}-01T00:00:00Z`) - 86400000)
    .toISOString()
    .slice(0, 10);
const previousMonthStart = () => `${previousMonthEnd().slice(0, 7)}-01`;
export function SettlementCreate({
  instructorId,
  onNavigate,
}: {
  instructorId?: number;
  onNavigate: Navigate;
}) {
  const instructors = useAllMembers({ role: "INSTRUCTOR", size: 100 }),
    create = api.useCreateSettlement();
  return (
    <AdminPage
      title="정산 계산"
      description="계산 기간은 서울 날짜 기준 양끝을 포함합니다. 종료일은 오늘 이전이어야 합니다."
      action={
        <Button
          variant="ghost"
          onClick={() => onNavigate("admin-settlements")}
        >
          목록으로
        </Button>
      }
    >
      <QueryState query={instructors}>
        <MenuPanel className="admin-full-form">
          <AdminForm
            fields={[
              {
                name: "instructorId",
                label: "강사 (퇴사자 포함)",
                type: "search",
                required: true,
                options: options(instructors.data?.content),
              },
              {
                name: "periodStart",
                label: "정산 시작일",
                type: "date",
                required: true,
                max: yesterdayInSeoul(),
              },
              {
                name: "periodEnd",
                label: "정산 종료일",
                type: "date",
                required: true,
                max: yesterdayInSeoul(),
              },
            ]}
            initial={{
              instructorId: instructorId ? String(instructorId) : "",
              periodStart: previousMonthStart(),
              periodEnd: previousMonthEnd(),
            }}
            submitLabel="정산 계산"
            onCancel={() => onNavigate("admin-settlements")}
            onSubmit={async (v) => {
              if (v.periodEnd < v.periodStart) throw new Error("종료일은 시작일 이후여야 합니다.");
              const result = await create.mutateAsync({
                data: {
                  instructorId: numValue(v, "instructorId"),
                  periodStart: textValue(v, "periodStart"),
                  periodEnd: textValue(v, "periodEnd"),
                },
              });
              onNavigate("admin-settlement-detail", result.id);
            }}
          >
            <p className="menu-note">
              기존 정산 기간 중복, 미처리 출결, 수당 단가 누락이 있으면 계산할 수 없습니다. 수당은
              인원수가 아닌 수업 한 회 기준으로 계산합니다.
            </p>
          </AdminForm>
        </MenuPanel>
      </QueryState>
    </AdminPage>
  );
}
export function SettlementDetail({ id, onNavigate }: { id: number; onNavigate: Navigate }) {
  const query = api.useGetSettlement(id),
    review = api.useRequestSettlementReview(),
    confirm = api.useConfirmSettlement(),
    payment = api.useRecordSettlementPayment(),
    discard = api.useDiscardSettlement();
  const [action, setAction] = useState<Action | null>(null);
  const s = query.data;
  return (
    <AdminPage
      title={s ? `${s.instructor.name} 정산 상세` : "정산 상세"}
      description="계산 당시 단가와 수업별 출결을 기준으로 산출한 내역입니다."
      action={
        <Button
          variant="ghost"
          onClick={() => onNavigate("admin-settlements")}
        >
          목록으로
        </Button>
      }
    >
      <QueryState query={query}>
        {s && (
          <>
            <MenuPanel
              title="정산 요약"
              footer={
                ["CALCULATED", "REVIEW_REQUESTED", "CONFIRMED"].includes(s.status) && (
                  <div
                    className="menu-actions"
                    role="group"
                    aria-label="정산 처리"
                  >
                    {s.status === "CALCULATED" && (
                      <Button
                        onClick={() =>
                          setAction({
                            title: "정산 검토 요청",
                            description: "계산 결과를 관리자 내부 검토 단계로 변경합니다.",
                            submitLabel: "검토 요청",
                            onSubmit: () => review.mutateAsync({ settlementId: id }),
                          })
                        }
                      >
                        검토 요청
                      </Button>
                    )}
                    {s.status === "REVIEW_REQUESTED" && (
                      <Button
                        onClick={() =>
                          setAction({
                            title: "정산 확정",
                            description: `${money(s.totalAmount)}을 확정합니다. 확정 후에는 금액 변경과 폐기가 불가능합니다.`,
                            submitLabel: "정산 확정",
                            danger: true,
                            onSubmit: () => confirm.mutateAsync({ settlementId: id }),
                          })
                        }
                      >
                        정산 확정
                      </Button>
                    )}
                    {s.status === "CONFIRMED" && (
                      <Button
                        onClick={() =>
                          setAction({
                            title: "외부 지급 기록",
                            description: `확정 금액 ${money(s.totalAmount)} 전액을 지급한 사실을 기록합니다. 실제 송금은 수행하지 않습니다.`,
                            submitLabel: "지급 사실 기록",
                            danger: true,
                            fields: [
                              {
                                name: "paidAt",
                                label: "실제 지급일",
                                type: "date",
                                required: true,
                                max: todayInSeoul(),
                              },
                              { name: "memo", label: "지급 메모", type: "textarea" },
                            ],
                            initial: { paidAt: todayInSeoul() },
                            onSubmit: (v) =>
                              payment.mutateAsync({
                                settlementId: id,
                                data: {
                                  paidAt: textValue(v, "paidAt"),
                                  memo: textValue(v, "memo"),
                                },
                              }),
                          })
                        }
                      >
                        지급 사실 기록
                      </Button>
                    )}
                    {["CALCULATED", "REVIEW_REQUESTED"].includes(s.status) && (
                      <Button
                        variant="destructive"
                        onClick={() =>
                          setAction({
                            title: "정산 폐기",
                            description:
                              "정산을 폐기하면 출결을 정정하고 같은 기간을 다시 계산할 수 있습니다.",
                            submitLabel: "정산 폐기",
                            submitVariant: "destructive",
                            danger: true,
                            onSubmit: async () => {
                              await discard.mutateAsync({ settlementId: id });
                              onNavigate("admin-instructor-settlements", s.instructor.id);
                            },
                          })
                        }
                      >
                        폐기 후 재계산
                      </Button>
                    )}
                  </div>
                )
              }
            >
              <Facts
                items={[
                  ["강사", s.instructor.name],
                  ["정산 기간", `${s.periodStart} ~ ${s.periodEnd}`],
                  ["금액", money(s.totalAmount)],
                  [
                    "상태",
                    <StatusBadge
                      domain="settlement"
                      status={s.status}
                    />,
                  ],
                  ["검토 요청", dateTime(s.reviewRequestedAt)],
                  ["확정 시각", dateTime(s.confirmedAt)],
                  ["지급일", s.payment?.paidAt],
                  ["지급 메모", s.payment?.memo],
                ]}
              />
            </MenuPanel>
            <Tabs
              defaultValue="items"
              className="menu-tabs admin-settlement-history"
            >
              <TabsList>
                <TabsTrigger value="items">수업별 정산 항목</TabsTrigger>
                <TabsTrigger value="history">처리 이력</TabsTrigger>
              </TabsList>
              <TabsContent value="items">
                <DataTable
                  rows={s.items.map((i) => ({ ...i, id: i.lesson.id }))}
                  columns={[
                    { label: "수업", render: (i) => i.lesson.title },
                    { label: "시작", render: (i) => dateTime(i.lesson.startAt) },
                    {
                      label: "출석 / 노쇼",
                      render: (i) => `${i.attendedCount} / ${i.noShowCount}명`,
                    },
                    {
                      label: "단가",
                      money: true,
                      render: (i) => (i.unitPrice == null ? "—" : money(i.unitPrice)),
                    },
                    { label: "금액", money: true, render: (i) => money(i.amount) },
                    {
                      label: "정산 여부",
                      render: (i) => (i.settled ? "정산" : "예약이 없어 미정산"),
                    },
                  ]}
                />
              </TabsContent>
              <TabsContent value="history">
                <ActivityList
                  targetType="SETTLEMENT"
                  targetId={id}
                  onNavigate={onNavigate}
                />
              </TabsContent>
            </Tabs>
          </>
        )}
      </QueryState>
      {action && (
        <ActionDialog
          action={action}
          onClose={() => setAction(null)}
        />
      )}
    </AdminPage>
  );
}
