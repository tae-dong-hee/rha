import * as api from "@/api/generated/api";
import { mocksEnabled } from "@/api/runtime";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { AuthField, AuthLayout } from "../components/AuthLayout";
import { authPreview, emailRule, errorMessage, previewDelay, type VerifiedEmail } from "../preview";

export function EmailVerificationPage({
  onLogin,
  onVerified,
}: {
  onLogin?: () => void;
  onVerified: (value: VerifiedEmail) => void;
}) {
  const request = api.useRequestEmailVerification(),
    confirm = api.useConfirmEmailVerification({ mutation: { gcTime: 0 } });
  const [sentEmail, setSentEmail] = useState("");
  const [demoCode, setDemoCode] = useState("");
  const [error, setError] = useState("");
  const [resending, setResending] = useState(false);
  const {
    register,
    handleSubmit,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<{ email: string; code: string }>({ mode: "onTouched", shouldUnregister: true });
  const send = async (email: string) => {
    if (mocksEnabled) {
      await previewDelay();
      setDemoCode(authPreview.requestVerification(email));
    } else await request.mutateAsync({ data: { email } });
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
            if (!sentEmail) await send(email.trim());
            else {
              if (mocksEnabled) {
                await previewDelay();
                onVerified(authPreview.confirmVerification(sentEmail, code));
              } else {
                const result = await confirm.mutateAsync({ data: { email: sentEmail, code } });
                onVerified({ email: sentEmail, token: result.emailVerificationToken });
              }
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
          {sentEmail && (
            <AuthField
              label="인증 코드"
              id="verify-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="6자리 숫자"
              description="메일로 받은 숫자 6자리를 입력하세요."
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
          {isSubmitting ? "처리 중…" : sentEmail ? "인증 코드 확인" : "인증 코드 받기"}
        </Button>
      </form>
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
              setSentEmail("");
              setDemoCode("");
              setError("");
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
      description={sentEmail ? "인증 메일을 확인해 주세요." : "가입할 이메일을 입력해 주세요."}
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
