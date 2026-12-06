import { useLayoutEffect, useRef, useState } from "react";

// Browser history stores only an opaque entry key. Member details and search
// terms stay in memory for the lifetime of the signed-in workspace.
export function useScreenHistory<T>(initial: T, enabled = true) {
  const first = useRef(initial);
  const entries = useRef([initial]);
  const owner = useRef("");
  const index = useRef(0);
  const [route, setRoute] = useState(initial);
  useLayoutEffect(() => {
    if (!enabled) return;
    owner.current = Math.random().toString(36).slice(2);
    entries.current = [first.current];
    index.current = 0;
    setRoute(first.current);
    const markHome = () => history.replaceState({ owner: owner.current, index: 0 }, "");
    markHome();
    const restore = (event: PopStateEvent) => {
      const target = event.state;
      if (target?.owner === owner.current && entries.current[target.index] !== undefined) {
        index.current = target.index;
      } else {
        index.current = 0;
        markHome();
      }
      setRoute(entries.current[index.current]);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [enabled]);
  function navigate(next: T, replace = false) {
    if (replace) {
      entries.current[index.current] = next;
    } else {
      const position = index.current + 1;
      history.pushState({ owner: owner.current, index: position }, "");
      entries.current.splice(position, entries.current.length, next);
      index.current = position;
    }
    setRoute(next);
  }
  return { route, navigate, position: index.current, previous: entries.current[index.current - 1] };
}
