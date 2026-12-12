import { useLayoutEffect, useRef } from "react";

// Measure the actual wrapped rows. A crowded week can still scroll at the minimum readable size.
export function useWeekFit(fit: boolean) {
  const calendar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = calendar.current;
    const body = root?.querySelector<HTMLElement>(".week-cards-body");
    if (!root || !body) return;
    let frame = 0;
    const resize = () => {
      const panel = root.closest('[role="tabpanel"]');
      const bottom = Math.min(
        window.innerHeight,
        panel?.getBoundingClientRect().bottom ?? window.innerHeight,
      );
      const top = root.getBoundingClientRect().top;
      const height = Math.max(280, Math.floor(bottom - top - 12));
      root.style.setProperty("--week-height", height + "px");
      if (!fit) return;
      const available = height - (root.firstElementChild?.clientHeight ?? 0) - 4;
      body.style.removeProperty("height");
      let low = 11,
        high = Math.min(22, root.clientWidth / 108);
      const measure = (size: number) => {
        body.style.setProperty("--week-font", size + "px");
        return body.getBoundingClientRect().height;
      };
      // Keep the full equipment panel when it fits without shrinking lesson text too far.
      body.removeAttribute("data-compact-zone");
      if (body.querySelector(".cardio-meter") && measure(13) > available) {
        body.setAttribute("data-compact-zone", "");
      }
      for (let i = 0; i < 7; i++) {
        const mid = (low + high) / 2;
        if (measure(mid) > available - 2) high = mid;
        else low = mid;
      }
      if (measure(Math.floor(low * 10) / 10) <= available) body.style.height = available + "px";
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(resize);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(root);
    const toolbar = root.closest(".timetable-page")?.querySelector(".timetable-main-toolbar");
    if (toolbar) observer.observe(toolbar);
    const changes = new MutationObserver(schedule);
    changes.observe(body, { subtree: true, childList: true, characterData: true });
    window.addEventListener("resize", schedule);
    document.fonts.addEventListener("loadingdone", schedule);
    resize();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      changes.disconnect();
      window.removeEventListener("resize", schedule);
      document.fonts.removeEventListener("loadingdone", schedule);
      body.style.removeProperty("height");
      body.style.removeProperty("--week-font");
      body.removeAttribute("data-compact-zone");
    };
  }, [fit]);
  return calendar;
}
