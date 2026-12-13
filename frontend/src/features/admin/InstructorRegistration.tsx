import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import * as api from "@/api/generated/api";
import { MenuPanel } from "@/components/layout/MenuPanel";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog } from "@/components/ui/Dialog";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { EmailVerificationPage } from "@/features/auth/pages/EmailVerificationPage";
import { SignUpForm } from "@/features/auth/pages/SignUpPage";
import type { VerifiedEmail } from "@/features/auth/preview";
import { AdminPage, Facts, errorMessage } from "./AdminUI";
import type { Navigate } from "./MemberPages";

export function InstructorRegistration({
  adminId,
  onNavigate,
}: {
  adminId: number;
  onNavigate: Navigate;
}) {
  const client = useQueryClient();
  const [verified, setVerified] = useState<VerifiedEmail>();
  const [member, setMember] = useState<api.Member>();
  const back = () => onNavigate("admin-instructors");

  return (
    <AdminPage
      title="강사 등록"
      description="이메일 인증과 비밀번호 설정을 마친 회원에게 강사 권한을 부여합니다."
      action={
        <Button
          variant="ghost"
          onClick={back}
        >
          목록으로
        </Button>
      }
    >
      <div className="instructor-registration">
        <MenuPanel
          title={
            member
              ? "3 / 3 권한 부여"
              : verified
                ? "2 / 3 기본 정보와 비밀번호 설정"
                : "1 / 3 이메일 인증"
          }
        >
          {member ? (
            <InstructorGrant
              member={member}
              onNavigate={onNavigate}
            />
          ) : verified ? (
            <SignUpForm
              verified={verified}
              onVerify={() => setVerified(undefined)}
              onComplete={(created) => {
                setVerified(undefined);
                setMember(created);
                void client.invalidateQueries({ queryKey: api.getGetMemberDirectoryQueryKey() });
                void client.invalidateQueries({ queryKey: api.getGetMembersQueryKey() });
                void client.invalidateQueries({ queryKey: api.getGetMembersInfiniteQueryKey() });
              }}
            />
          ) : (
            <div className="menu-stack">
              <EmailVerificationPage adminId={adminId} onVerified={setVerified} />
              <p className="menu-note">
                이미 가입했다면 회원 상세에서 권한을 부여하세요. 이용권이 없는 신규 회원은 회원
                관리의 ‘확인 필요’에서 찾을 수 있습니다.
              </p>
              <Button
                variant="outline"
                onClick={() => onNavigate("admin-members")}
              >
                기존 회원 찾기
              </Button>
            </div>
          )}
        </MenuPanel>
      </div>
    </AdminPage>
  );
}

export function InstructorGrant({
  member,
  onNavigate,
  onClose,
}: {
  member: api.Member;
  onClose?: () => void;
  onNavigate: Navigate;
}) {
  const client = useQueryClient();
  const [checked, setChecked] = useState(false);
  const update = api.useUpdateMember();
  const canGrant =
    checked && member.role === "MEMBER" && member.status === "ACTIVE" && !update.isPending;
  function grant() {
    if (!canGrant) return;
    update.mutate(
      { memberId: member.id, data: { role: "INSTRUCTOR" } },
      {
        onSuccess: (instructor) => {
          client.setQueryData(api.getGetMemberQueryKey(instructor.id), instructor);
          void client.invalidateQueries();
          toast.success("강사 권한을 부여했습니다. 다시 로그인하면 강사 화면이 열립니다.");
          onNavigate("admin-instructor-detail", instructor.id);
        },
      },
    );
  }

  const fields = (
    <div className="menu-stack">
      <Facts
        items={[
          ["이름", member.name],
          ["이메일", member.email],
        ]}
      />
      <Field orientation="horizontal">
        <Checkbox
          id="grant-instructor"
          checked={checked}
          disabled={update.isPending}
          aria-describedby="grant-instructor-note"
          onCheckedChange={(value) => setChecked(value === true)}
        />
        <FieldContent>
          <FieldLabel htmlFor="grant-instructor">강사</FieldLabel>
          <FieldDescription id="grant-instructor-note">
            저장하면 회원에서 강사로 변경됩니다. 본인 수업과 예약자를 조회하고 출결을 처리할 수
            있습니다.
          </FieldDescription>
        </FieldContent>
      </Field>
      <p className="menu-note">저장하지 않고 나가면 회원으로 유지됩니다.</p>
      {update.isError && (
        <p
          role="alert"
          className="text-destructive"
        >
          {errorMessage(update.error)}
        </p>
      )}
    </div>
  );
  const submit = (
    <Button
      disabled={!canGrant}
      onClick={grant}
    >
      {update.isPending ? "저장 중…" : "강사 권한 저장"}
    </Button>
  );
  if (!onClose)
    return (
      <div className="menu-stack">
        {fields}
        {submit}
      </div>
    );
  return (
    <Dialog
      dialog={{ title: "권한 부여", body: "회원의 계정을 강사로 변경합니다." }}
      onClose={() => {
        if (!update.isPending) onClose();
      }}
      closeLabel="취소"
      footerAction={submit}
    >
      {fields}
    </Dialog>
  );
}
