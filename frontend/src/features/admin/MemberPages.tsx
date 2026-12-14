import { useQueryClient } from "@tanstack/react-query";
import { InstructorPermissionsDialog, InstructorPermissionFields, permissionState } from "./InstructorPermissions";
import { useDeleteInstructorAction } from "./useDeleteInstructorAction";
import { InstructorGrant } from "./InstructorRegistration";
import { WeeklyHoursForm, weekDays } from "./WeeklyHoursForm";
import { useAllLessonTypes } from "./queries";
import { todayInSeoul } from "@/api/runtime";
import { PAGE_SIZE } from "@/components/ui/Pagination";
import { useState, type CSSProperties } from "react";
import { toast } from "sonner";
import * as api from "@/api/generated/api";
import type { Screen } from "@/app/routes";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/Dialog";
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
  dateTime,
  textValue,
  numValue,
  errorMessage,
  type Values,
  type FormField,
  type Action,
} from "./AdminUI";
import { PassList, PaymentsList } from "./PassPages";
import { SettlementsPage } from "./SettlementPages";
import { ReservationsList } from "./LessonPages";
import { AbsenceList } from "./InstructorPages";
import { showAbsences } from "@/config/access";
import { fallbackInstructorColor } from "@/features/instructor/colors";
export type Navigate = (screen: Screen, id?: number) => void;
const memberStates = [
  ALL,
  { value: "ACTIVE", label: "활성" },
  { value: "INACTIVE", label: "비활성" },
  { value: "WITHDRAWN", label: "탈퇴" },
  { value: "RESIGNED", label: "퇴사" },
];
const instructorStates = [
  ALL,
  { value: "ACTIVE", label: "재직" },
  { value: "INACTIVE", label: "비활성" },
  { value: "RESIGNED", label: "퇴사" },
];
const personFields: FormField[] = [
  { name: "name", label: "이름", required: true, maxLength: 50 },
  {
    name: "phoneNumber",
    label: "휴대전화",
    type: "tel",
    required: true,
    pattern: "01[0-9]{8,9}",
    description: "하이픈 없이 입력해 주세요.",
  },
  { name: "birthDate", label: "생년월일", type: "date", required: true, max: todayInSeoul() },
  { name: "address", label: "주소", maxLength: 200 },
];
const rgbLabel = (hex: string) =>
  `${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}`;

export function MembersPage({
  instructor = false,
  onNavigate,
}: {
  instructor?: boolean;
  onNavigate: Navigate;
}) {
  const [filters, setFilters] = useState<Values>({}),
    [page, setPage] = useState(1),
    [rateInstructorId, setRateInstructorId] = useState<number | null>(null);
  const [savedInstructorId, setSavedInstructorId] = useState<number | null>(null);
  const [permissionInstructor, setPermissionInstructor] = useState<api.Member | null>(null);
  const [colorInstructor, setColorInstructor] = useState<api.Member | null>(null),
    [previewColor, setPreviewColor] = useState("#526B61");
  const queryClient = useQueryClient();
  const updateColor = api.useUpdateInstructorColor();
  const query = api.useGetMembers({
    role: instructor ? "INSTRUCTOR" : "MEMBER",
    keyword: filterValue(filters, "keyword"),
    status: filterValue(filters, "status") as api.MemberStatus | undefined,
    page,
    size: PAGE_SIZE,
  });
  const label = instructor ? "강사" : "회원";
  const openTimetable = (row: api.Member) => onNavigate("admin-instructor-timetable", row.id);
  return (
    <AdminPage
      title={`${label} 관리`}
      description={
        instructor
          ? "강사를 선택하면 담당 수업 시간표를 볼 수 있습니다."
          : "회원의 계정 정보와 이용 현황을 한곳에서 확인합니다."
      }
    >
      <Filters
        fields={[
          { name: "keyword", label: "이름 또는 이메일 검색" },
          {
            name: "status",
            label: instructor ? "강사 구분" : "상태",
            type: "select",
            options: instructor ? instructorStates : memberStates,
          },
        ]}
        action={
          instructor ? (
            <Button onClick={() => onNavigate("admin-instructor-register")}>강사 등록</Button>
          ) : undefined
        }
        onApply={(v) => {
          setFilters(v);
          setPage(1);
        }}
      />
      <QueryState query={query}>
        <DataTable
          tableClassName={instructor ? "roster-table instructor-directory" : undefined}
          rows={query.data?.content ?? []}
          pageInfo={query.data?.pageInfo}
          onPage={setPage}
          onRowClick={instructor ? openTimetable : undefined}
          columns={[
            {
              label: "이름",
              render: (r) => instructor ? (
                <div className="instructor-identity">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="admin-color-trigger"
                    aria-label={`${r.name} 시간표 색상 지정`}
                    onClick={() => {
                      setColorInstructor(r);
                      setPreviewColor(r.instructorColor ?? fallbackInstructorColor(r.id));
                    }}
                  >
                    <span
                      className="admin-instructor-swatch instructor-tone"
                      style={
                        { "--instructor-color": r.instructorColor ?? fallbackInstructorColor(r.id) } as CSSProperties
                      }
                      aria-hidden="true"
                    />
                  </Button>
                  <div>
                    <Button
                      variant="link"
                      className="h-auto px-0 whitespace-normal"
                      aria-label={`${r.name} 강사 시간표 보기`}
                      onClick={() => openTimetable(r)}
                    >
                      <strong>{r.name}</strong>
                    </Button>
                    <div role="status" className="permission-saved">
                      {savedInstructorId === r.id && "권한 저장 완료"}
                    </div>
                  </div>
                </div>
              ) : <strong>{r.name}</strong>,
            },
            { label: "이메일", render: (r) => r.email },
            { label: "휴대전화", render: (r) => r.phoneNumber },
            {
              label: instructor ? "구분" : "상태",
              render: (r) => (
                <StatusBadge
                  domain="member"
                  status={r.status}
                />
              ),
            },
            { label: "등록일", render: (r) => dateTime(r.createdAt) },
            ...(instructor
              ? [{ label: "퇴사일", render: (r: api.Member) => r.resignationDate ?? "—" }]
              : []),
            {
              label: instructor ? "관리" : "상세",
              render: (r) =>
                instructor ? (
                  <div className="menu-actions">
                    <Button
                      variant="outline"
                      aria-label={r.name + " 권한 설정"}
                      onClick={() => {
                        setSavedInstructorId(null);
                        setPermissionInstructor(r);
                      }}
                    >
                      권한 설정
                    </Button>
                    <Button
                      variant="outline"
                      onClick={(event) => {
                        event.stopPropagation();
                        setRateInstructorId(r.id);
                      }}
                    >
                      수당 기준
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={(event) => {
                        event.stopPropagation();
                        onNavigate("admin-instructor-settlements", r.id);
                      }}
                    >
                      정산 내역
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="ghost"
                    onClick={() => onNavigate("admin-member-detail", r.id)}
                    aria-label={`${r.name} 상세 보기`}
                  >
                    상세 보기
                  </Button>
                ),
            },
          ]}
        />
      </QueryState>
      {rateInstructorId !== null && (
        <InstructorPayRatesDialog
          instructorId={rateInstructorId}
          onClose={() => setRateInstructorId(null)}
        />
      )}
      {permissionInstructor && (
        <InstructorPermissionsDialog
          key={permissionInstructor.id}
          member={permissionInstructor}
          onSaved={() => {
            setSavedInstructorId(permissionInstructor.id);
            setPermissionInstructor(null);
          }}
          onClose={() => setPermissionInstructor(null)}
        />
      )}
      {colorInstructor && (
        <Dialog
          dialog={{
            title: `${colorInstructor.name} 시간표 색상 지정`,
            body: "저장하면 관리자, 강사, 회원의 시간표에 같은 색이 표시됩니다.",
          }}
          onClose={() => setColorInstructor(null)}
          closeLabel="취소"
          footerAction={
            <Button
              disabled={updateColor.isPending}
              onClick={async () => {
                try {
                  await updateColor.mutateAsync({ memberId: colorInstructor.id, data: { color: previewColor } });
                  await queryClient.invalidateQueries();
                  toast.success("색상을 저장했습니다.");
                  setColorInstructor(null);
                } catch (error) {
                  toast.error(errorMessage(error));
                }
              }}
            >
              색상 저장
            </Button>
          }
        >
          <div className="menu-stack">
            <label
              className="admin-color-picker"
              htmlFor="instructor-color"
            >
              <span>지정 색상</span>
              <input
                id="instructor-color"
                type="color"
                value={previewColor}
                onChange={(event) => setPreviewColor(event.target.value.toUpperCase())}
              />
              <span className="admin-color-value">
                RGB {rgbLabel(previewColor)} {previewColor.toUpperCase()}
              </span>
            </label>
          </div>
        </Dialog>
      )}
    </AdminPage>
  );
}
function InstructorPayRatesDialog({
  instructorId,
  onClose,
}: {
  instructorId: number;
  onClose: () => void;
}) {
  return (
    <Dialog dialog={{ title: "강사 수당 기준", body: "수업 유형별 한 회당 단가를 등록하거나 수정합니다." }} onClose={onClose}>
      <InstructorPayRatesForm instructorId={instructorId} onSaved={onClose} />
    </Dialog>
  );
}
function InstructorPayRatesForm({ instructorId, onSaved }: { instructorId: number; onSaved?: () => void }) {
  const query = api.useGetPayRates(instructorId),
    types = useAllLessonTypes({ size: 100 }),
    save = api.useUpdatePayRates();
  return (
      <QueryState query={query}>
        <QueryState query={types}>
          {query.data && (
            <AdminForm
              key={`${instructorId}-${JSON.stringify(query.data)}-${JSON.stringify(types.data)}`}
              fields={(types.data?.content ?? []).flatMap((type) => [
                {
                  name: `enabled-${type.id}`,
                  label: `${type.name} 단가 사용`,
                  type: "checkbox" as const,
                },
                {
                  name: `price-${type.id}`,
                  label: `${type.name} 단가 (원)`,
                  type: "money" as const,
                  min: 0,
                },
              ])}
              initial={Object.fromEntries(
                (types.data?.content ?? []).flatMap((type) => {
                  const rate = query.data!.payRates.find((item) => item.lessonType.id === type.id);
                  return [
                    [`enabled-${type.id}`, !!rate],
                    [`price-${type.id}`, String(rate?.unitPrice ?? 0)],
                  ];
                }),
              )}
              submitLabel="수당 기준 저장"
              onSubmit={async (values) => {
                const payRates = (types.data?.content ?? [])
                  .filter((type) => values[`enabled-${type.id}`])
                  .map((type) => ({
                    lessonTypeId: type.id,
                    unitPrice: numValue(values, `price-${type.id}`),
                  }));
                await save.mutateAsync({ memberId: instructorId, data: { payRates } });
                onSaved?.();
              }}
            />
          )}
        </QueryState>
      </QueryState>
  );
}
export function MemberDetail({
  id,
  instructor = false,
  onNavigate,
}: {
  id: number;
  instructor?: boolean;
  onNavigate: Navigate;
}) {
  const query = api.useGetMember(id),
    update = api.useUpdateMember(),
    change = api.useChangeMemberStatus();
  const [action, setAction] = useState<Action | null>(null);
  const requestReset = api.useRequestPasswordReset();
  const deleteInstructor = useDeleteInstructorAction();
  const [grantMemberId, setGrantMemberId] = useState<number | null>(null);
  const [showPayRateDialog, setShowPayRateDialog] = useState(false);
  const p = query.data;
  return (
    <AdminPage
      className={instructor ? "instructor-detail" : undefined}
      title={p ? `${p.name} ${instructor ? "강사" : "회원"} 상세` : "정보 불러오는 중"}
      description="기본 정보와 관련 업무를 확인합니다."
      action={
        <Button
          variant="ghost"
          onClick={() => onNavigate(instructor ? "admin-instructors" : "admin-members")}
        >
          목록으로
        </Button>
      }
    >
      <QueryState query={query}>
        {p && (
          <>
            <MenuPanel
              title="계정 정보"
              className="admin-account-panel"
              action={
                <div className="menu-actions">
                  <Button
                    variant="outline"
                    onClick={() =>
                      setAction({
                        title: "기본 정보 수정",
                        description: "이메일은 변경할 수 없습니다.",
                        submitLabel: "정보 저장",
                        fields: personFields,
                        initial: {
                          name: p.name,
                          phoneNumber: p.phoneNumber,
                          birthDate: p.birthDate,
                          address: p.address ?? "",
                        },
                        onSubmit: (v) =>
                          update.mutateAsync({
                            memberId: id,
                            data: {
                              name: textValue(v, "name").trim(),
                              phoneNumber: textValue(v, "phoneNumber"),
                              birthDate: textValue(v, "birthDate"),
                              address: textValue(v, "address") || null,
                            },
                          }),
                      })
                    }
                  >
                    정보 수정
                  </Button>
                  {!instructor && p.role === "MEMBER" && p.status === "ACTIVE" && (
                    <Button variant="outline" onClick={() => setGrantMemberId(p.id)}>
                      권한 부여
                    </Button>
                  )}
                  {instructor && p.role === "INSTRUCTOR" && p.status === "ACTIVE" && (
                    <Button
                      variant="outline"
                      onClick={() =>
                        setAction({
                          title: "비밀번호 설정 메일 발송",
                          description: `${p.email}로 설정 링크를 보냅니다. 이전 링크는 만료되며, 강사가 직접 새 비밀번호를 설정할 때까지 기존 비밀번호는 유지됩니다.`,
                          submitLabel: "메일 발송",
                          onSubmit: () => requestReset.mutateAsync({ data: { email: p.email } }),
                        })
                      }
                    >
                      비밀번호 설정 메일 보내기
                    </Button>
                  )}
                  <Button
                    variant={p.status === "ACTIVE" ? "warning" : "outline"}
                    onClick={() =>
                      setAction({
                        title: "계정 상태 변경",
                        description:
                          p.status === "ACTIVE"
                            ? "비활성 계정은 로그인할 수 없습니다. 강사는 시작 전 담당 수업이 없어야 합니다."
                            : "계정을 활성화합니다. 퇴사했던 강사의 권한은 자동으로 복구되지 않습니다.",
                        submitLabel: p.status === "ACTIVE" ? "비활성화" : "활성화",
                        submitVariant: p.status === "ACTIVE" ? "warning" : "default",
                        danger: true,
                        onSubmit: () =>
                          change.mutateAsync({
                            memberId: id,
                            data: { status: p.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" },
                          }),
                      })
                    }
                  >
                    상태 변경
                  </Button>
                  {instructor && p.role === "INSTRUCTOR" && p.status === "RESIGNED" && (
                    <Button
                      variant="destructive"
                      onClick={() =>
                        setAction(deleteInstructor(p, () => onNavigate("admin-instructors")))
                      }
                    >
                      강사 삭제
                    </Button>
                  )}
                </div>
              }
            >
              <Facts
                items={[
                  ["이름", p.name],
                  ["이메일", p.email],
                  ["휴대전화", p.phoneNumber],
                  ["생년월일", p.birthDate],
                  ["주소", p.address],
                  ["등록 시각", dateTime(p.createdAt)],
                  [
                    "계정 상태",
                    <StatusBadge
                      domain="member"
                      status={p.status}
                    />,
                  ],
                  ...(instructor
                    ? [["퇴사일", p.resignationDate ?? "미등록"] as [string, string]]
                    : []),
                ]}
              />
              {instructor && (
                <div className="menu-actions admin-instructor-detail-actions">
                  <Button onClick={() => onNavigate("admin-resignations", id)}>퇴사 관리</Button>
                  <Button onClick={() => setShowPayRateDialog(true)}>수당 기준</Button>
                </div>
              )}
            </MenuPanel>
            {grantMemberId === p.id && p.role === "MEMBER" && p.status === "ACTIVE" && (
              <InstructorGrant member={p} onNavigate={onNavigate} onClose={() => setGrantMemberId(null)} />
            )}
            {instructor ? (
              <Tabs defaultValue="settings" className="menu-tabs">
                <TabsList>
                  <TabsTrigger value="settings">운영 설정</TabsTrigger>
                  {showAbsences && <TabsTrigger value="absences">부재 내역</TabsTrigger>}
                  <TabsTrigger value="settlements">정산 내역</TabsTrigger>
                </TabsList>
                <TabsContent value="settings" className="instructor-settings-tab">
                  <InstructorSettings member={p} />
                </TabsContent>
                {showAbsences && (
                  <TabsContent value="absences">
                    <AbsenceList instructorId={id} onNavigate={onNavigate} />
                  </TabsContent>
                )}
                <TabsContent value="settlements">
                  <SettlementsPage instructorId={id} onNavigate={onNavigate} embedded />
                </TabsContent>
              </Tabs>
            ) : (
              <Tabs
                defaultValue="passes"
                className="menu-tabs"
              >
                <TabsList>
                  <TabsTrigger value="passes">이용권</TabsTrigger>
                  <TabsTrigger value="reservations">예약 및 출결</TabsTrigger>
                  <TabsTrigger value="payments">결제 내역</TabsTrigger>
                </TabsList>
                <TabsContent value="passes">
                  <PassList
                    memberId={id}
                    onNavigate={onNavigate}
                  />
                </TabsContent>
                <TabsContent value="reservations">
                  <ReservationsList
                    memberId={id}
                    onNavigate={onNavigate}
                  />
                </TabsContent>
                <TabsContent value="payments">
                  <PaymentsList
                    memberId={id}
                    onNavigate={onNavigate}
                  />
                </TabsContent>
              </Tabs>
            )}
          </>
        )}
      </QueryState>
      {action && (
        <ActionDialog
          action={action}
          onClose={() => setAction(null)}
        />
      )}{" "}
      {showPayRateDialog && (
        <InstructorPayRatesDialog
          instructorId={id}
          onClose={() => setShowPayRateDialog(false)}
        />
      )}
    </AdminPage>
  );
}
function InstructorSettings({ member }: { member: api.Member }) {
  const catalog = api.useGetPermissions();
  const permissions = api.useGetMemberPermissions(member.id);
  const availability = api.useGetInstructorAvailability(member.id);
  return (
    <QueryState query={catalog}>
      <QueryState query={permissions}>
        <QueryState query={availability}>
          {catalog.data && permissions.data && availability.data && (
            <InstructorSettingsForm
              key={`${member.id}-${JSON.stringify(permissions.data)}-${JSON.stringify(availability.data)}`}
              member={member}
              catalog={catalog.data.permissions}
              initialPermissions={permissions.data.permissions}
              initialSlots={availability.data.slots}
            />
          )}
        </QueryState>
      </QueryState>
    </QueryState>
  );
}
function InstructorSettingsForm({ member, catalog, initialPermissions, initialSlots }: {
  member: api.Member;
  catalog: api.Permission[];
  initialPermissions: string[];
  initialSlots: api.AvailabilitySlot[];
}) {
  const [permissions, setPermissions] = useState(initialPermissions);
  const [action, setAction] = useState<Action | null>(null);
  const savePermissions = api.useUpdateMemberPermissions();
  const saveAvailability = api.useUpdateInstructorAvailability();
  const { locked, dirty } = permissionState(member, catalog, initialPermissions, permissions);

  return (
    <>
      <MenuPanel title="운영 설정" className="instructor-settings-panel">
        <WeeklyHoursForm
          variant="settings"
          externalDirty={!locked && dirty}
          multiple
          initial={weekDays.map((dayOfWeek) => {
            const slots = initialSlots.filter((slot) => slot.dayOfWeek === dayOfWeek);
            return { dayOfWeek, enabled: slots.length > 0, slots: slots.length ? slots : [{ startTime: "09:00", endTime: "21:00" }] };
          })}
          before={
            <div>
              <h3>권한 관리</h3>
              <InstructorPermissionFields member={member} catalog={catalog} initial={initialPermissions}
                selected={permissions} onChange={setPermissions} />
            </div>
          }
          submitLabel="변경사항 저장"
          onSubmit={async (days) => {
            const slots = days.filter((day) => day.enabled).flatMap((day) => day.slots.map((slot) => ({ ...slot, dayOfWeek: day.dayOfWeek })));
            const permissionsChanged = !locked && dirty;
            let permissionsSaved = false;
            setAction({
              title: "운영 설정 저장",
              description: "선택한 권한과 수업 가능시간을 적용합니다. 해제한 권한은 회수되며, 가능시간 변경은 이후 수업 개설과 수정에 적용됩니다.",
              submitLabel: "설정 저장",
              danger: true,
              content: <Facts items={[
                ["권한", permissions.map((code) => catalog.find((item) => item.code === code)?.name ?? code).join(", ") || "없음"],
                ...days.map((day) => [
                  `${["월", "화", "수", "목", "금", "토", "일"][weekDays.indexOf(day.dayOfWeek)]}요일`,
                  day.enabled ? day.slots.map((slot) => `${slot.startTime} ~ ${slot.endTime}`).join(", ") : "수업 불가",
                ] as [string, string]),
              ]} />,
              onSubmit: async () => {
                if (permissionsChanged && !permissionsSaved) {
                  await savePermissions.mutateAsync({ memberId: member.id, data: { permissions } });
                  permissionsSaved = true;
                }
                try {
                  await saveAvailability.mutateAsync({ memberId: member.id, data: { slots } });
                } catch (error) {
                  throw new Error(`${permissionsSaved ? "권한은 저장됐지만 수업 가능시간을 저장하지 못했습니다. 다시 저장해 주세요. " : "수업 가능시간을 저장하지 못했습니다. "}${errorMessage(error)}`);
                }
              },
            });
          }}
        />
      </MenuPanel>
      {action && <ActionDialog action={action} onClose={() => setAction(null)} />}
    </>
  );
}
