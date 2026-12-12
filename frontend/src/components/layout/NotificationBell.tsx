import { useEffect, useRef, useState } from "react";
import { BellOff, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";

export function useNotificationBell(userId: number) {
  const key = "rha:notification-sound:" + userId;
  const [enabled, setEnabled] = useState(() => {
    try {
      return localStorage.getItem(key) === "on";
    } catch {
      return false;
    }
  });
  const context = useRef<AudioContext | null>(null);
  function unlock() {
    if (!window.AudioContext) return;
    context.current ??= new AudioContext();
    if (context.current.state === "suspended") void context.current.resume().catch(() => {});
  }
  useEffect(() => {
    if (!enabled) return;
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      const ctx = context.current;
      context.current = null;
      if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
    };
  }, [enabled]);
  function ring() {
    if (!enabled || document.visibilityState !== "visible") return;
    navigator.vibrate?.(180);
    const ctx = context.current;
    if (!ctx || ctx.state !== "running") return;
    const tone = ctx.createOscillator(),
      volume = ctx.createGain(),
      t = ctx.currentTime;
    tone.frequency.setValueAtTime(880, t);
    tone.frequency.setValueAtTime(1175, t + 0.12);
    volume.gain.setValueAtTime(0.0001, t);
    volume.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    tone.connect(volume);
    volume.connect(ctx.destination);
    tone.start(t);
    tone.stop(t + 0.33);
    tone.onended = () => {
      tone.disconnect();
      volume.disconnect();
    };
  }
  const label = enabled ? "알림 소리와 진동 끄기" : "알림 소리와 진동 켜기";
  const bell = (
    <Button
      size="icon"
      variant="ghost"
      aria-label={label}
      title={label}
      aria-pressed={enabled}
      className="notification-bell"
      onClick={() => {
        if (!enabled) unlock();
        setEnabled(!enabled);
        try {
          localStorage.setItem(key, enabled ? "off" : "on");
        } catch {
          /* The setting still applies to this session. */
        }
      }}
    >
      {enabled ? <BellRing aria-hidden="true" /> : <BellOff aria-hidden="true" />}
    </Button>
  );
  return { bell, ring, soundEnabled: enabled };
}
