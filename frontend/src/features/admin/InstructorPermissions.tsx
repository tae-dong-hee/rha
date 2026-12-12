import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as api from "@/api/generated/api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog } from "@/components/ui/Dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { QueryState, errorMessage } from "./AdminUI";

function lessonAction(code: string) {
  return code.startsWith("LESSON_CREATE:") || code.startsWith("LESSON_UPDATE:");
}

export function permissionState(
  member: api.Member,
  catalog: api.Permission[],
  initial: string[],
  selected: string[],
) {
  const unavailable = initial.some((code) => !catalog.some((item) => item.code === code));
  const locked = member.status === "RESIGNED" || unavailable;
  const dirty =
    selected.length !== initial.length || selected.some((code) => !initial.includes(code));
  return { unavailable, locked, dirty };
}

export function InstructorPermissionFields({
  member,
  catalog,
  initial,
  selected,
  onChange,
  saving = false,
}: {
  member: api.Member;
  catalog: api.Permission[];
  initial: string[];
  selected: string[];
  onChange: (codes: string[]) => void;
  saving?: boolean;
}) {
  const { locked, unavailable } = permissionState(member, catalog, initial, selected);
  const disabled = locked || saving;
  const groups = [
    { name: "조회 범위", items: catalog.filter((p) => !lessonAction(p.code)) },
    { name: "수업 개설", items: catalog.filter((p) => p.code.startsWith("LESSON_CREATE:")) },
    {
      name: "수업 수정",
      items: catalog.filter((p) => p.code.startsWith("LESSON_UPDATE:")),
      help: "수업 수정에는 공개 상태 변경과 수업 전체 취소가 포함됩니다.",
    },
  ];
  return (
    <section
      className="instructor-permissions"
      aria-label="권한 관리"
    >
      <div className="menu-actions">
        {catalog.some((item) => lessonAction(item.code)) && (
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() =>
              onChange(
                catalog
                  .map((p) => p.code)
                  .filter((code) => lessonAction(code) || selected.includes(code)),
              )
            }
          >
            수업 권한 모두 선택
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={disabled || !selected.length}
          onClick={() => onChange([])}
        >
          전체 해제
        </Button>
        <span aria-live="polite">{selected.length}개 선택</span>
      </div>
      {member.status === "RESIGNED" && (
        <p className="menu-note">퇴사한 강사는 활성화 후 권한을 설정할 수 있습니다.</p>
      )}
      {unavailable && (
        <p className="menu-note">
          현재 목록에 없는 권한이 있어 변경할 수 없습니다. 비활성 수업 유형을 확인해 주세요.
        </p>
      )}
      {groups
        .filter((group) => group.items.length)
        .map((group) => (
          <fieldset
            className="instructor-permission-group"
            key={group.name}
          >
            <legend>{group.name}</legend>
            {group.help && <p className="menu-note">{group.help}</p>}
            {group.items.map(({ code, name, description }) => {
              const id = `instructor-${member.id}-${code}`;
              const help =
                code === "MEMBER_READ"
                  ? "다른 강사의 회원 정보와 예약 내역도 볼 수 있습니다."
                  : !lessonAction(code)
                    ? description
                    : undefined;
              return (
                <Field
                  key={code}
                  orientation="horizontal"
                >
                  <Checkbox
                    id={id}
                    checked={selected.includes(code)}
                    disabled={disabled}
                    aria-describedby={help ? id + "-help" : undefined}
                    onCheckedChange={(checked) =>
                      onChange(
                        checked === true
                          ? [...selected, code]
                          : selected.filter((item) => item !== code),
                      )
                    }
                  />
                  <div>
                    <FieldLabel htmlFor={id}>
                      {code === "MEMBER_READ" ? "전체 회원 조회" : name}
                    </FieldLabel>
                    {help && (
                      <p
                        className="menu-note"
                        id={id + "-help"}
                      >
                        {help}
                      </p>
                    )}
                  </div>
                </Field>
              );
            })}
          </fieldset>
        ))}
    </section>
  );
}

export function InstructorPermissionsDialog({
  member,
  onClose,
}: {
  member: api.Member;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const catalog = api.useGetPermissions();
  const current = api.useGetMemberPermissions(member.id, { query: { refetchOnMount: "always" } });
  const update = api.useUpdateMemberPermissions();
  const [draft, setDraft] = useState<string[]>();
  const initial = current.data?.permissions ?? [];
  const selected = draft ?? initial;
  const { locked, dirty } = permissionState(
    member,
    catalog.data?.permissions ?? [],
    initial,
    selected,
  );
  const canSave =
    catalog.isSuccess &&
    current.isSuccess &&
    !current.isFetching &&
    !catalog.isFetching &&
    dirty &&
    !locked &&
    !update.isPending;
  function save() {
    if (!canSave) return;
    update.mutate(
      { memberId: member.id, data: { permissions: selected } },
      {
        onSuccess: (result) => {
          client.setQueryData(api.getGetMemberPermissionsQueryKey(member.id), result);
          void client.invalidateQueries({ queryKey: api.getGetMemberQueryKey(member.id) });
          void client.invalidateQueries({ queryKey: api.getGetMembersQueryKey() });
          toast.success(member.name + " 강사의 권한을 저장했습니다.");
          onClose();
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  }
  return (
    <Dialog
      dialog={{
        title: member.name + " 강사 권한 설정",
        body: "이 강사에게 허용할 업무를 선택하세요.",
      }}
      onClose={() => {
        if (!update.isPending) onClose();
      }}
      closeLabel="취소"
      footerAction={
        <Button
          disabled={!canSave}
          onClick={save}
        >
          {update.isPending ? "저장 중" : "권한 저장"}
        </Button>
      }
    >
      <QueryState query={catalog}>
        <QueryState query={current}>
          {catalog.data && current.data && (
            <InstructorPermissionFields
              member={member}
              catalog={catalog.data.permissions}
              initial={initial}
              selected={selected}
              onChange={setDraft}
              saving={update.isPending || current.isFetching || catalog.isFetching}
            />
          )}
        </QueryState>
      </QueryState>
    </Dialog>
  );
}
