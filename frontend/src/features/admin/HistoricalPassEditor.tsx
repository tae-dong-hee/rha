import { useState } from "react";
import { toast } from "sonner";
import {
  useGetHistoricalPassEntries,
  useSaveHistoricalPassEntries,
  type DirectoryMember,
  type HistoricalPassEntry,
  type HistoricalPassForm,
  type HistoricalPassInput,
} from "@/api/generated/api";
import { todayInSeoul } from "@/api/runtime";
import { Dialog } from "@/components/ui/Dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldLabel, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { QueryState, dateTime, errorMessage, money } from "./AdminUI";
import { displayPhone } from "./HistoricalLedger";
import { ManualPassFields, manualInput, manualProblem } from "./ManualPassFields";

type EditorProps = {
  member: DirectoryMember;
  offerNext: boolean;
  onClose: () => void;
  onSaved: (next: boolean) => Promise<void>;
};

export function HistoricalPassEditor(props: EditorProps) {
  const query = useGetHistoricalPassEntries(props.member.historicalId!, {
    query: { gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false },
  });
  if (!query.data)
    return (
      <Dialog
        dialog={{ title: props.member.name + " 기존 이용권", body: "결제별 이용권 조회" }}
        onClose={props.onClose}
      >
        <QueryState query={query}>{null}</QueryState>
      </Dialog>
    );
  return (
    <PassForm
      {...props}
      initial={query.data}
    />
  );
}

function PassForm({
  member,
  initial,
  offerNext,
  onClose,
  onSaved,
}: EditorProps & { initial: HistoricalPassForm }) {
  const [form, setForm] = useState(() => ({
    ...initial,
    entries: initial.entries.map((e) =>
      e.saleId === null && e.totalCount == null ? { ...e, product: "" } : e,
    ),
  }));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const save = useSaveHistoricalPassEntries();
  const editable = form.entries.filter((e) => !e.excluded);
  const today = todayInSeoul();
  const missing = editable.filter((e) =>
    e.saleId === null
      ? manualProblem(e)
      : !e.ended && (!e.endDate || e.remainingCount == null || countProblem(e)),
  ).length;
  const remaining = editable.reduce(
    (sum, e) =>
      !e.ended && e.endDate && e.endDate >= today && !countProblem(e)
        ? sum + (e.remainingCount ?? 0)
        : sum,
    0,
  );
  const legacy = !member.entriesConfirmed && member.historicalEndDate;

  function change(index: number, patch: Partial<HistoricalPassEntry>) {
    setForm((prev) => ({
      ...prev,
      entries: prev.entries.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)),
    }));
    setMessage("");
  }

  async function submit(next: boolean) {
    if (busy) return;
    const entries: HistoricalPassInput[] = [];
    for (const entry of editable) {
      const { saleId, ended, remainingCount, endDate } = entry;
      if (saleId === null) {
        const issue = manualProblem(entry);
        if (issue) {
          setMessage(issue);
          return;
        }
        entries.push(manualInput(entry));
        continue;
      }
      if (ended) {
        entries.push({ saleId, ended });
        continue;
      }
      const problem = countProblem(entry);
      if (problem || !endDate || !remainingCount) {
        setMessage(
          problem ? "" : "남은 횟수와 만료일을 모두 입력하거나 이용 종료를 체크해 주세요.",
        );
        document
          .getElementById("entry-" + saleId + (problem || !remainingCount ? "-count" : "-date"))
          ?.focus();
        return;
      }
      entries.push({ saleId, ended, remainingCount, endDate });
    }
    setBusy(true);
    try {
      const { group } = await save.mutateAsync({
        id: member.historicalId!,
        data: { revision: form.revision, entries },
      });
      toast.success(
        member.name +
          "님을 " +
          (group === "CURRENT" ? "현재 회원" : "종료 회원") +
          "으로 저장했습니다.",
      );
      await onSaved(next);
    } catch (error) {
      setMessage(errorMessage(error));
      setBusy(false);
    }
  }

  return (
    <Dialog
      dialog={{
        title: member.name + (member.saleCount ? " 기존 이용권" : " 이용권"),
        body: member.saleCount
          ? "결제별로 남은 횟수와 만료일을 입력하거나 이용 종료를 체크하세요."
          : "회원 이용권, 총 횟수와 남은 횟수, 만료일을 입력하세요.",
      }}
      onClose={() => {
        if (!busy) onClose();
      }}
      closeLabel="취소"
      footerAction={
        <>
          <Button
            disabled={busy}
            type="submit"
            form="historical-pass-form"
            variant={offerNext ? "outline" : "default"}
          >
            {busy ? "저장 중" : "저장"}
          </Button>
          {offerNext && (
            <Button
              disabled={busy}
              onClick={() => void submit(true)}
            >
              저장하고 다음
            </Button>
          )}
        </>
      }
    >
      <form
        id="historical-pass-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit(false);
        }}
      >
        <div className="grid gap-2 pb-3 text-sm text-muted-foreground">
          <p>
            {displayPhone(member.phone)}
            {member.saleCount > 0 && " / 판매내역 " + member.saleCount + "건"}
          </p>
          {member.saleCount === 0 ? null : editable.length ? (
            <p>
              다 쓴 이용권은 <strong className="text-foreground">이용 종료</strong>만 체크해 주세요.
            </p>
          ) : (
            <p>입력할 이용권이 없습니다. 저장하면 환불과 취소 내역을 제외하고 분류합니다.</p>
          )}
          {legacy && (
            <p className="rounded-lg bg-muted p-3">
              기존 입력은 {member.historicalRemainingCount}회, {legacy}까지입니다. 저장하면 이번에
              확인한 내역으로 대체됩니다.
            </p>
          )}
          {member.manuallyGrouped && <p>저장하면 이용권 기준으로 다시 분류됩니다.</p>}
        </div>
        <fieldset
          disabled={busy}
          className={member.saleCount ? "min-w-0 divide-y border-y" : "min-w-0 border-t"}
        >
          {form.entries.map((entry, index) => (
            <PassEntry
              key={entry.saleId ?? "single"}
              entry={entry}
              today={today}
              change={(patch) => change(index, patch)}
            />
          ))}
        </fieldset>
      </form>
      {(member.saleCount > 0 || message) && (
        <div
          className="sticky bottom-0 grid gap-1 bg-card pt-3 text-sm"
          role="status"
        >
          {message && <FieldError>{message}</FieldError>}
          {member.saleCount > 0 && (
            <div className="flex flex-wrap justify-between gap-1">
              <span className="text-muted-foreground">
                {missing ? "입력 필요 " + missing + "건" : "입력 완료"}
              </span>
              <strong>사용 가능한 기존 이용권 {remaining}회</strong>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

function countProblem({ remainingCount: count, totalCount }: HistoricalPassEntry) {
  if (count === null) return "";
  if (!Number.isInteger(count) || count < 1)
    return "1회 이상 입력하거나 이용 종료를 체크해 주세요.";
  if (count > (totalCount ?? 2147483647))
    return "남은 횟수는 " + (totalCount ?? 2147483647) + "회를 넘을 수 없습니다.";
  return "";
}

function PassEntry({
  entry,
  today,
  change,
}: {
  entry: HistoricalPassEntry;
  today: string;
  change: (values: Partial<HistoricalPassEntry>) => void;
}) {
  const {
    saleId,
    product,
    paidAt,
    amount,
    status,
    category,
    excluded,
    ended,
    totalCount,
    remainingCount,
    endDate,
  } = entry;
  const id = "entry-" + saleId;
  const problem = countProblem(entry);
  if (saleId === null)
    return (
      <section
        className="py-4"
        aria-label="직접 입력 이용권"
      >
        <ManualPassFields
          value={entry}
          change={change}
        />
      </section>
    );
  return (
    <section
      className="grid min-w-0 gap-3 py-4"
      aria-label={product}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid min-w-0 gap-1">
          {paidAt && (
            <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
              <time dateTime={paidAt}>{dateTime(paidAt)}</time>
              <span>
                {excluded ? status : category} {amount == null ? "금액 미기재" : money(amount)}
              </span>
            </div>
          )}
          <strong className="break-words text-sm">{product}</strong>
        </div>
        {excluded ? (
          <Badge variant="outline">합산 제외</Badge>
        ) : (
          <FieldLabel
            htmlFor={id + "-ended"}
            className="cursor-pointer py-1"
          >
            <Checkbox
              id={id + "-ended"}
              checked={ended}
              onCheckedChange={(v) => change({ ended: v === true })}
            />
            이용 종료
          </FieldLabel>
        )}
      </div>
      {!excluded && !ended && (
        <>
          <div className="grid min-w-0 grid-cols-1 gap-3 min-[390px]:grid-cols-[2fr_3fr]">
            <Field className="min-w-0">
              <FieldLabel htmlFor={id + "-count"}>
                남은 횟수
                {totalCount != null && (
                  <span className="text-xs text-muted-foreground">/ 총 {totalCount}회</span>
                )}
              </FieldLabel>
              <Input
                className="h-(--control-height)"
                id={id + "-count"}
                required
                type="number"
                inputMode="numeric"
                min={1}
                max={totalCount ?? 2147483647}
                value={remainingCount ?? ""}
                aria-invalid={!!problem}
                placeholder="횟수 입력"
                onChange={(event) =>
                  change({ remainingCount: event.target.value ? Number(event.target.value) : null })
                }
              />
            </Field>
            <Field className="min-w-0">
              <FieldLabel htmlFor={id + "-date"}>만료일</FieldLabel>
              <DatePicker
                id={id + "-date"}
                value={endDate ?? ""}
                onChange={(date) => change({ endDate: date || null })}
              />
            </Field>
          </div>
          {problem && <FieldError>{problem}</FieldError>}
          {endDate && endDate < today && (
            <p className="text-sm text-muted-foreground">
              만료일이 지나 잔여 횟수에 합산되지 않습니다.
            </p>
          )}
        </>
      )}
    </section>
  );
}
