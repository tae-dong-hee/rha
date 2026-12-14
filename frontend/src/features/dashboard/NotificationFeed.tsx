import { Fragment, useEffect, useRef } from "react";
import { ChevronRight } from "lucide-react";
import { useGetMyNotificationsInfinite, type Notification } from "@/api/generated/api";
import { QueryState } from "@/features/admin/AdminUI";
import { NOTIFICATION_POLL_MS, visibleNotice } from "@/features/member/pages/NotificationDetail";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Button } from "@/components/ui/button";
import { seoulDate, seoulTime } from "./model";

export function NotificationFeed({ onOpen }: { onOpen: (item: Notification) => void }) {
  const query = useGetMyNotificationsInfinite(
    { size: 20 },
    {
      query: {
        initialPageParam: 1,
        getNextPageParam: ({ pageInfo }) =>
          pageInfo.page < pageInfo.totalPages ? pageInfo.page + 1 : undefined,
        refetchInterval: NOTIFICATION_POLL_MS,
      },
    },
  );
  const { fetchNextPage, hasNextPage, isFetching, isError } = query;
  const list = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!list.current || !more.current || !hasNextPage || isFetching || isError) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) void fetchNextPage({ cancelRefetch: false });
      },
      { root: list.current, rootMargin: "0px 0px 64px" },
    );
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [hasNextPage, isFetching, isError, fetchNextPage]);

  if (!query.data) return <QueryState query={query}>{null}</QueryState>;
  const seen = new Set<number>();
  const items = query.data.pages
    .flatMap((page) => page.content)
    .filter((item) => {
      if (!visibleNotice(item) || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  if (!items.length && !hasNextPage)
    return <p className="notification-feed-empty">새로운 알림이 없습니다.</p>;
  let previousDate = "";
  return (
    <div
      className="notification-feed"
      ref={list}
      role="region"
      aria-label="최근 알림 목록"
      tabIndex={0}
    >
      {items.map((item) => {
        const date = seoulDate(item.createdAt);
        const showDate = date !== previousDate;
        previousDate = date;
        const [year, month, day] = date.split("-");
        return (
          <Fragment key={item.id}>
            {showDate && (
              <h3 className="notification-day">
                <time dateTime={date}>
                  {year.slice(-2)}년 {Number(month)}월 {Number(day)}일
                </time>
              </h3>
            )}
            <button
              type="button"
              className="notification-feed-item"
              onClick={() => onOpen(item)}
            >
              <span className="notification-feed-meta">
                <time dateTime={item.createdAt}>{seoulTime(item.createdAt)}</time>
                <StatusBadge
                  domain="notification"
                  status={item.read ? "READ" : "UNREAD"}
                />
              </span>
              <strong>{item.title}</strong>
              <span className="notification-feed-message">{item.message}</span>
              <ChevronRight
                aria-hidden
                size={15}
              />
            </button>
          </Fragment>
        );
      })}
      {hasNextPage && (
        <Button
          ref={more}
          variant="ghost"
          disabled={isFetching}
          onClick={() => void fetchNextPage({ cancelRefetch: false })}
        >
          {query.isFetchNextPageError
            ? "이전 알림 다시 불러오기"
            : query.isFetchingNextPage
              ? "불러오는 중"
              : "이전 알림 더 보기"}
        </Button>
      )}
    </div>
  );
}
