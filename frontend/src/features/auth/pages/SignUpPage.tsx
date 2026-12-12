import * as api from "@/api/generated/api";
import { todayInSeoul } from "@/api/runtime";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { AuthField, AuthLayout } from "../components/AuthLayout";
import { errorMessage, passwordRule, type VerifiedEmail } from "../preview";

type Values = {
  name: string;
  phoneNumber: string;
  birthDate: string;
  address: string;
  password: string;
  confirmPassword: string;
};

/** 숫자만 남겨 010-1234-5678 형태로 맞춘다. 010이 아닌 10자리 번호는 011-123-4567 형태다. */
const formatPhoneNumber = (value: string) => {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  const middle = digits.length === 11 || digits.startsWith("010") ? 4 : 3;
  return [digits.slice(0, 3), digits.slice(3, 3 + middle), digits.slice(3 + middle)]
    .filter(Boolean)
    .join("-");
};
export function SignUpPage({
  verified,
  onComplete,
  onVerify,
  onLogin,
}: {
  verified: VerifiedEmail;
  onComplete: (email: string) => void;
  onVerify: () => void;
  onLogin: () => void;
}) {
  return (
    <AuthLayout
      title="회원가입"
      description="기본 정보를 입력하고 R.HA와 함께 시작하세요."
    >
      <p className="auth-step">회원가입 2 / 2 회원 정보 입력</p>
      <SignUpForm
        verified={verified}
        onVerify={onVerify}
        onLogin={onLogin}
        onComplete={(member) => {
          toast.success("회원가입이 완료되었습니다. 로그인해 주세요.");
          onComplete(member.email);
        }}
      />
    </AuthLayout>
  );
}

export function SignUpForm({
  verified,
  onComplete,
  onVerify,
  onLogin,
}: {
  verified: VerifiedEmail;
  onComplete: (member: api.Member) => void;
  onVerify: () => void;
  onLogin?: () => void;
}) {
  const signUp = api.useSignUp({ mutation: { gcTime: 0 } });
  const [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    getValues,
    control,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ mode: "onTouched", defaultValues: { birthDate: "" } });
  const phoneField = register("phoneNumber", {
    required: "휴대전화 번호를 입력해 주세요.",
    validate: (value) =>
      /^01\d{8,9}$/.test(value.replace(/-/g, "")) || "올바른 휴대전화 번호를 입력해 주세요.",
  });
  return (
    <>
      <form
        noValidate
        onSubmit={handleSubmit(async (values) => {
          setError("");
          try {
            const data = {
              name: values.name.trim(),
              password: values.password,
              birthDate: values.birthDate,
              address: values.address || undefined,
              phoneNumber: values.phoneNumber.replace(/-/g, ""),
              email: verified.email,
              emailVerificationToken: verified.token,
            };
            const member = await signUp.mutateAsync({ data });
            onComplete(member);
          } catch (error) {
            setError(errorMessage(error));
          }
        })}
      >
        <FieldGroup className="auth-fields">
          <AuthField
            label="인증된 이메일"
            id="signup-email"
            type="email"
            value={verified.email}
            readOnly
            description="회원 계정으로 가입됩니다."
          />
          <div className="auth-form-row">
            <AuthField
              label="이름"
              id="signup-name"
              autoComplete="name"
              placeholder="이름"
              maxLength={50}
              error={errors.name?.message}
              {...register("name", {
                required: "이름을 입력해 주세요.",
                validate: (value) => Boolean(value.trim()) || "이름을 입력해 주세요.",
                maxLength: { value: 50, message: "이름은 50자 이내로 입력해 주세요." },
              })}
            />
            <Controller
              name="birthDate"
              control={control}
              rules={{ required: "생년월일을 선택해 주세요." }}
              render={({ field, fieldState: { error } }) => (
                <Field data-invalid={Boolean(error)}>
                  <FieldLabel htmlFor="signup-birth">생년월일</FieldLabel>
                  <DatePicker
                    id="signup-birth"
                    ref={field.ref}
                    className="auth-input"
                    placeholder="생년월일 선택"
                    max={todayInSeoul()}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? "signup-birth-error" : undefined}
                  />
                  {error && <FieldError id="signup-birth-error">{error.message}</FieldError>}
                </Field>
              )}
            />
          </div>
          <AuthField
            label="휴대전화"
            id="signup-phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            placeholder="010-1234-5678"
            maxLength={13}
            error={errors.phoneNumber?.message}
            {...phoneField}
            onChange={(event) => {
              event.target.value = formatPhoneNumber(event.target.value);
              return phoneField.onChange(event);
            }}
          />
          <AuthField
            label="주소 (선택)"
            id="signup-address"
            autoComplete="street-address"
            placeholder="주소를 입력하세요"
            maxLength={200}
            error={errors.address?.message}
            {...register("address", {
              maxLength: { value: 200, message: "주소는 200자 이내로 입력해 주세요." },
            })}
          />
          <AuthField
            label="비밀번호"
            id="signup-password"
            type="password"
            autoComplete="new-password"
            placeholder="8~64자 비밀번호"
            description="8~64자로 입력해 주세요."
            error={errors.password?.message}
            {...register("password", passwordRule)}
          />
          <AuthField
            label="비밀번호 확인"
            id="signup-confirm"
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
          <Alert
            variant="destructive"
            className="auth-notice"
          >
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Button
          type="submit"
          className="auth-submit"
          disabled={isSubmitting}
        >
          {isSubmitting ? "가입 중…" : onLogin ? "회원가입" : "회원 계정 만들고 권한 부여로 이동"}
        </Button>
      </form>
      <div className="auth-actions">
        <Button
          variant="ghost"
          disabled={isSubmitting}
          onClick={onVerify}
        >
          이메일 다시 인증
        </Button>
        {onLogin && (
          <Button
            variant="ghost"
            disabled={isSubmitting}
            onClick={onLogin}
          >
            로그인으로
          </Button>
        )}
      </div>
    </>
  );
}
