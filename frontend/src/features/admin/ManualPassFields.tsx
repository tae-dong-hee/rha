import { useState } from "react";
import type { HistoricalPassEntry, HistoricalPassInput } from "@/api/generated/api";
import { todayInSeoul } from "@/api/runtime";
import { Field, FieldLabel } from "@/components/ui/field";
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
const validCount = (n: number | null) =>
  n !== null && Number.isInteger(n) && n > 0 && n <= 2147483647;

export function manualProblem(pass: ManualPass) {
  if (!pass.product.trim()) return "이용권을 선택하거나 이름을 입력해 주세요.";
  if (!validCount(pass.totalCount)) return "총 횟수를 1회 이상으로 입력해 주세요.";
  if (pass.ended) return "";
  if (!validCount(pass.remainingCount))
    return "남은 횟수를 1회 이상 입력하거나 이용 종료를 체크해 주세요.";
  if (pass.remainingCount! > pass.totalCount!) return "남은 횟수가 총 횟수를 넘을 수 없습니다.";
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

export function ManualPassFields({
  value,
  change,
}: {
  value: ManualPass;
  change: (v: Partial<ManualPass>) => void;
}) {
  const products = useAllPassProducts();
  const [choice, setChoice] = useState(value.product ? "custom" : "");
  const { totalCount, remainingCount, ended, endDate } = value;
  return (
    <div className="grid min-w-0 gap-3">
      <Field className="min-w-0">
        <FieldLabel htmlFor="manual-product">회원 이용권</FieldLabel>
        <Select
          value={choice}
          onValueChange={(key) => {
            setChoice(key);
            const product = products.data?.content.find((p) => String(p.id) === key);
            if (product)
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
            <SelectValue placeholder="이용권 선택 또는 직접 입력" />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value="custom">직접 입력</SelectItem>
            {products.data?.content.map((p) => (
              <SelectItem
                key={p.id}
                value={String(p.id)}
              >
                {p.name} / 총 {p.totalCount}회
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {products.isError && (
          <p className="text-xs text-muted-foreground">
            이용권 목록을 불러오지 못했습니다. 직접 입력할 수 있습니다.
          </p>
        )}
      </Field>
      {choice === "custom" && (
        <Field>
          <FieldLabel htmlFor="manual-name">이용권 이름</FieldLabel>
          <Input
            id="manual-name"
            maxLength={100}
            value={value.product}
            placeholder="예시) 개인 레슨"
            onChange={(e) => change({ product: e.target.value })}
          />
        </Field>
      )}
      <div className="grid min-w-0 grid-cols-2 gap-3">
        <Field className="min-w-0">
          <FieldLabel htmlFor="manual-total">총 횟수</FieldLabel>
          <Input
            id="manual-total"
            type="number"
            inputMode="numeric"
            min={1}
            max={2147483647}
            placeholder="예시) 20"
            value={totalCount ?? ""}
            onChange={(event) => {
              const total = event.target.value ? Number(event.target.value) : null;
              change({
                totalCount: total,
                ...((remainingCount == null || remainingCount === totalCount) && {
                  remainingCount: total,
                }),
              });
            }}
          />
        </Field>
        <Field className="min-w-0">
          <FieldLabel htmlFor="manual-remaining">남은 횟수</FieldLabel>
          <Input
            id="manual-remaining"
            type="number"
            disabled={ended}
            inputMode="numeric"
            min={1}
            max={totalCount ?? 2147483647}
            placeholder="예시) 12"
            value={ended ? 0 : (remainingCount ?? "")}
            onChange={(e) =>
              change({ remainingCount: e.target.value ? Number(e.target.value) : null })
            }
          />
        </Field>
      </div>
      {!ended && (
        <Field>
          <FieldLabel htmlFor="manual-end">만료일</FieldLabel>
          <DatePicker
            id="manual-end"
            value={endDate ?? ""}
            onChange={(date) => change({ endDate: date || null })}
          />
          {endDate && endDate < todayInSeoul() && (
            <p className="text-xs text-muted-foreground">만료일이 지나 종료 회원으로 분류됩니다.</p>
          )}
        </Field>
      )}
      <FieldLabel
        className="cursor-pointer py-1"
        htmlFor="manual-ended"
      >
        <Checkbox
          id="manual-ended"
          checked={ended}
          onCheckedChange={(v) => change({ ended: v === true })}
        />
        이용 종료
      </FieldLabel>
    </div>
  );
}
