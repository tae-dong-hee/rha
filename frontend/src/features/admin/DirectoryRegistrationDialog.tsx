import { useState } from "react";
import {
  useGetMemberDirectory,
  useRegisterDirectoryMember,
  type DirectoryGroup,
} from "@/api/generated/api";
import { ApiError } from "@/api/client";
import { Button } from "@/components/ui/button";
import { displayPhone } from "./HistoricalLedger";
import { Dialog } from "@/components/ui/Dialog";
import { Field, FieldLabel, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { errorMessage } from "./AdminUI";
import {
  ManualPassFields,
  blankPass,
  hasManualPass,
  manualInput,
  manualProblem,
} from "./ManualPassFields";

type Props = {
  onClose: () => void;
  onSaved: (name: string, phone: string, group: DirectoryGroup) => void;
  onFind: (phone: string, group: DirectoryGroup) => void;
};

export function DirectoryRegistrationDialog({ onClose, onSaved, onFind }: Props) {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [pass, setPass] = useState(blankPass);
  const withPass = hasManualPass(pass);
  const [problem, setProblem] = useState("");
  const register = useRegisterDirectoryMember();
  const passError = withPass && problem === manualProblem(pass) ? problem : "";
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
            className="min-w-28 max-sm:flex-1"
            form="register-directory-member"
            disabled={register.isPending || duplicate}
          >
            {register.isPending ? "등록 중" : "회원 등록"}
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
          <div className="grid min-w-0 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 max-[360px]:grid-cols-1">
            <Field className="min-w-0">
              <FieldLabel htmlFor="register-name">이름</FieldLabel>
              <Input
                id="register-name"
                className="h-(--control-height)"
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
            <Field className="min-w-0">
              <FieldLabel htmlFor="register-phone">전화번호</FieldLabel>
              <Input
                id="register-phone"
                type="tel"
                className="h-(--control-height) tabular-nums"
                onBlur={() => setContact(displayPhone(phone))}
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
          </div>
          {!passError && (register.isError || problem) && (
            <FieldError
              role="alert"
              ref={(el) => el?.scrollIntoView({ block: "nearest" })}
            >
              {problem || errorMessage(register.error)}
            </FieldError>
          )}
          <div className="min-w-0 border-t pt-4">
            <ManualPassFields
              optional
              error={passError}
              value={pass}
              change={(update) => {
                setPass((previous) => ({ ...previous, ...update }));
                setProblem("");
              }}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            명단에만 저장됩니다. 로그인 계정, 예약용 이용권, 매출은 생성되지 않습니다.
          </p>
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
