import * as api from "@/api/generated/api";
import { mocksEnabled } from "@/api/runtime";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { clearPendingEmail, pendingEmail, rememberEmail } from "../pendingEmail";
import { AuthField, AuthLayout } from "../components/AuthLayout";
import { authPreview, emailRule, errorMessage, passwordRule, previewDelay } from "../preview";

export function PasswordResetRequestPage({
  onLogin,
  onReset,
}: {
  onLogin: () => void;
  onReset: (token: string) => void;
}) {
  const request = api.useRequestPasswordReset();
  const [error, setError] = useState("");
  const [requested, setRequested] = useState(() => {
    const saved = pendingEmail();
    return saved?.screen === "reset-request" || saved?.screen === "new-password";
  });
  const [token, setToken] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<{ email: string }>({ mode: "onTouched" });
  return (
    <AuthLayout
      title={requested ? "재설정 안내 요청 완료" : "비밀번호 재설정"}
      description={
        requested ? (
          <div className="auth-reset-copy" role="status">
            <p>메일에서 ‘비밀번호 재설정’을 눌러 주세요.</p>
            <p>메일이 없으면 스팸함도 확인해 주세요.</p>
          </div>
        ) : "가입한 이메일로 재설정 안내를 요청해 주세요."
      }
    >
      {requested ? (
        <>
          <Button
            className="auth-submit auth-reset-action"
            onClick={() => onReset(token)}
          >
            비밀번호 재설정 진행
          </Button>
          <Button
            variant="outline"
            className="auth-preview-button"
            onClick={() => {
              clearPendingEmail();
              setRequested(false);
            }}
          >
            안내 다시 요청하기
          </Button>
          <Button variant="ghost" className="auth-preview-button" onClick={onLogin}>
            로그인으로 돌아가기
          </Button>
        </>
      ) : (
        <form
          noValidate
          onSubmit={handleSubmit(async ({ email }) => {
            setError("");
            try {
              if (mocksEnabled) {
                await previewDelay();
                setToken(authPreview.requestReset(email.trim()));
              } else await request.mutateAsync({ data: { email: email.trim() } });
              rememberEmail({ screen: "reset-request" });
              setRequested(true);
            } catch (error) {
              setError(errorMessage(error));
            }
          })}
        >
          <AuthField
            label="이메일"
            id="reset-email"
            type="email"
            autoComplete="email"
            placeholder="가입한 이메일 주소"
            error={errors.email?.message}
            {...register("email", emailRule)}
          />
          {error && (
            <p role="alert" className="auth-notice auth-reset-copy text-destructive">{error}</p>
          )}
          <Button
            className="auth-submit"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? "요청 중…" : "재설정 안내 요청"}
          </Button>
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
        </form>
      )}
    </AuthLayout>
  );
}

export function NewPasswordPage({
  token,
  onLogin,
  onRequest,
}: {
  token: string;
  onLogin: () => void;
  onRequest: () => void;
}) {
  const [error, setError] = useState("");
  const resetPassword = api.useResetPassword();
  const [complete, setComplete] = useState(false);
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<{ password: string; confirmPassword: string; token: string }>({ mode: "onTouched", defaultValues: { token } });
  return (
    <AuthLayout
      title={complete ? "비밀번호 변경 완료" : "새 비밀번호 설정"}
      description={
        complete
          ? <p className="auth-reset-copy" role="status">새 비밀번호로 로그인해 주세요.</p>
          : token
            ? "새 비밀번호를 입력해 주세요."
            : "메일로 받은 토큰과 새 비밀번호를 입력해 주세요."
      }
    >
      {complete ? (
        <Button className="auth-submit auth-reset-action" onClick={onLogin}>
          로그인으로 돌아가기
        </Button>
      ) : (
        <>
          <form
            noValidate
            onSubmit={handleSubmit(async ({ password, token: enteredToken }) => {
              setError("");
              try {
                if (mocksEnabled) {
                  await previewDelay();
                  authPreview.resetPassword(enteredToken.trim(), password);
                } else
                  await resetPassword.mutateAsync({
                    data: { token: enteredToken.trim(), newPassword: password },
                  });
                clearPendingEmail();
                setComplete(true);
              } catch (error) {
                setError(errorMessage(error));
              }
            })}
          >
            <FieldGroup className="auth-fields">
              {!token && (
                <AuthField
                  label="재설정 토큰"
                  id="reset-token"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  error={errors.token?.message}
                  {...register("token", { required: "안내받은 재설정 토큰을 입력해 주세요.", setValueAs: (value: string) => value.trim() })}
                />
              )}
              <AuthField
                label="새 비밀번호"
                id="new-password"
                type="password"
                autoComplete="new-password"
                placeholder="8~64자 비밀번호"
                description="8~64자로 입력해 주세요."
                error={errors.password?.message}
                {...register("password", passwordRule)}
              />
              <AuthField
                label="새 비밀번호 확인"
                id="new-password-confirm"
                type="password"
                autoComplete="new-password"
                placeholder="비밀번호를 다시 입력하세요"
                error={errors.confirmPassword?.message}
                {...register("confirmPassword", {
                  required: "비밀번호를 다시 입력해 주세요.",
                  validate: (value) =>
                    value === getValues("password") || "비밀번호가 일치하지 않습니다.",
                })}
              />
            </FieldGroup>
            {error && (
              <p role="alert" className="auth-notice auth-reset-copy text-destructive">{error}</p>
            )}
            <Button
              type="submit"
              className="auth-submit"
              disabled={isSubmitting}
            >
              {isSubmitting ? "변경 중…" : "비밀번호 변경"}
            </Button>
          </form>
          <div className="auth-actions">
            <Button
              variant="ghost"
              onClick={onRequest}
            >
              재설정 안내 다시 요청
            </Button>
            <Button
              variant="ghost"
              onClick={onLogin}
            >
              로그인으로
            </Button>
          </div>
        </>
      )}
    </AuthLayout>
  );
}
