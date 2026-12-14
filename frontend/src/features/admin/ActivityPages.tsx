import { AdminReservationDialog } from "./AdminReservationDialog";
import { useAllMembers } from "./queries";
import { PAGE_SIZE } from "@/components/ui/Pagination";
import { useState } from "react";
import * as api from "@/api/generated/api";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/Dialog";
import {
  AdminPage,
  DataTable,
  QueryState,
  Filters,
  Facts,
  ALL,
  options,
  filterValue,
  money,
  dateTime,
  dayStart,
  dayEnd,
  textValue,
  type Values,
} from "./AdminUI";
import type { Navigate } from "./MemberPages";
import type { Screen } from "@/app/routes";
import { showAbsences } from "@/config/access";
import { displayCancelReason } from "./adminUtils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const ACTIVITY_PAGE_SIZES = [PAGE_SIZE, 20, 50, 100];
const moneyFields = new Set([
  "price",
  "amount",
  "unitPrice",
  "totalAmount",
  "paidAmount",
  "unpaidAmount",
  "refundedAmount",
]);
const changeValue = (field: string, value?: string | null) =>
  value != null && moneyFields.has(field) && /^-?\d+$/.test(value)
    ? money(Number(value))
    : field === "reason" && value
      ? displayCancelReason(value)
      : (value ?? "—");

export function ActivityList({
  targetType,
  targetId,
  onNavigate,
}: {
  targetType?: string;
  targetId?: number;
  onNavigate: Navigate;
}) {
  const [filters, setFilters] = useState<Values>({}),
    [page, setPage] = useState(1),
    [size, setSize] = useState(targetType ? PAGE_SIZE : ACTIVITY_PAGE_SIZES[0]),
    [selected, setSelected] = useState<api.ActivityLog | null>(null);
  const [reservationId, setReservationId] = useState<number | null>(null);
  const catalog = api.useGetActivityLogActions(),
    members = useAllMembers({ size: 100 });
  const query = api.useGetActivityLogs({
    targetType: targetType ?? filterValue(filters, "targetType"),
    targetId: targetId ?? (filterValue(filters, "targetId") ? Number(filters.targetId) : undefined),
    category: filterValue(filters, "category"),
    action: filterValue(filters, "action"),
    actorId: filterValue(filters, "actorId") ? Number(filters.actorId) : undefined,
    actorRole: filterValue(filters, "actorRole") as api.MemberRole | undefined,
    subjectMemberId: filterValue(filters, "subjectMemberId")
      ? Number(filters.subjectMemberId)
      : undefined,
    from: dayStart(textValue(filters, "from")),
    to: dayEnd(textValue(filters, "to")),
    order: filters.order === "ASC" ? "ASC" : "DESC",
    page,
    size,
  });
  const isPermissionNotice = (row: api.ActivityLog) =>
    query.data?.scope === "OPERATIONS" && row.action === "PERMISSIONS_UPDATED";
  const categories = (catalog.data?.categories ?? []).filter(
    (c) => showAbsences || c.code !== "ABSENCE",
  );
  const rows = (query.data?.content ?? [])
    .filter(
      (row) =>
        showAbsences ||
        (row.category !== "ABSENCE" &&
          row.targetType !== "ABSENCE" &&
          !row.action.startsWith("ABSENCE_")),
    )
    .map((row) => {
      if (showAbsences) return row;
      const summary = row.summary
        .replace(/^부재 승인으로 수업 /, "강사 일정 변경으로 수업 ")
        .replace(/ \(부재 (\d+)건 자동 취소\)$/, " (일정 $1건 자동 취소)");
      return summary === row.summary ? row : { ...row, summary };
    });
  const links: Record<string, Screen> = {
    MEMBER: "admin-member-detail",
    LESSON: "admin-lesson-detail",
    PASS: "admin-pass-detail",
    SETTLEMENT: "admin-settlement-detail",
    ABSENCE: "admin-absence-detail",
  };
  const linkLabels: Record<string, string> = {
    MEMBER: "회원 상세 보기",
    LESSON: "수업 상세 보기",
    PASS: "이용권 상세 보기",
    SETTLEMENT: "정산 상세 보기",
    ABSENCE: "부재 상세 보기",
  };
  const relatedScreen = selected?.targetType ? links[selected.targetType] : undefined;
  return (
    <div className="menu-stack">
      {!targetType && (
        <Filters
          action={
            <Select
              value={String(size)}
              onValueChange={(value) => {
                setSize(Number(value));
                setPage(1);
              }}
            >
              <SelectTrigger
                aria-label="페이지당 표시 개수"
                className="admin-page-size"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="admin-select-popup">
                {ACTIVITY_PAGE_SIZES.map((option) => (
                  <SelectItem
                    key={option}
                    value={String(option)}
                  >
                    {option}개씩 보기
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
          fields={[
            { name: "from", label: "발생 시작일", type: "date" },
            { name: "to", label: "발생 종료일", type: "date" },
            {
              name: "category",
              label: "카테고리",
              type: "select",
              options: [ALL, ...categories.map((c) => ({ value: c.code, label: c.name }))],
            },
            {
              name: "action",
              label: "행위",
              type: "select",
              options: [
                ALL,
                ...Array.from(
                  new Map(
                    categories.flatMap((c) =>
                      c.actions.map((a) => [a.code, { value: a.code, label: a.name }] as const),
                    ),
                  ).values(),
                ),
              ],
            },
            {
              name: "actorId",
              label: "행위자",
              type: "search",
              options: [ALL, ...options(members.data?.content)],
            },
            {
              name: "actorRole",
              label: "행위자 역할",
              type: "select",
              options: [
                ALL,
                { value: "ADMIN", label: "관리자" },
                { value: "INSTRUCTOR", label: "강사" },
                { value: "MEMBER", label: "회원" },
              ],
            },
            {
              name: "subjectMemberId",
              label: "영향받은 회원",
              type: "search",
              options: [ALL, ...options(members.data?.content.filter((m) => m.role === "MEMBER"))],
            },
            {
              name: "targetType",
              label: "대상 종류",
              type: "select",
              options: [
                ALL,
                ...Object.entries({
                  MEMBER: "회원",
                  LESSON: "수업",
                  RESERVATION: "예약",
                  PASS: "이용권",
                  SETTLEMENT: "정산",
                  ...(showAbsences ? { ABSENCE: "부재" } : {}),
                  ROOM: "룸",
                  PASS_PRODUCT: "상품",
                }).map(([value, label]) => ({ value, label })),
              ],
            },
            { name: "targetId", label: "대상 ID", type: "number", min: 1 },
          ]}
          onApply={(v) => {
            if (v.targetId && !filterValue(v, "targetType"))
              throw new Error("대상 ID는 대상 종류와 함께 조회해 주세요.");
            setFilters(v);
            setPage(1);
          }}
        />
      )}
      <QueryState query={query}>
        <DataTable
          description={
            query.data?.scope === "SYSTEM" ? (
              <>
                <strong>시스템 관리자</strong> 계정 인증, 권한 변경 상세와 운영 이력을 모두 조회할
                수 있습니다.
              </>
            ) : query.data?.scope === "OPERATIONS" ? (
              <>
                <strong>관리자</strong> 로그인, 로그인 실패, 로그아웃, 비밀번호 변경과 재설정 이력은
                시스템 관리자만 볼 수 있습니다. 권한 변경은 본인 계정의 변경 사실과 시각만
                표시합니다.
              </>
            ) : undefined
          }
          rows={rows}
          pageInfo={query.data?.pageInfo}
          onPage={setPage}
          columns={[
            {
              label: "발생 시각",
              sort: {
                direction: filters.order === "ASC" ? "asc" : "desc",
                onToggle: () => {
                  setFilters((current) => ({
                    ...current,
                    order: current.order === "ASC" ? "DESC" : "ASC",
                  }));
                  setPage(1);
                },
              },
              render: (r) => dateTime(r.occurredAt),
            },
            {
              label: "행위자",
              render: (r) => (isPermissionNotice(r) ? "—" : (r.actor?.name ?? "시스템")),
            },
            { label: "행위", render: (r) => r.actionName },
            { label: "내용", render: (r) => r.summary },
            { label: "영향받은 회원", render: (r) => r.subjectMember?.name ?? "—" },
            {
              label: "상세",
              render: (r) =>
                isPermissionNotice(r) ? (
                  "—"
                ) : (
                  <div className="menu-actions">
                    <Button
                      variant="ghost"
                      onClick={() => setSelected(r)}
                    >
                      변경 내역
                    </Button>
                    {r.targetType === "RESERVATION" && r.targetId != null && (
                      <Button
                        variant="outline"
                        onClick={() => setReservationId(r.targetId!)}
                      >
                        해당 예약 보기
                      </Button>
                    )}
                  </div>
                ),
            },
          ]}
        />
      </QueryState>
      {reservationId !== null && (
        <AdminReservationDialog
          reservationId={reservationId}
          onClose={() => setReservationId(null)}
          onOpenLesson={(lessonId) => {
            setReservationId(null);
            onNavigate("admin-lesson-detail", lessonId);
          }}
        />
      )}
      {selected && (
        <Dialog
          dialog={{ title: "활동 이력 상세", body: selected.summary }}
          onClose={() => setSelected(null)}
          footerAction={
            !targetType && relatedScreen && selected.targetId ? (
              <Button
                variant="outline"
                onClick={() => {
                  onNavigate(relatedScreen, selected.targetId!);
                  setSelected(null);
                }}
              >
                {linkLabels[selected.targetType!]}
              </Button>
            ) : undefined
          }
        >
          <div className="menu-stack">
            <Facts
              items={[
                ["발생 시각", dateTime(selected.occurredAt)],
                ["행위자", selected.actor?.name ?? "시스템"],
                ["행위", selected.actionName],
                ["내용", selected.summary],
              ]}
            />
            <DataTable
              rows={selected.changes.map((c, id) => ({ ...c, id }))}
              empty="변경 전후 값이 없는 활동입니다"
              columns={[
                {
                  label: "항목",
                  render: (c) =>
                    (
                      ({
                        remainingCount: "잔여 횟수",
                        totalCount: "총 횟수",
                        endDate: "만료일",
                        status: "상태",
                        name: "이름",
                        price: "금액",
                        amount: "금액",
                        unitPrice: "단가",
                        totalAmount: "정산 금액",
                        paidAmount: "결제 금액",
                        unpaidAmount: "미수금",
                        refundedAmount: "환불 금액",
                        permissions: "권한",
                        role: "계정 역할",
                        instructor: "강사",
                        title: "수업명",
                      }) as Record<string, string>
                    )[c.field] ?? c.field,
                },
                { label: "변경 전", render: (c) => changeValue(c.field, c.before) },
                { label: "변경 후", render: (c) => changeValue(c.field, c.after) },
              ]}
            />
          </div>
        </Dialog>
      )}
    </div>
  );
}
export function ActivityPage({ onNavigate }: { onNavigate: Navigate }) {
  return (
    <AdminPage
      title="활동 이력"
      description="운영 변경 내역과 변경 전후 값을 확인합니다. 기록은 수정하거나 삭제할 수 없습니다."
    >
      <ActivityList onNavigate={onNavigate} />
    </AdminPage>
  );
}
