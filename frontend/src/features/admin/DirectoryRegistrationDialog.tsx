import { useState } from "react";
import {
  useGetMemberDirectory,
  useRegisterDirectoryMember,
  type DirectoryGroup,
} from "@/api/generated/api";
import { ApiError } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog } from "@/components/ui/Dialog";
import { Field, FieldLabel, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { errorMessage } from "./AdminUI";
import { ManualPassFields, blankPass, manualInput, manualProblem } from "./ManualPassFields";

type Props = {
  onClose: () => void;
  onSaved: (name: string, phone: string, group: DirectoryGroup) => void;
  onFind: (phone: string, group: DirectoryGroup) => void;
};

export function DirectoryRegistrationDialog({ onClose, onSaved, onFind }: Props) {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [withPass, setWithPass] = useState(false);
  const [pass, setPass] = useState(blankPass);
  const [problem, setProblem] = useState("");
  const register = useRegisterDirectoryMember();
  const phone = contact.replace(/[\s-]/g, "");
  const duplicate =
    register.error instanceof ApiError && register.error.problem.code === "DIRECTORY_PHONE_EXISTS";
  const existing = useGetMemberDirectory(
    { group: "UNKNOWN", keyword: phone, page: 1, size: 1 },
    { query: { enabled: duplicate } },
  );
  const counts = existing.data?.counts;
  const match =
    counts && (["CURRENT", "ENDED", "UNKNOWN"] as const).find((group) => counts[group] > 0);

  function submit() {
    if (register.isPending || duplicate) return;
    const error = !name.trim()
      ? "이름을 입력해 주세요."
      : !/^01[0-9]{8,9}$/.test(phone)
        ? "휴대폰 번호 10~11자리를 확인해 주세요."
        : withPass
          ? manualProblem(pass)
          : "";
    setProblem(error);
    if (error) return;
    register.mutate(
      { data: { name: name.trim(), phone, ...(withPass && { pass: manualInput(pass) }) } },
      {
        onSuccess: (result) => onSaved(name.trim(), phone, result.group),
      },
    );
  }
  return (
    <Dialog
      dialog={{ title: "회원 등록", body: "회원 명단에 이름과 휴대폰 번호로 등록합니다." }}
      onClose={() => {
        if (!register.isPending) onClose();
      }}
      closeLabel="취소"
      footerAction={
        duplicate && match ? (
          <Button onClick={() => onFind(phone, match)}>기존 회원 보기</Button>
        ) : (
          <Button
            type="submit"
            form="register-directory-member"
            disabled={register.isPending || duplicate}
          >
            {register.isPending ? "등록 중" : "등록"}
          </Button>
        )
      }
    >
      <form
        id="register-directory-member"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <fieldset
          disabled={register.isPending}
          className="grid min-w-0 gap-4"
        >
          <Field>
            <FieldLabel htmlFor="register-name">이름</FieldLabel>
            <Input
              id="register-name"
              value={name}
              maxLength={50}
              required
              autoComplete="off"
              placeholder="회원 이름"
              onChange={(e) => {
                setName(e.target.value);
                setProblem("");
              }}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="register-phone">전화번호</FieldLabel>
            <Input
              id="register-phone"
              type="tel"
              autoComplete="off"
              value={contact}
              placeholder="010-0000-0000"
              maxLength={15}
              required
              onChange={(e) => {
                setContact(e.target.value);
                setProblem("");
                register.reset();
              }}
            />
          </Field>
          <div className="grid gap-2 border-t pt-4">
            <FieldLabel
              htmlFor="register-pass"
              className="cursor-pointer py-1"
            >
              <Checkbox
                id="register-pass"
                checked={withPass}
                onCheckedChange={(v) => {
                  setWithPass(v === true);
                  setProblem("");
                }}
              />
              이용권 함께 입력
            </FieldLabel>
            {withPass ? (
              <ManualPassFields
                value={pass}
                change={(update) => {
                  setPass((previous) => ({ ...previous, ...update }));
                  setProblem("");
                }}
              />
            ) : (
              <p className="text-xs text-muted-foreground">
                이용권은 등록 후 ‘확인 필요’에서 입력할 수 있습니다.
              </p>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            회원 관리용으로 등록합니다. 로그인 계정, 예약용 이용권, 결제 내역은 생성되지 않습니다.
          </p>
          {(register.isError || problem) && (
            <FieldError role="alert">{problem || errorMessage(register.error)}</FieldError>
          )}
          {duplicate && existing.isError && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void existing.refetch()}
            >
              기존 회원 다시 찾기
            </Button>
          )}
        </fieldset>
      </form>
    </Dialog>
  );
}
