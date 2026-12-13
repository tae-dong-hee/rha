import * as api from "@/api/generated/api";
import { mocksEnabled } from "@/api/runtime";
import { clearPendingEmail, pendingEmail, rememberEmail } from "../pendingEmail";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { AuthField, AuthLayout } from "../components/AuthLayout";
import { authPreview, emailRule, errorMessage, previewDelay, type VerifiedEmail } from "../preview";

export function EmailVerificationPage({
  adminId,
  onLogin,
  onVerified,
}: {
  adminId?: number;
  onLogin?: () => void;
  onVerified: (value: VerifiedEmail) => void;
}) {
  const request = api.useRequestEmailVerification(),
    confirm = api.useConfirmEmailVerification({ mutation: { gcTime: 0 } });
  const [sentEmail, setSentEmail] = useState(() => {
    const saved = pendingEmail(adminId);
    return saved?.screen === "verify" ? saved.email : "";
  });
  const [manual, setManual] = useState(false);
  const enteringCode = !!sentEmail || manual;
  const [demoCode, setDemoCode] = useState("");
  const [error, setError] = useState("");
  const [resending, setResending] = useState(false);
  const {
    register,
    handleSubmit,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<{ email: string; code: string }>({
    mode: "onTouched",
    shouldUnregister: true,
    defaultValues: { email: sentEmail },
  });
  const send = async (email: string) => {
    if (mocksEnabled) {
      await previewDelay();
      setDemoCode(authPreview.requestVerification(email));
    } else await request.mutateAsync({ data: { email } });
    rememberEmail({ screen: "verify", email }, adminId);
    setSentEmail(email);
    resetField("code");
    if (sentEmail) toast.success("인증 코드를 다시 요청했습니다.");
  };
  const preview = demoCode && (
    <p className="auth-demo-code">
      인증 코드 <strong>{demoCode}</strong>, 유효 시간 5분
    </p>
  );
  const form = (
    <>
      <form
        noValidate
        onSubmit={handleSubmit(async ({ email, code }) => {
          setError("");
          try {
            if (!enteringCode) await send(email.trim());
            else {
              const address = sentEmail || email.trim();
              let verified: VerifiedEmail;
              if (mocksEnabled) {
                await previewDelay();
                verified = authPreview.confirmVerification(address, code);
              } else {
                const result = await confirm.mutateAsync({ data: { email: address, code } });
                verified = { email: address, token: result.emailVerificationToken };
              }
              clearPendingEmail(adminId);
              onVerified(verified);
              toast.success("이메일 인증이 완료되었습니다.");
            }
          } catch (error) {
            setError(errorMessage(error));
          }
        })}
      >
        <FieldGroup className="auth-fields">
          <AuthField
            label="이메일"
            id="verify-email"
            type="email"
            autoComplete="email"
            placeholder="가입할 이메일 주소"
            readOnly={Boolean(sentEmail) || isSubmitting}
            error={errors.email?.message}
            {...register("email", emailRule)}
          />
          {enteringCode && (
            <AuthField
              label="인증 코드"
              id="verify-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="6자리 숫자"
              description="발송 후 5분 안에 숫자 6자리를 입력해 주세요."
              error={errors.code?.message}
              {...register("code", {
                required: "인증 코드를 입력해 주세요.",
                pattern: { value: /^\d{6}$/, message: "6자리 숫자를 입력해 주세요." },
              })}
            />
          )}
        </FieldGroup>
        {error && (
          <p
            role="alert"
            className="auth-notice text-destructive"
          >
            {error}
          </p>
        )}
        <Button
          type="submit"
          className="auth-submit"
          disabled={isSubmitting || resending}
        >
          {isSubmitting ? "처리 중…" : enteringCode ? "인증 코드 확인" : "인증 코드 받기"}
        </Button>
      </form>
      {!sentEmail && (
        <div className="auth-actions">
          <Button
            variant="ghost"
            disabled={isSubmitting}
            onClick={() => {
              setManual(!manual);
              setError("");
            }}
          >
            {manual ? "새 코드 요청 화면으로" : "이미 받은 인증 코드 입력"}
          </Button>
        </div>
      )}
      {sentEmail && (
        <div className="auth-actions">
          <Button
            variant="outline"
            disabled={isSubmitting || resending}
            onClick={async () => {
              setResending(true);
              setError("");
              try {
                await send(sentEmail);
              } catch (error) {
                setError(errorMessage(error));
              } finally {
                setResending(false);
              }
            }}
          >
            {resending ? "다시 요청 중…" : "인증 코드 다시 받기"}
          </Button>
          <Button
            variant="ghost"
            disabled={isSubmitting || resending}
            onClick={() => {
              clearPendingEmail(adminId);
              setSentEmail("");
              setDemoCode("");
              setError("");
              resetField("email", { defaultValue: "" });
              resetField("code");
            }}
          >
            이메일 변경
          </Button>
        </div>
      )}
    </>
  );
  if (!onLogin)
    return (
      <>
        {form}
        {preview}
      </>
    );
  return (
    <AuthLayout
      title="이메일 인증"
      description={
        manual
          ? "인증 메일을 받은 주소와 코드를 입력해 주세요."
          : sentEmail
            ? "메일로 받은 코드로 회원가입을 이어가세요."
            : "가입할 이메일을 입력해 주세요."
      }
      preview={preview}
    >
      <p className="auth-step">회원가입 1 / 2</p>
      {form}
      <p className="auth-signup">
        <a
          href="#login"
          onClick={(event) => {
            event.preventDefault();
            onLogin();
          }}
        >
          로그인으로 돌아가기
        </a>
      </p>
    </AuthLayout>
  );
}
