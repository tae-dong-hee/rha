import { CalendarDays } from "lucide-react";
import { dateInSeoul, timeInSeoul } from "@/features/timetable/model";
import "./notification-detail.css";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as api from "@/api/generated/api";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/Dialog";
import { dateTime, errorMessage } from "@/features/admin/AdminUI";
import type { Screen } from "@/app/routes";
import { showAbsences, type UserRole } from "@/config/access";
import { useAllMyNotifications } from "@/features/admin/queries";

type Navigate = (screen: Screen, id?: number) => void;

function notificationDestination(
  role: UserRole,
  notification: api.Notification,
): [Screen, number?] | null {
  if (!notification.relatedType || !notification.relatedId) return null;
  const id = notification.relatedId;
  switch (notification.relatedType.toUpperCase()) {
    case "LESSON":
      return [
        role === "ADMIN"
          ? "admin-lesson-detail"
          : role === "MEMBER"
            ? "lesson-detail"
            : "instructor-lesson-detail",
        id,
      ];
    case "RESERVATION":
      return [
        role === "MEMBER"
          ? "reservation-detail"
          : role === "INSTRUCTOR"
            ? "attendance-overview"
            : "admin-lessons",
        id,
      ];
    case "ABSENCE":
      return role === "ADMIN"
        ? ["admin-absence-detail", id]
        : role === "INSTRUCTOR"
          ? ["absence-requests"]
          : null;
    case "PASS":
      return role === "ADMIN"
        ? ["admin-pass-detail", id]
        : role === "MEMBER"
          ? ["pass-detail", id]
          : null;
    case "SETTLEMENT":
      return role === "ADMIN" ? ["admin-settlement-detail", id] : null;
    case "MEMBER":
      return role === "ADMIN" ? ["admin-member-detail", id] : null;
    case "INSTRUCTOR":
      return role === "ADMIN" ? ["admin-instructor-detail", id] : null;
    case "PAYMENT":
      return role === "ADMIN" ? ["admin-payments"] : null;
    default:
      return null;
  }
}

export const notificationCategories: Record<string, string> = {
  ABSENCE_REQUESTED: "강사 부재 신청",
  ABSENCE_APPROVED: "부재 승인",
  ABSENCE_REJECTED: "부재 반려",
  ABSENCE_CANCELED: "부재 승인 취소",
  LESSON_CANCELED: "수업 취소",
  RESERVATION_BOOKED: "예약 완료",
  RESERVATION_CANCELED: "취소 확정",
  RESERVATION_RESTORED: "예약 복원",
  RESERVATION_KEPT: "예약 유지",
  RESERVATION_CREATED_BY_MEMBER: "회원 예약",
  RESERVATION_CANCELED_BY_MEMBER: "예약 취소 신청",
};

export function adminBooking(role: UserRole, notice: api.Notification) {
  if (role !== "ADMIN" || notice.type !== "RESERVATION_CREATED_BY_MEMBER") return null;

  // 기존 알림에는 예약 시점의 횟수가 없으므로 본문에 있던 이름만 제목으로 옮긴다.
  if (notice.title === "회원이 수업을 예약했습니다") {
    const match = notice.message.match(/^(.+?) 회원이 (.+) 수업을 예약했습니다\.$/);
    return match
      ? { title: match[1] + " " + notice.title, balance: null, schedule: match[2] }
      : null;
  }

  const split = notice.message.indexOf("\n");
  if (split < 0) return null;
  return {
    title: notice.title,
    balance: notice.message.slice(0, split),
    schedule: notice.message.slice(split + 1),
  };
}

// 알림은 실시간 전송이 없어 클라이언트가 주기적으로 조회한다 (getMyUnreadNotificationCount).
export const NOTIFICATION_POLL_MS = 30_000;

export function visibleNotice(item: api.Notification) {
  return (
    showAbsences ||
    (!item.type.startsWith("ABSENCE_") && item.relatedType?.toUpperCase() !== "ABSENCE")
  );
}

export function useVisibleUnreadCount(enabled = true) {
  const count =
    api.useGetMyUnreadNotificationCount({
      query: { enabled, refetchInterval: NOTIFICATION_POLL_MS },
    }).data?.unreadCount ?? 0;
  // Reuse the live feed. Only fetch older unread items if the first page cannot account for them.
  const latest = api.useGetMyNotifications(
    { page: 1, size: 20 },
    { query: { enabled: false } },
  ).data;
  const unread = latest?.content.filter((item) => !item.read && !item.readAt) ?? [];
  const needOlder =
    !showAbsences && (latest?.pageInfo.totalPages ?? 0) > 1 && unread.length < count;
  const older = useAllMyNotifications({ unread: true }, enabled && needOlder);
  const items = needOlder && older.data ? older.data.content : unread;
  return Math.max(
    0,
    count - items.filter((item) => !item.read && !item.readAt && !visibleNotice(item)).length,
  );
}

export function useNotificationDetail(role: UserRole, onNavigate: Navigate) {
  const [selected, setSelected] = useState<api.Notification | null>(null);
  const client = useQueryClient();
  const read = api.useReadNotification();
  const reservationLink =
    selected?.relatedType?.toUpperCase() === "RESERVATION" && role !== "MEMBER";
  const reservation = api.useGetReservation(selected?.relatedId ?? 0, {
    query: { enabled: !!reservationLink && !!selected?.relatedId },
  });

  const open = async (notification: api.Notification) => {
    if (!visibleNotice(notification)) return false;
    try {
      if (!notification.read) {
        await read.mutateAsync({ notificationId: notification.id });
        void client.invalidateQueries({ queryKey: api.getGetMyNotificationsQueryKey() });
        void client.invalidateQueries({ queryKey: api.getGetMyNotificationsInfiniteQueryKey() });
        void client.invalidateQueries({ queryKey: api.getGetMyUnreadNotificationCountQueryKey() });
      }
      setSelected({ ...notification, read: true });
      return true;
    } catch (error) {
      toast.error(errorMessage(error));
      return false;
    }
  };

  const destination: [Screen, number?] | null = reservationLink
    ? reservation.data
      ? [
          role === "ADMIN" ? "admin-lesson-detail" : "instructor-lesson-detail",
          reservation.data.lesson.id,
        ]
      : null
    : selected && notificationDestination(role, selected);
  const lesson = reservationLink ? reservation.data?.lesson : undefined;
  const category = selected && (notificationCategories[selected.type] ?? "안내");
  const booking = selected && adminBooking(role, selected);
  const dialog = selected && (
    <Dialog
      dialog={{
        title: booking?.title ?? selected.title,
        body: selected.message,
        action: destination
          ? reservationLink
            ? "수업 상세 보기"
            : "관련 페이지로 이동"
          : undefined,
      }}
      onClose={() => setSelected(null)}
      onConfirm={() => {
        if (destination) onNavigate(...destination);
      }}
    >
      <article className="notification-detail">
        <div className="notification-detail-meta">
          <span>{category}</span>
          <time dateTime={selected.createdAt}>받은 시간 {dateTime(selected.createdAt)}</time>
        </div>
        {booking?.balance && <Badge variant="secondary">{booking.balance}</Badge>}
        {(!booking || !lesson) && <p>{booking?.schedule ?? selected.message}</p>}
        {lesson && reservation.data && (
          <div className="notification-lesson">
            <div className="notification-lesson-title">
              <CalendarDays
                size={18}
                aria-hidden
              />
              <strong>{lesson.title}</strong>
            </div>
            <dl>
              {!booking && (
                <div>
                  <dt>예약 회원</dt>
                  <dd>{reservation.data.member.name}</dd>
                </div>
              )}
              <div>
                <dt>수업 시간</dt>
                <dd>
                  {dateTime(lesson.startAt)} ~{" "}
                  {dateInSeoul(lesson.startAt) === dateInSeoul(lesson.endAt)
                    ? timeInSeoul(lesson.endAt)
                    : dateTime(lesson.endAt)}
                </dd>
              </div>
              {lesson.instructor && (
                <div>
                  <dt>담당 강사</dt>
                  <dd>{lesson.instructor.name}</dd>
                </div>
              )}
              {lesson.room && (
                <div>
                  <dt>수업 장소</dt>
                  <dd>{lesson.room.name}</dd>
                </div>
              )}
            </dl>
          </div>
        )}
        {reservationLink && reservation.isPending && (
          <p
            role="status"
            className="menu-muted"
          >
            관련 예약을 확인하는 중입니다.
          </p>
        )}
        {reservationLink && reservation.isError && (
          <p
            role="status"
            className="menu-note"
          >
            관련 예약을 조회할 수 없습니다.
          </p>
        )}
      </article>
    </Dialog>
  );

  return { open, dialog };
}
