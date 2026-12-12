import { isLowBalance, PassBalance } from "@/components/ui/PassBalance";
import { HistoricalLedgerTabs } from "./HistoricalLedger";
import { useAllInstructors, useAllMembers, useAllPassProducts } from "./queries";
import { todayInSeoul, yesterdayInSeoul } from "@/api/runtime";
import { PAGE_SIZE } from "@/components/ui/Pagination";
import { useState } from "react";
import * as api from "@/api/generated/api";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MenuPanel } from "@/components/layout/MenuPanel";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  AdminPage,
  DataTable,
  QueryState,
  Filters,
  Facts,
  ActionDialog,
  ALL,
  options,
  filterValue,
  money,
  textValue,
  numValue,
  type Values,
  type Action,
  type FormField,
} from "./AdminUI";
import type { Navigate } from "./MemberPages";
import { ReservationsList } from "./LessonPages";
const paymentMethods = [
  { value: "CARD", label: "카드" },
  { value: "CASH", label: "현금" },
  { value: "TRANSFER", label: "계좌이체" },
  { value: "OTHER", label: "기타" },
];
const paymentFields: FormField[] = [
  { name: "method", label: "결제 수단", type: "select", required: true, options: paymentMethods },
  { name: "amount", label: "결제 금액 (원)", type: "money", required: true, min: 1 },
  { name: "paidAt", label: "결제일", type: "date", required: true, max: todayInSeoul() },
  { name: "memo", label: "메모", type: "textarea" },
];
/** 환불된 이용권은 결제 상태도 환불로 보여 준다(서버는 미수금 0, PAID로 내려준다). */
const paymentBadge = (pass: api.Pass) =>
  pass.status === "REFUNDED" ? ("REFUNDED" as const) : pass.paymentStatus;
export function PassList({ memberId, onNavigate }: { memberId?: number; onNavigate: Navigate }) {
  const [filters, setFilters] = useState<Values>({}),
    [page, setPage] = useState(1),
    [action, setAction] = useState<Action | null>(null);
  const query = api.useGetPasses({
    memberId,
    keyword: filterValue(filters, "keyword"),
    status: filterValue(filters, "status") as api.PassStatus | undefined,
    paymentStatus: filterValue(filters, "paymentStatus") as api.PaymentStatus | undefined,
    sortBy: filterValue(filters, "sortBy") as api.GetPassesSortBy | undefined,
    order: filters.sortBy === "endDate" ? "ASC" : "DESC",
    page,
    size: PAGE_SIZE,
  });
  const members = useAllMembers({ role: "MEMBER", status: "ACTIVE" }, !memberId),
    instructors = useAllInstructors({ size: 100 }),
    products = useAllPassProducts({ size: 100 }),
    create = api.useCreatePass();
  const issue = () =>
    setAction({
      title: "이용권 발급 및 재등록",
      description: "상품 기준의 횟수와 기간으로 새 이용권을 발급합니다. 기존 이용권은 유지됩니다.",
      submitLabel: "이용권 발급",
      fields: [
        ...(!memberId
          ? [
              {
                name: "memberId",
                label: "회원",
                type: "search" as const,
                required: true,
                options: options(members.data?.content),
              },
            ]
          : []),
        {
          name: "passProductId",
          label: "상품",
          type: "search",
          required: true,
          options: (products.data?.content ?? []).map((p) => ({
            value: String(p.id),
            label: `${p.name} ${p.totalCount}회 ${p.validityDays}일 ${money(p.price)}`,
          })),
        },
        {
          name: "instructorId",
          label: "담당 강사",
          type: "search",
          required: true,
          options: options(instructors.data?.content),
        },
        { name: "startDate", label: "시작일", type: "date", required: true },
        {
          name: "price",
          label: "발급 금액 (원)",
          type: "money",
          min: 0,
          description: "비워 두면 선택한 상품 가격으로 발급합니다.",
        },
      ],
      initial: { startDate: todayInSeoul() },
      onSubmit: async (v) => {
        const pass = await create.mutateAsync({
          data: {
            memberId: memberId ?? numValue(v, "memberId"),
            passProductId: numValue(v, "passProductId"),
            instructorId: numValue(v, "instructorId"),
            startDate: textValue(v, "startDate"),
            ...(textValue(v, "price") ? { price: numValue(v, "price") } : {}),
          },
        });
        onNavigate("admin-pass-detail", pass.id);
      },
    });
  const issueButton = (
    <QueryState query={products}>
      <QueryState query={instructors}>
        {memberId ? (
          <Button onClick={issue}>이용권 발급 및 재등록</Button>
        ) : (
          <QueryState query={members}>
            <Button onClick={issue}>이용권 발급 및 재등록</Button>
          </QueryState>
        )}
      </QueryState>
    </QueryState>
  );
  return (
    <div className="menu-stack">
      {!memberId && (
        <Filters
          fields={[
            { name: "keyword", label: "회원 이름 검색" },
            {
              name: "status",
              label: "이용 상태",
              type: "select",
              options: [
                ALL,
                { value: "ACTIVE", label: "이용 중" },
                { value: "UPCOMING", label: "시작 전" },
                { value: "PAUSED", label: "홀딩 중" },
                { value: "EXPIRED", label: "만료" },
                { value: "REFUNDED", label: "환불 완료" },
              ],
            },
            {
              name: "paymentStatus",
              label: "결제 상태",
              type: "select",
              options: [
                ALL,
                { value: "UNPAID", label: "미결제" },
                { value: "PARTIAL", label: "일부 결제" },
                { value: "PAID", label: "완납" },
              ],
            },
            {
              name: "sortBy",
              label: "정렬",
              type: "select",
              options: [
                { value: "createdAt", label: "최근 발급순" },
                { value: "endDate", label: "만료 임박순" },
                { value: "remainingCount", label: "잔여 횟수순" },
              ],
            },
          ]}
          action={issueButton}
          onApply={(v) => {
            setFilters(v);
            setPage(1);
          }}
        />
      )}
      <QueryState query={query}>
        <DataTable
          rows={query.data?.content ?? []}
          pageInfo={query.data?.pageInfo}
          onPage={setPage}
          action={memberId ? issueButton : undefined}
          columns={[
            { label: "회원", render: (r) => r.member.name },
            { label: "이용권", render: (r) => <strong>{r.passProduct.name}</strong> },
            { label: "담당 강사", render: (r) => r.instructor.name },
            { label: "이용권 횟수", render: (r) => <PassBalance remaining={r.remainingCount} total={r.totalCount} /> },
            { label: "만료일", render: (r) => r.endDate },
            {
              label: "상태",
              render: (r) => (
                <StatusBadge
                  domain="pass"
                  status={r.status}
                />
              ),
            },
            {
              label: "결제",
              render: (r) => (
                <StatusBadge
                  domain="payment"
                  status={paymentBadge(r)}
                />
              ),
            },
            {
              label: "상세",
              render: (r) => (
                <Button
                  variant="ghost"
                  onClick={() => onNavigate("admin-pass-detail", r.id)}
                >
                  상세 보기
                </Button>
              ),
            },
          ]}
        />
      </QueryState>
      {action && (
        <ActionDialog
          action={action}
          onClose={() => setAction(null)}
        />
      )}
    </div>
  );
}
export function PassesPage({ onNavigate }: { onNavigate: Navigate }) {
  return (
    <AdminPage
      title="회원 이용권"
      description="회원별 이용권 발급, 횟수, 만료일, 홀딩과 결제를 관리합니다."
    >
      <PassList onNavigate={onNavigate} />
    </AdminPage>
  );
}
export function PassDetail({ id, onNavigate }: { id: number; onNavigate: Navigate }) {
  const query = api.useGetPass(id),
    update = api.useUpdatePass(),
    refund = api.useRefundPass(),
    instructors = useAllInstructors({ size: 100 });
  const [action, setAction] = useState<Action | null>(null);
  const p = query.data;
  const refunded = p?.status === "REFUNDED";
  return (
    <AdminPage
      title={p ? `${p.member.name} ${p.passProduct.name}` : "이용권 상세"}
      description="발급된 이용권의 이용 상태와 결제를 확인합니다."
      action={
        <Button
          variant="ghost"
          onClick={() => onNavigate("admin-passes")}
        >
          목록으로
        </Button>
      }
    >
      <QueryState query={query}>
        {p && (
          <>
            <div className="admin-detail-grid">
              <MenuPanel
                title="잔여 횟수"
                footer={
                  !refunded && (
                    <div
                      className="menu-actions"
                      role="group"
                      aria-label="이용권 관리"
                    >
                      <Button
                        variant="outline"
                        disabled={!instructors.data}
                        onClick={() =>
                          setAction({
                            title: "이용권 조정",
                            description: "잔여 횟수와 만료일, 담당 강사를 조정합니다.",
                            submitLabel: "이용권 저장",
                            fields: [
                              {
                                name: "remainingCount",
                                label: "잔여 횟수",
                                type: "number",
                                required: true,
                                min: 0,
                                max: p.totalCount,
                              },
                              {
                                name: "endDate",
                                label: "만료일",
                                type: "date",
                                required: true,
                                min: p.startDate,
                              },
                              {
                                name: "instructorId",
                                label: "담당 강사",
                                type: "search",
                                required: true,
                                options: options(instructors.data?.content),
                              },
                            ],
                            initial: {
                              remainingCount: String(p.remainingCount),
                              endDate: p.endDate,
                              instructorId: String(p.instructor.id),
                            },
                            onSubmit: (v) =>
                              update.mutateAsync({
                                passId: id,
                                data: {
                                  remainingCount: numValue(v, "remainingCount"),
                                  endDate: textValue(v, "endDate"),
                                  instructorId: numValue(v, "instructorId"),
                                },
                              }),
                          })
                        }
                      >
                        횟수, 기간, 강사 조정
                      </Button>
                      {p.status !== "EXPIRED" && p.startDate < todayInSeoul() && (
                        <Button
                          variant="warning"
                          onClick={() =>
                            setAction({
                              title: "이용권 만료 처리",
                              description:
                                "만료일을 서울 기준 어제로 변경합니다. 기존 예약과 결제는 자동으로 변경되지 않습니다.",
                              submitLabel: "만료 처리",
                              submitVariant: "warning",
                              danger: true,
                              onSubmit: () =>
                                update.mutateAsync({
                                  passId: id,
                                  data: { endDate: yesterdayInSeoul() },
                                }),
                            })
                          }
                        >
                          만료 처리
                        </Button>
                      )}
                    </div>
                  )
                }
              >
                <div className="menu-stack">
                  <p className="admin-metric">
                    <PassBalance remaining={p.remainingCount} total={p.totalCount} />
                  </p>
                  <Progress
                    value={Math.min(100, (p.remainingCount / p.totalCount) * 100)}
                    data-pass-low={isLowBalance(p.remainingCount)}
                    aria-label="이용권 잔여 비율"
                  />
                  <Facts
                    items={[
                      [
                        "회원",
                        <Button
                          variant="ghost"
                          onClick={() => onNavigate("admin-member-detail", p.member.id)}
                        >
                          {p.member.name}
                        </Button>,
                      ],
                      ["담당 강사", p.instructor.name],
                      ["이용 기간", `${p.startDate} ~ ${p.endDate}`],
                      [
                        "상태",
                        <StatusBadge
                          domain="pass"
                          status={p.status}
                        />,
                      ],
                    ]}
                  />
                </div>
              </MenuPanel>
              <MenuPanel
                title="결제 요약"
                footer={
                  !refunded && (
                    <div
                      className="menu-actions"
                      role="group"
                      aria-label="이용권 환불"
                    >
                      <Button
                        variant="destructive"
                        disabled={p.paidAmount <= 0}
                        onClick={() =>
                          setAction({
                            title: "이용권 환불",
                            description:
                              "환불한 금액과 날짜를 기록합니다. 실제 환불(카드 취소, 송금)은 따로 진행해 주세요. 진행 중이거나 예정된 홀딩은 해제되고 시작 전 수업의 예약은 자동 취소됩니다. 환불은 되돌릴 수 없습니다.",
                            submitLabel: "환불 처리",
                            submitVariant: "destructive",
                            danger: true,
                            fields: [
                              {
                                name: "amount",
                                label: "환불 금액 (원)",
                                type: "money",
                                required: true,
                                min: 1,
                                max: p.paidAmount,
                                description: `결제 금액 ${money(p.paidAmount)} 이하로 입력해 주세요. 일부만 돌려줄 수도 있습니다.`,
                              },
                              {
                                name: "refundedAt",
                                label: "환불일",
                                type: "date",
                                required: true,
                                max: todayInSeoul(),
                              },
                              { name: "memo", label: "환불 메모", type: "textarea" },
                            ],
                            initial: { amount: String(p.paidAmount), refundedAt: todayInSeoul() },
                            onSubmit: (v) =>
                              refund.mutateAsync({
                                passId: id,
                                data: {
                                  amount: numValue(v, "amount"),
                                  refundedAt: textValue(v, "refundedAt"),
                                  memo: textValue(v, "memo") || undefined,
                                },
                              }),
                          })
                        }
                      >
                        환불 처리
                      </Button>
                    </div>
                  )
                }
              >
                <Facts
                  items={[
                    ["발급 금액", money(p.price)],
                    ["결제 금액", money(p.paidAmount)],
                    ["미수금", money(p.unpaidAmount)],
                    ...(refunded
                      ? ([
                          ["환불 금액", money(p.refundedAmount)],
                          ["환불일", p.refundedAt ?? "—"],
                          ...(p.refundMemo ? [["환불 메모", p.refundMemo]] : []),
                        ] as [string, string][])
                      : []),
                    [
                      "결제 상태",
                      <StatusBadge
                        domain="payment"
                        status={paymentBadge(p)}
                      />,
                    ],
                  ]}
                />
              </MenuPanel>
            </div>
            {refunded && (
              <p className="menu-note">
                환불된 이용권입니다. 횟수, 기간, 강사 조정, 홀딩, 결제 기록을 할 수 없으며 되돌릴 수
                없습니다.
              </p>
            )}
            <Tabs
              defaultValue="payments"
              className="menu-tabs admin-pass-history"
            >
              <TabsList
                variant="line"
                aria-label="이용권 내역"
              >
                <TabsTrigger value="payments">결제 내역</TabsTrigger>
                <TabsTrigger value="pauses">홀딩 내역</TabsTrigger>
                <TabsTrigger value="reservations">회원 예약 및 출결</TabsTrigger>
              </TabsList>
              <TabsContent value="payments">
                <PaymentsList
                  pass={p}
                  onNavigate={onNavigate}
                />
              </TabsContent>
              <TabsContent value="pauses">
                <PassPauses
                  pass={p}
                  onNavigate={onNavigate}
                />
              </TabsContent>
              <TabsContent value="reservations">
                <ReservationsList
                  memberId={p.member.id}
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
function PassPauses({ pass, onNavigate }: { pass: api.Pass; onNavigate: Navigate }) {
  const [page, setPage] = useState(1),
    [action, setAction] = useState<Action | null>(null);
  const query = api.useGetPassPauses(pass.id, { page, size: PAGE_SIZE }),
    create = api.useCreatePassPause(),
    terminate = api.useTerminatePassPause();
  return (
    <div className="menu-stack">
      <QueryState query={query}>
        <DataTable
          rows={query.data?.content ?? []}
          pageInfo={query.data?.pageInfo}
          onPage={setPage}
          description="홀딩 기간과 처리 상태를 확인합니다. 조기 해제 시 실제 홀딩 일수에 맞춰 만료일이 조정됩니다."
          action={
            <Button
              disabled={pass.status === "EXPIRED" || pass.status === "REFUNDED"}
              onClick={() =>
                setAction({
                  title: "홀딩 등록",
                  description:
                    "홀딩 기간에 포함된 예약은 회원 예약 및 출결 탭에서 먼저 취소해 주세요. 등록 후 만료일은 홀딩 일수만큼 연장됩니다.",
                  submitLabel: "홀딩 등록",
                  danger: true,
                  fields: [
                    {
                      name: "startDate",
                      label: "시작일",
                      type: "date",
                      required: true,
                      min: todayInSeoul(),
                    },
                    {
                      name: "endDate",
                      label: "종료일",
                      type: "date",
                      required: true,
                      min: todayInSeoul(),
                    },
                    { name: "reason", label: "사유", type: "textarea" },
                  ],
                  onSubmit: (v) =>
                    create.mutateAsync({
                      passId: pass.id,
                      data: {
                        startDate: textValue(v, "startDate"),
                        endDate: textValue(v, "endDate"),
                        reason: textValue(v, "reason"),
                      },
                    }),
                })
              }
            >
              홀딩 등록
            </Button>
          }
          columns={[
            { label: "기간", render: (r) => `${r.startDate} ~ ${r.endDate}` },
            { label: "일수", render: (r) => `${r.days}일` },
            {
              label: "상태",
              render: (r) => (
                <StatusBadge
                  domain="pause"
                  status={r.status}
                />
              ),
            },
            { label: "사유", render: (r) => r.reason ?? "—" },
            {
              label: "처리",
              render: (r) =>
                ["SCHEDULED", "ACTIVE"].includes(r.status) ? (
                  <Button
                    variant="warning"
                    onClick={() =>
                      setAction({
                        title: r.status === "SCHEDULED" ? "홀딩 취소" : "홀딩 조기 해제",
                        description: "남은 홀딩 기간만큼 만료일 연장을 되돌립니다.",
                        submitLabel: "홀딩 해제",
                        submitVariant: "warning",
                        danger: true,
                        onSubmit: () => terminate.mutateAsync({ passId: pass.id, pauseId: r.id }),
                      })
                    }
                  >
                    해제
                  </Button>
                ) : (
                  "—"
                ),
            },
          ]}
        />
      </QueryState>
      {action && (
        <ActionDialog
          action={action}
          onClose={() => setAction(null)}
        />
      )}
    </div>
  );
}
export function PaymentsList({
  memberId,
  pass,
  onNavigate,
}: {
  memberId?: number;
  pass?: api.Pass;
  onNavigate: Navigate;
}) {
  const [page, setPage] = useState(1),
    [filters, setFilters] = useState<Values>({}),
    [action, setAction] = useState<Action | null>(null);
  const all = api.useGetPayments(
      {
        memberId,
        method: filterValue(filters, "method") as api.PaymentMethod | undefined,
        refunded: filterValue(filters, "refunded") ? filters.refunded === "true" : undefined,
        paidFrom: filterValue(filters, "from"),
        paidTo: filterValue(filters, "to"),
        page,
        size: PAGE_SIZE,
      },
      { query: { enabled: !pass } },
    ),
    perPass = api.useGetPassPayments(
      pass?.id ?? 0,
      { page, size: PAGE_SIZE },
      { query: { enabled: !!pass } },
    ),
    record = api.useRecordPassPayment(),
    update = api.useUpdatePassPayment(),
    refund = api.useSetPassPaymentRefund(),
    remove = api.useDeletePassPayment();
  const query = pass ? perPass : all;
  const locked = pass?.status === "REFUNDED";
  return (
    <div className="menu-stack">
      {!pass && !memberId && (
        <Filters
          fields={[
            { name: "from", label: "결제 시작일", type: "date" },
            { name: "to", label: "결제 종료일", type: "date" },
            {
              name: "method",
              label: "결제 수단",
              type: "select",
              options: [ALL, ...paymentMethods],
            },
            {
              name: "refunded",
              label: "환불 여부",
              type: "select",
              options: [
                ALL,
                { value: "true", label: "환불 기록" },
                { value: "false", label: "환불 없음" },
              ],
            },
          ]}
          onApply={(v) => {
            setFilters(v);
            setPage(1);
          }}
        />
      )}
      <QueryState query={query}>
        <DataTable
          rows={query.data?.content ?? []}
          pageInfo={query.data?.pageInfo}
          onPage={setPage}
          description={
            pass
              ? locked
                ? "환불 완료된 이용권의 결제 내역입니다."
                : "받은 결제 내역을 기록하고 관리합니다. 환불은 상단 결제 요약에서 처리해 주세요."
              : undefined
          }
          action={
            pass ? (
              <Button
                disabled={locked}
                onClick={() =>
                  setAction({
                    title: "결제 기록",
                    description:
                      "센터에서 받은 결제 내역을 기록합니다. 실제 결제는 진행되지 않습니다.",
                    submitLabel: "저장",
                    fields: paymentFields,
                    initial: {
                      method: "CARD",
                      paidAt: todayInSeoul(),
                      amount: String(pass.unpaidAmount || pass.price),
                    },
                    onSubmit: (v) =>
                      record.mutateAsync({
                        passId: pass.id,
                        data: {
                          method: textValue(v, "method") as api.PaymentMethod,
                          amount: numValue(v, "amount"),
                          paidAt: textValue(v, "paidAt"),
                          memo: textValue(v, "memo"),
                        },
                      }),
                  })
                }
              >
                결제 기록
              </Button>
            ) : undefined
          }
          columns={[
            {
              label: "회원 및 이용권",
              render: (r) => (
                <Button
                  variant="ghost"
                  onClick={() => onNavigate("admin-pass-detail", r.pass.id)}
                >
                  {r.member.name} {r.pass.passProduct.name}
                </Button>
              ),
            },
            { label: "결제일", render: (r) => r.paidAt },
            {
              label: "수단",
              render: (r) => paymentMethods.find((m) => m.value === r.method)?.label,
            },
            { label: "금액", money: true, render: (r) => money(r.amount) },
            {
              label: "상태",
              render: (r) => (
                <StatusBadge
                  domain="paymentRecord"
                  status={r.refunded ? "REFUND_MARKED" : "RECORDED"}
                />
              ),
            },
            { label: "메모", render: (r) => r.memo ?? "—" },
            {
              label: "처리",
              render: (r) =>
                locked ? (
                  "—"
                ) : (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="outline"
                        aria-label={`${r.member.name} 결제 기록 관리`}
                      >
                        관리
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() =>
                          setAction({
                            title: "결제 기록 수정",
                            description: "실제 결제 사실에 맞게 수정합니다.",
                            submitLabel: "결제 기록 저장",
                            fields: paymentFields,
                            initial: {
                              method: r.method,
                              amount: String(r.amount),
                              paidAt: r.paidAt,
                              memo: r.memo ?? "",
                            },
                            onSubmit: (v) =>
                              update.mutateAsync({
                                passId: r.pass.id,
                                paymentId: r.id,
                                data: {
                                  method: textValue(v, "method") as api.PaymentMethod,
                                  amount: numValue(v, "amount"),
                                  paidAt: textValue(v, "paidAt"),
                                  memo: textValue(v, "memo") || null,
                                },
                              }),
                          })
                        }
                      >
                        수정
                      </DropdownMenuItem>
                      {r.refunded && (
                        <DropdownMenuItem
                          onSelect={() =>
                            setAction({
                              title: "환불 표시 해제",
                              description:
                                "이전 방식으로 남긴 결제 기록의 환불 표시를 해제합니다. 환불은 이용권 상세의 '환불 처리'로 진행해 주세요.",
                              submitLabel: "환불 표시 해제",
                              submitVariant: "warning",
                              danger: true,
                              onSubmit: () =>
                                refund.mutateAsync({
                                  passId: r.pass.id,
                                  paymentId: r.id,
                                  data: { refunded: false },
                                }),
                            })
                          }
                        >
                          환불 표시 해제
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() =>
                          setAction({
                            title: "결제 기록 삭제",
                            description:
                              "잘못 등록된 기록만 삭제해 주세요. 결제 합계와 미수금이 다시 계산됩니다.",
                            submitLabel: "기록 삭제",
                            submitVariant: "destructive",
                            danger: true,
                            onSubmit: () =>
                              remove.mutateAsync({ passId: r.pass.id, paymentId: r.id }),
                          })
                        }
                      >
                        삭제
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ),
            },
          ]}
        />
      </QueryState>
      {action && (
        <ActionDialog
          action={action}
          onClose={() => setAction(null)}
        />
      )}
    </div>
  );
}
export function PaymentsPage({ onNavigate }: { onNavigate: Navigate }) {
  return (
    <AdminPage
      title="결제 내역"
      description="전체 회원의 오프라인 결제 및 환불 기록을 조회합니다."
    >
      <HistoricalLedgerTabs>
        <PaymentsList onNavigate={onNavigate} />
      </HistoricalLedgerTabs>
    </AdminPage>
  );
}
