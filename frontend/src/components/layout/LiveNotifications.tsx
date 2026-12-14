import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BellRing, CalendarCheck, CalendarMinus, CalendarOff, ChevronRight } from "lucide-react";
import * as api from "@/api/generated/api";
import type { Screen } from "@/app/routes";
import type { UserRole } from "@/config/access";
import { seoulTime } from "@/features/dashboard/model";
import {
  notificationCategories,
  visibleNotice,
  useNotificationDetail,
} from "@/features/member/pages/NotificationDetail";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import "./live-notifications.css";

type Props = {
  role: UserRole;
  mobile: boolean;
  desktopUserId?: number;
  soundEnabled: boolean;
  onArrival: () => void;
  onNavigate: (screen: Screen, id?: number) => void;
};

export function LiveNotifications({
  role,
  mobile,
  desktopUserId,
  soundEnabled,
  onArrival,
  onNavigate,
}: Props) {
  const desktop = role === "ADMIN" && desktopUserId !== undefined;
  const showPopup = mobile || role === "ADMIN";
  const detail = useNotificationDetail(role, onNavigate);
  const client = useQueryClient();
  const [stack, setStack] = useState<api.Notification[]>([]);
  const previous = useRef<Set<number>>(undefined);
  const { data } = api.useGetMyNotifications(
    { page: 1, size: 20 },
    {
      query: {
        refetchInterval: 10_000,
        refetchIntervalInBackground: desktop,
        refetchOnWindowFocus: true,
      },
    },
  );

  const displayed = useRef(new Map<number, Notification>());
  useEffect(() => {
    const notices = displayed.current;
    return () => {
      for (const notice of notices.values()) notice.close();
      notices.clear();
    };
  }, [desktop, desktopUserId]);

  // 잠금 화면에는 회원 이름, 이용권 잔여 횟수와 신청 사유를 보내지 않는다.
  function sendToDesktop(item: api.Notification) {
    if (!desktop || window.Notification?.permission !== "granted") return false;
    try {
      const notice = new Notification(
        "르하 | " + (notificationCategories[item.type] ?? "새 알림"),
        {
          body: seoulTime(item.createdAt) + "에 도착한 알림을 르하에서 확인하세요.",
          icon: "/favicon.png",
          tag: `rha-${desktopUserId}-${item.id}`,
          silent: !soundEnabled,
          lang: "ko",
        },
      );
      const notices = displayed.current;
      notices.set(item.id, notice);
      notice.onclick = () => {
        if (!notices.delete(item.id)) return;
        notice.close();
        window.focus();
        void detail.open(item);
      };
      notice.onclose = () => notices.delete(item.id);
      notice.onerror = () => {
        if (notices.delete(item.id)) setStack((current) => [item, ...current]);
      };
      return true;
    } catch {
      return false;
    }
  }

  const receive = useEffectEvent((items: api.Notification[]) => {
    const known = previous.current;
    previous.current = new Set(items.map((item) => item.id));
    // 첫 조회는 기준으로만 사용한다. 읽은 항목도 기억해야 다시 뜨지 않는다.
    if (!known) return;
    const unread = items.filter((item) => !item.read && !item.readAt);
    const pending = new Set(unread.map((item) => item.id));
    for (const [id, notice] of displayed.current) {
      if (!pending.has(id)) {
        displayed.current.delete(id);
        notice.close();
      }
    }
    const fresh = unread.filter((item) => !known.has(item.id));
    const inPage = fresh.filter((item) => !sendToDesktop(item));
    setStack((current) =>
      showPopup ? [...inPage, ...current.filter((item) => pending.has(item.id))] : [],
    );
    if (inPage.length) onArrival();
    const options = { cancelRefetch: false };
    void client.invalidateQueries(
      { queryKey: api.getGetMyUnreadNotificationCountQueryKey() },
      options,
    );
    void client.invalidateQueries(
      { queryKey: api.getGetMyNotificationsInfiniteQueryKey() },
      options,
    );
  });
  useEffect(() => {
    if (data) receive(data.content.filter(visibleNotice));
  }, [data]);

  const active = showPopup && !detail.dialog ? stack[0] : undefined;
  const dismiss = (id: number) => setStack((items) => items.filter((item) => item.id !== id));
  return (
    <>
      <span
        className="sr-only"
        role="status"
        aria-atomic="true"
      >
        {active ? `${active.title} ${active.message}` : ""}
      </span>
      {active && (
        <NotificationStack
          key={active.id}
          items={stack}
          mobile={mobile}
          onDismiss={() => dismiss(active.id)}
          onOpen={async () => {
            if (await detail.open(active)) dismiss(active.id);
          }}
        />
      )}
      {detail.dialog}
    </>
  );
}

function NotificationStack({
  items,
  mobile,
  onDismiss,
  onOpen,
}: {
  items: api.Notification[];
  mobile: boolean;
  onDismiss: () => void;
  onOpen: () => void;
}) {
  const [item, next, third] = items;
  const [focused, setFocused] = useState(false);
  const close = useEffectEvent(onDismiss);
  useEffect(() => {
    if (!mobile || focused) return;
    const timer = window.setTimeout(() => close(), 8_000);
    return () => window.clearTimeout(timer);
  }, [mobile, focused]);

  const canceled = item.type.includes("CANCELED") || item.type === "ABSENCE_REJECTED";
  const Icon = canceled
    ? CalendarMinus
    : item.type.startsWith("ABSENCE_")
      ? CalendarOff
      : item.type.startsWith("RESERVATION_")
        ? CalendarCheck
        : BellRing;
  return (
    <aside
      className="live-notices"
      aria-label="새 알림"
      data-mobile={mobile}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      {!mobile && third && (
        <div
          className="live-notice-behind"
          aria-hidden
        >
          <span>{third.title}</span>
        </div>
      )}
      {!mobile && next && (
        <div
          className="live-notice-behind"
          aria-hidden
        >
          <span>{next.title}</span>
          <strong>외 {items.length - 1}건</strong>
        </div>
      )}
      <Card
        size="sm"
        className="live-notice"
        data-canceled={canceled}
      >
        <button
          type="button"
          className="live-notice-open"
          onClick={onOpen}
          aria-haspopup="dialog"
          aria-label={`${item.title}, 상세 보기`}
        >
          <span className="live-notice-heading">
            <Icon
              size={16}
              aria-hidden
            />
            {notificationCategories[item.type] ?? "새 알림"}
            <time dateTime={item.createdAt}>{seoulTime(item.createdAt)}</time>
            {mobile && next && <span>외 {items.length - 1}건</span>}
          </span>
          <span>
            <strong>{item.title}</strong>
            <span className="live-notice-message">{item.message}</span>
          </span>
          {!mobile && (
            <span className="live-notice-link">
              상세 보기{" "}
              <ChevronRight
                size={16}
                aria-hidden
              />
            </span>
          )}
        </button>
        <Button
          variant="ghost"
          size="sm"
          aria-label="새 알림 닫기"
          onClick={onDismiss}
        >
          닫기
        </Button>
      </Card>
    </aside>
  );
}
