import { useLayoutEffect, useRef } from "react";

export function useWeekFit(fit: boolean) {
  const calendar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = calendar.current;
    const body = root?.querySelector<HTMLElement>(".week-cards-body");
    const workspace = root?.closest<HTMLElement>(".lesson-workspace");
    if (!root || !body || !workspace) return;
    const panel = root.closest<HTMLElement>('[role="tabpanel"]');
    const head = root.firstElementChild;
    // On a narrow panel, open a populated column even if Monday has no lessons.
    const first = body.querySelector<HTMLElement>(".week-cards-cell");
    const target = body.querySelector<HTMLElement>(".week-cards-cell:has(.week-cards-lesson)");
    if (first && target && root.scrollWidth > root.clientWidth && root.scrollLeft === 0) {
      root.scrollLeft = target.offsetLeft - first.offsetLeft;
    }
    let frame = 0;
    const resize = () => {
      // Measure the workspace, never the calendar whose size we are changing.
      const top =
        root.getBoundingClientRect().top -
        workspace.getBoundingClientRect().top +
        workspace.scrollTop +
        (panel?.scrollTop ?? 0);
      const height = Math.max(200, Math.floor(workspace.clientHeight - top) - 2);
      root.style.setProperty("--week-height", height + "px");
      const available = height - (head?.clientHeight ?? 0) - 4;
      body.style.removeProperty("height");
      body.style.removeProperty("--week-scale");
      body.removeAttribute("data-compact-zone");
      body.removeAttribute("data-tight");
      if (!fit) {
        body.removeAttribute("data-snug");
        if (body.getBoundingClientRect().height > available) {
          body.setAttribute("data-snug", "");
          // Wider columns at a smaller scale can also remove a line of wrapping.
          if (root.clientWidth >= 960 && body.getBoundingClientRect().height > available) {
            for (const scale of [0.98, 0.95, 0.9, 0.85, 0.8, 0.75]) {
              body.style.setProperty("--week-scale", String(scale));
              if (body.getBoundingClientRect().height <= available) break;
              // Keep long schedules at full size if they need to scroll anyway.
              body.style.removeProperty("--week-scale");
            }
          }
        }
        return;
      }
      let low = 11;
      let high = Math.max(low, Math.min(22, root.clientWidth / 108));
      const measure = (size: number) => {
        body.style.setProperty("--week-font", size + "px");
        return body.getBoundingClientRect().height;
      };
      if (body.querySelector(".cardio-meter") && measure(13) > available) {
        body.setAttribute("data-compact-zone", "");
      }
      // Preserve a gap for empty slots, but give lessons priority on a packed day.
      if (measure(low) > available && body.querySelector(".week-cards-lesson")) {
        body.setAttribute("data-tight", "");
      }
      let scale = 1;
      if (root.clientWidth >= 960 && measure(low) > available) {
        // Allow a little more room for wrapping. Very large rosters remain scrollable.
        for (const candidate of [0.95, 0.9, 0.85, 0.8, 0.75, 0.7]) {
          scale = candidate;
          body.style.setProperty("--week-scale", String(candidate));
          if (measure(low) <= available) break;
        }
      }
      for (let i = 0; i < 7; i++) {
        const mid = (low + high) / 2;
        if (measure(mid) > available - 2) high = mid;
        else low = mid;
      }
      if (measure(Math.floor(low * 10) / 10) <= available) {
        body.style.height = Math.floor(available / scale) + "px";
      }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(resize);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(workspace);
    workspace
      .querySelectorAll(
        ".lesson-view-header, .timetable-main-toolbar, .week-cards-summary, .week-day-switch, .week-cards-head",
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
      body.style.removeProperty("height");
      body.removeAttribute("data-snug");
      body.style.removeProperty("--week-font");
      body.style.removeProperty("--week-scale");
      body.removeAttribute("data-compact-zone");
      body.removeAttribute("data-tight");
    };
  }, [fit]);
  return calendar;
}
