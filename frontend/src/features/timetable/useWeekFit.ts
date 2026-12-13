import { useLayoutEffect, useRef } from "react";

export function useWeekFit() {
  const calendar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = calendar.current;
    const body = root?.querySelector<HTMLElement>(".week-cards-body");
    const workspace = root?.closest<HTMLElement>(".lesson-workspace");
    if (!root || !body || !workspace) return;
    const panel = root.closest<HTMLElement>('[role="tabpanel"]');
    const head = root.firstElementChild;
    let frame = 0;
    const resize = () => {
      const top =
        root.getBoundingClientRect().top -
        workspace.getBoundingClientRect().top +
        workspace.scrollTop +
        (panel?.scrollTop ?? 0);
      const height = Math.max(96, Math.floor(workspace.clientHeight - top) - 3);
      root.style.setProperty("--week-height", height + "px");
      const available = height - (head?.clientHeight ?? 0) - 6;
      const daily = root.parentElement?.dataset.daily === "true";
      body.style.removeProperty("height");
      body.removeAttribute("data-tight");
      // A single phone column must keep readable names even for simultaneous lessons.
      if (daily && root.clientWidth < 960) {
        body.style.removeProperty("--week-scale");
        body.style.removeProperty("--week-font");
        return;
      }
      const measure = (size: number) => {
        body.style.setProperty("--week-font", size + "px");
        return body.getBoundingClientRect().height;
      };
      // Fit the natural size of the busiest time slot, including wrapped names.
      const max = daily ? 21 : Math.min(20, Math.max(12, root.clientWidth / 125));
      const min = 12;
      let scale = Math.min(1, root.clientWidth / (daily ? 340 : 1430));
      body.style.setProperty("--week-scale", String(scale));
      if (measure(min) > available) body.setAttribute("data-tight", "");
      for (let i = 0; i < 12; i++) {
        const used = measure(min);
        if (used <= available) break;
        scale *= Math.max(0.8, Math.min(0.97, available / used));
        body.style.setProperty("--week-scale", String(scale));
      }
      let low = min,
        high = max;
      for (let i = 0; i < 7; i++) {
        const mid = (low + high) / 2;
        if (measure(mid) > available) high = mid;
        else low = mid;
      }
      if (measure(Math.floor(low * 10) / 10) <= available)
        body.style.height = Math.floor(available / scale) + "px";
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(resize);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(workspace);
    workspace
      .querySelectorAll(
        ".lesson-view-header, .timetable-main-toolbar, .week-cards-summary, .week-cards-head",
      )
      .forEach((node) => observer.observe(node));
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
    };
  }, []);
  return calendar;
}
