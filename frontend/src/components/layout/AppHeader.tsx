import { useRef } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type AppHeaderProps = {
  location: ReactNode;
  bell: ReactNode;
  notificationSetting: ReactNode;
  name: string;
  unreadCount: number;
  onNotificationClick: () => void;
  onLogout: (trigger?: HTMLElement) => void;
};

function AppHeader({
  location,
  bell,
  notificationSetting,
  name,
  unreadCount,
  onNotificationClick,
  onLogout,
}: AppHeaderProps) {
  const accountTrigger = useRef<HTMLButtonElement>(null);
  return (
    <header className="topbar">
      <div className="app-header-location">{location}</div>
      <Button
        variant="ghost"
        aria-label={`알림함, 읽지 않은 알림 ${unreadCount}건`}
        onClick={onNotificationClick}
      >
        알림
        {unreadCount > 0 && (
          <span
            className="notification-unread-count"
            aria-hidden
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </Button>
      {bell}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={accountTrigger}
            variant="ghost"
            aria-label={`${name} 계정 메뉴`}
          >
            {name} 계정 메뉴
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {notificationSetting}
          <DropdownMenuItem onSelect={() => onLogout(accountTrigger.current ?? undefined)}>
            로그아웃
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
export { AppHeader };
