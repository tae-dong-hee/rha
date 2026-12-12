import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as api from "@/api/generated/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { dateTime, errorMessage } from "./AdminUI";

export type ReservationAction = {
  reservation: api.Reservation;
  kind: api.ReviewReservationCancellationBodyDecision | "CANCEL" | "ATTENDANCE";
};

export function ReservationActionDialog({
  action: { reservation: r, kind },
  onClose,
}: {
  action: ReservationAction;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const review = api.useReviewReservationCancellation();
  const cancel = api.useCancelReservation();
  const attendance = api.useConfirmAttendance();
  const [status, setStatus] = useState<api.AttendanceRequestStatus>(
    r.status === "NO_SHOW" ? "NO_SHOW" : "ATTENDED",
  );
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const title = {
    KEEP: "예약 유지",
    CONFIRM: "취소 확정",
    RESTORE: "예약 복원",
    CANCEL: "예약 취소",
    ATTENDANCE: r.status === "RESERVED" ? "출결 기록" : "출결 정정",
  }[kind];
  const canceling =
    kind === "CONFIRM" || kind === "CANCEL" || (kind === "ATTENDANCE" && status === "CANCELED");
  const { totalCount, remainingCount } = r.pass;
  const credit =
    remainingCount != null && totalCount != null && remainingCount >= totalCount ? 0 : 1;
  const debit = r.cancellationCredit ?? 1;
  const delta = canceling ? credit : kind === "RESTORE" ? -debit : 0;
  const insufficient = remainingCount != null && remainingCount + delta < 0;
  function actionNotice() {
    if (canceling) {
      const refund = credit
        ? "예약을 취소하고 원래 이용권에 1회를 반환합니다."
        : "이용권이 이미 총 횟수에 도달해 예약만 취소합니다.";
      return (
        refund +
        (kind === "ATTENDANCE"
          ? " 시작한 수업의 예약은 복원할 수 없습니다."
          : " 수업 시작 전까지 복원할 수 있습니다.")
      );
    }
    if (kind === "RESTORE") {
      if (insufficient) return "이용권 잔여 횟수가 부족해 예약을 복원할 수 없습니다.";
      return debit
        ? "예약을 복원하고 취소 때 반환한 1회를 다시 차감합니다."
        : "취소 때 반환된 횟수가 없어 예약만 복원합니다.";
    }
    if (kind === "KEEP")
      return "취소 신청을 거절하고 예약을 유지합니다. 회원은 이 예약의 취소를 다시 신청할 수 없습니다.";
    return "출석과 노쇼는 이용권 횟수를 변경하지 않습니다.";
  }
  const notice = actionNotice();
  const submitLabel = kind === "ATTENDANCE" ? (canceling ? "예약 취소 확정" : "출결 저장") : title;

  function save() {
    const reservationId = r.id;
    if (kind === "ATTENDANCE") return attendance.mutateAsync({ reservationId, data: { status } });
    if (kind === "CANCEL")
      return cancel.mutateAsync({ reservationId, data: { reason: reason.trim() || undefined } });
    return review.mutateAsync({ reservationId, data: { decision: kind } });
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await save();
      await client.invalidateQueries();
      toast.success(
        canceling
          ? result.cancellationCredit === 1
            ? "예약을 취소하고 이용권 1회를 반환했습니다."
            : "예약을 취소했습니다."
          : `${submitLabel} 완료`,
      );
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog
      dialog={{
        title,
        body: notice,
        details: [
          { label: "회원", value: r.member.name },
          { label: "수업", value: r.lesson.title },
          { label: "시작", value: dateTime(r.lesson.startAt) },
          ...(r.cancelReason && r.cancellationReview === "PENDING"
            ? [{ label: "신청 사유", value: r.cancelReason }]
            : []),
          ...(remainingCount != null
            ? [
                {
                  label: "잔여 횟수",
                  value:
                    delta && !insufficient
                      ? `${remainingCount}회 → ${remainingCount + delta}회`
                      : `${remainingCount}회`,
                },
              ]
            : []),
        ],
        notice,
      }}
      onClose={() => {
        if (!busy) onClose();
      }}
      footerAction={
        <Button
          variant={canceling ? "warning" : "default"}
          disabled={busy || insufficient || (kind === "ATTENDANCE" && status === r.status)}
          onClick={submit}
        >
          {busy ? "처리 중…" : submitLabel}
        </Button>
      }
    >
      {kind === "CANCEL" && (
        <Field>
          <FieldLabel htmlFor="cancel-reason">취소 사유 (선택)</FieldLabel>
          <Textarea
            id="cancel-reason"
            maxLength={200}
            disabled={busy}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
      )}
      {kind === "ATTENDANCE" && (
        <Field>
          <FieldLabel htmlFor="attendance-status">출결</FieldLabel>
          <Select
            value={status}
            disabled={busy}
            onValueChange={(value) => {
              setStatus(value as api.AttendanceRequestStatus);
              setError("");
            }}
          >
            <SelectTrigger id="attendance-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ATTENDED">출석</SelectItem>
              <SelectItem value="NO_SHOW">노쇼</SelectItem>
              <SelectItem value="CANCELED">예약 취소</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </Dialog>
  );
}
