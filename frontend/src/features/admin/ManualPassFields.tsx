import { useState } from "react";
import type { HistoricalPassEntry, HistoricalPassInput } from "@/api/generated/api";
import { todayInSeoul } from "@/api/runtime";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAllPassProducts } from "./queries";

export type ManualPass = Pick<
  HistoricalPassEntry,
  "product" | "totalCount" | "remainingCount" | "endDate" | "ended"
>;
export const blankPass: ManualPass = {
  product: "",
  totalCount: null,
  remainingCount: null,
  endDate: null,
  ended: false,
};
const validCount = (n: number | null): n is number =>
  n !== null && Number.isInteger(n) && n > 0 && n <= 2147483647;

export function manualProblem(pass: ManualPass) {
  if (!pass.product.trim()) return "이용권을 선택하거나 이름을 입력해 주세요.";
  if (!validCount(pass.totalCount)) return "총 횟수를 1회 이상으로 입력해 주세요.";
  if (pass.ended) return "";
  if (!validCount(pass.remainingCount))
    return "남은 횟수를 1회 이상 입력하거나 이용 종료를 체크해 주세요.";
  if (pass.remainingCount > pass.totalCount) return "남은 횟수가 총 횟수를 넘을 수 없습니다.";
  if (!pass.endDate) return "만료일을 입력해 주세요.";
  return "";
}

export function manualInput(pass: ManualPass): HistoricalPassInput {
  return {
    saleId: null,
    product: pass.product.trim(),
    totalCount: pass.totalCount!,
    ended: pass.ended,
    ...(!pass.ended && { remainingCount: pass.remainingCount!, endDate: pass.endDate! }),
  };
}

export function hasManualPass(pass: ManualPass) {
  return Boolean(
    pass.product.trim() ||
    pass.totalCount !== null ||
    pass.remainingCount !== null ||
    pass.ended ||
    pass.endDate,
  );
}

function CountField({
  id,
  label,
  value,
  max,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: number | null;
  max?: number;
  disabled?: boolean;
  onChange: (count: number | null) => void;
}) {
  return (
    <Field className="min-w-0">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          disabled={disabled}
          min={1}
          max={max ?? 2147483647}
          className="h-(--control-height) pr-8 font-medium tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          placeholder="0"
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
        />
        <span
          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
          aria-hidden="true"
        >
          회
        </span>
      </div>
    </Field>
  );
}

export function ManualPassFields({
  value,
  change,
  optional = false,
  error,
}: {
  value: ManualPass;
  change: (v: Partial<ManualPass>) => void;
  optional?: boolean;
  error?: string;
}) {
  const products = useAllPassProducts();
  const [choice, setChoice] = useState(value.product ? "custom" : "");
  const { totalCount, remainingCount, ended, endDate } = value;
  const custom = choice === "custom";
  const started = hasManualPass(value);
  const expired = !!endDate && endDate < todayInSeoul();
  return (
    <div className="grid min-w-0 gap-4">
      <Field className="min-w-0">
        <div className="flex items-center justify-between gap-2">
          <FieldLabel htmlFor={custom ? "manual-name" : "manual-product"}>
            회원 이용권
            {optional && !started && (
              <span className="text-xs font-normal text-muted-foreground">선택</span>
            )}
          </FieldLabel>
          <FieldLabel
            className="cursor-pointer text-sm font-normal has-data-checked:bg-transparent"
            htmlFor="manual-ended"
          >
            <Checkbox
              id="manual-ended"
              checked={ended}
              onCheckedChange={(v) => change({ ended: v === true })}
            />{" "}
            이용 종료
          </FieldLabel>
        </div>
        <div className="flex min-w-0 gap-2">
          {custom ? (
            <Input
              id="manual-name"
              aria-label="이용권 이름"
              className="h-(--control-height)"
              placeholder="이용권 이름"
              maxLength={100}
              value={value.product}
              onChange={(e) => change({ product: e.target.value })}
            />
          ) : (
            <Select
              value={choice}
              onValueChange={(key) => {
                if (key === "later") {
                  setChoice("");
                  change(blankPass);
                  return;
                }
                const product = products.data?.content.find((p) => String(p.id) === key);
                if (!product) return;
                setChoice(key);
                change({
                  product: product.name,
                  totalCount: product.totalCount,
                  remainingCount: product.totalCount,
                });
              }}
            >
              <SelectTrigger
                id="manual-product"
                className="w-full min-w-0 data-[size=default]:h-(--control-height)"
              >
                <SelectValue placeholder="이용권 선택">{value.product}</SelectValue>
              </SelectTrigger>
              <SelectContent position="popper">
                {optional && <SelectItem value="later">나중에 입력</SelectItem>}
                {products.data?.content.map((p) => (
                  <SelectItem
                    key={p.id}
                    value={String(p.id)}
                  >
                    {p.name} / 총 {p.totalCount}회
                  </SelectItem>
                ))}
                {!products.data?.content.length && (
                  <SelectItem
                    value="empty"
                    disabled
                  >
                    {products.isLoading ? "불러오는 중" : "등록된 이용권이 없습니다"}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          )}
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              if (custom) {
                setChoice("");
                change({ product: "" });
              } else setChoice("custom");
            }}
          >
            {custom ? "목록 선택" : "직접 입력"}
          </Button>
        </div>
        {products.isError && !custom && (
          <p className="text-xs text-muted-foreground">
            목록을 불러오지 못했습니다. 이용권 이름을 직접 입력할 수 있습니다.
          </p>
        )}
      </Field>
      <div className="grid min-w-0 grid-cols-2 gap-3">
        <CountField
          id="manual-total"
          label="총 횟수"
          value={totalCount}
          onChange={(total) =>
            change({
              totalCount: total,
              ...((remainingCount === null || remainingCount === totalCount) && {
                remainingCount: total,
              }),
            })
          }
        />
        <CountField
          id="manual-remaining"
          label="남은 횟수"
          value={ended ? 0 : remainingCount}
          disabled={ended}
          max={totalCount ?? undefined}
          onChange={(remaining) => change({ remainingCount: remaining })}
        />
      </div>
      {!ended && (
        <Field>
          <FieldLabel htmlFor="manual-end">만료일</FieldLabel>
          <DatePicker
            id="manual-end"
            value={endDate ?? ""}
            placeholder="만료일 선택"
            onChange={(date) => change({ endDate: date || null })}
          />
        </Field>
      )}
      <div
        aria-live="polite"
        className="grid min-w-0 gap-2 rounded-lg bg-accent p-3 text-sm text-secondary-foreground"
      >
        {error ? (
          <FieldError
            role="alert"
            ref={(el) => el?.scrollIntoView({ block: "nearest" })}
          >
            {error}
          </FieldError>
        ) : ended ? (
          <span>이용 종료로 저장합니다. 만료일은 입력하지 않아도 됩니다.</span>
        ) : validCount(totalCount) && validCount(remainingCount) && remainingCount <= totalCount ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-1 tabular-nums">
              <span>
                총 {totalCount}회 중 {totalCount - remainingCount}회 사용
              </span>
              <strong className="text-base">{remainingCount}회 남음</strong>
            </div>
            <Progress
              className="h-1.5 bg-primary/15"
              value={(100 * remainingCount) / totalCount}
              aria-label="남은 횟수 비율"
            />
            {expired && <p>만료일이 지나 종료 회원으로 분류됩니다.</p>}
          </>
        ) : !started && optional ? (
          <span>이용권을 비워 두면 ‘확인 필요’에 등록됩니다.</span>
        ) : (
          <span>{manualProblem(value)}</span>
        )}
      </div>
    </div>
  );
}
