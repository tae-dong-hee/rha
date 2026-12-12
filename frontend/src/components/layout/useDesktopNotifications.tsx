import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

function permitted() {
  return window.isSecureContext && window.Notification?.permission === "granted";
}

export function useDesktopNotifications(userId: number, available: boolean) {
  const key = "rha:pc-notifications:" + userId;
  const [enabled, setEnabled] = useState(() => {
    try {
      return available && permitted() && localStorage.getItem(key) === "on";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!available) return;
    const sync = (event: StorageEvent) => {
      if (event.key === key) setEnabled(permitted() && event.newValue === "on");
    };
    const checkPermission = () => {
      if (!permitted()) setEnabled(false);
    };
    window.addEventListener("storage", sync);
    window.addEventListener("focus", checkPermission);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", checkPermission);
    };
  }, [available, key]);

  async function toggle() {
    if (!enabled) {
      if (!window.isSecureContext || !window.Notification) {
        toast.error("PC 알림을 지원하는 브라우저에서 HTTPS로 접속해 주세요.");
        return;
      }
      try {
        const permission =
          Notification.permission === "default"
            ? await Notification.requestPermission()
            : Notification.permission;
        if (permission !== "granted") {
          toast.info(
            "브라우저의 사이트 설정에서 르하 알림을 허용해 주세요. 현재는 화면에만 표시됩니다.",
          );
          return;
        }
      } catch {
        toast.error("PC 알림을 켜지 못했습니다. 브라우저 알림 설정을 확인해 주세요.");
        return;
      }
    }
    setEnabled(!enabled);
    try {
      localStorage.setItem(key, enabled ? "off" : "on");
    } catch {
      // 저장이 제한된 브라우저에서는 현재 창에만 적용한다.
    }
    toast.success(
      enabled ? "이제 르하 화면에서만 알림을 받습니다." : "르하 창을 열어 두면 PC 알림을 받습니다.",
    );
  }

  const menuItem = available && (
    <DropdownMenuItem onSelect={() => void toggle()}>
      {enabled ? "PC 알림 끄기" : "PC 알림 켜기"}
    </DropdownMenuItem>
  );
  return { enabled: available && enabled && permitted(), menuItem };
}
