import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BellRing, CalendarCheck, CalendarMinus, CalendarOff, ChevronRight } from "lucide-react";
import * as api from "@/api/generated/api";
import type { Screen } from "@/app/routes";
import type { UserRole } from "@/config/access";
import { useMediaQuery } from "@/hooks/use-mobile";
import { seoulTime } from "@/features/dashboard/model";
import {
  notificationCategories,
  useNotificationDetail,
} from "@/features/member/pages/NotificationDetail";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import "./live-notifications.css";

type Props = {
  role: UserRole;
  onArrival: () => void;
  onNavigate: (screen: Screen, id?: number) => void;
};

export function LiveNotifications({ role, onArrival, onNavigate }: Props) {
  const mobile = useMediaQuery("(max-width: 767px), (hover: none) and (pointer: coarse)");
  const showPopup = mobile || role === "ADMIN";
  const detail = useNotificationDetail(role, onNavigate);
  const client = useQueryClient();
  const [stack, setStack] = useState<api.Notification[]>([]);
  const previous = useRef<Set<number>>(undefined);
  const { data } = api.useGetMyNotifications(
    { page: 1, size: 20 },
    { query: { refetchInterval: 10_000, refetchOnWindowFocus: true } },
  );

  const receive = useEffectEvent((items: api.Notification[]) => {
    const known = previous.current;
    previous.current = new Set(items.map((item) => item.id));
    // 첫 조회는 기준으로만 사용한다. 읽은 항목도 기억해야 다시 뜨지 않는다.
    if (!known) return;
    const unread = items.filter((item) => !item.read && !item.readAt);
    const hasNew = unread.some((item) => !known.has(item.id));
    setStack((current) => {
      if (!showPopup) return [];
      const pending = new Set(current.map((item) => item.id));
      return unread.filter((item) => !known.has(item.id) || pending.has(item.id));
    });
    if (hasNew) onArrival();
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
    if (data) receive(data.content);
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
