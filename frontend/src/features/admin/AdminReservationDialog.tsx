import { useGetReservation } from "@/api/generated/api";
import { Dialog } from "@/components/ui/Dialog";
import { ReservationStatusBadge } from "@/components/ui/StatusBadge";
import { Button } from "@/components/ui/button";
import { Facts, QueryState, dateTime } from "./AdminUI";

export function AdminReservationDialog({
  reservationId,
  onClose,
  onOpenLesson,
}: {
  reservationId: number;
  onClose: () => void;
  onOpenLesson?: (lessonId: number) => void;
}) {
  const query = useGetReservation(reservationId);
  const reservation = query.data;
  return (
    <Dialog
      dialog={{ title: "예약 상세", body: "회원의 수업 예약 정보" }}
      onClose={onClose}
      footerAction={
        reservation &&
        onOpenLesson && (
          <Button
            variant="outline"
            onClick={() => onOpenLesson(reservation.lesson.id)}
          >
            수업 상세 보기
          </Button>
        )
      }
    >
      <QueryState query={query}>
        {reservation && (
          <Facts
            items={[
              ["회원", reservation.member.name],
              ["수업", reservation.lesson.title],
              ["수업 시간", dateTime(reservation.lesson.startAt)],
              ["이용권", reservation.pass.passProduct.name],
              ["상태", <ReservationStatusBadge reservation={reservation} />],
              ["취소 사유", reservation.cancelReason],
              ["출결 기록", dateTime(reservation.attendanceConfirmedAt)],
            ]}
          />
        )}
      </QueryState>
    </Dialog>
  );
}
