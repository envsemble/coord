import { useLayoutEffect, useRef, useState } from "react";

const MAX_LEVEL = 3;
const HYSTERESIS = 24;

// Whether text in a bar is cut short, such as a breadcrumb or the model's
// title ending in an ellipsis.
const truncated = (bar) =>
  [...bar.querySelectorAll("*")].some(
    (node) => node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1,
  );

// Keeps the bars over the canvas on one band. Level 1 turns the view switcher
// into a select; level 2 also hides text labels; level 3 drops the zoom step
// buttons (wheel, pinch, keys and the zoom level remain). Bars that no
// longer fit on one row, overflow or cut their text short (a long
// breadcrumb) crowd the band. A level is left again only once the band is
// wider than where it last crowded. `resetKey` starts over at level
// 0, as for another model; a new `contentKey` (other controls, as when a
// family switches between its capture and a proposal) is measured at once,
// keeping the level.
export function useToolbarDensity(topRef, resetKey, contentKey) {
  const [level, setLevel] = useState(0);
  const limits = useRef([]);
  useLayoutEffect(() => {
    limits.current = [];
    setLevel(0);
  }, [resetKey]);
  useLayoutEffect(() => {
    const top = topRef.current;
    if (!top || typeof ResizeObserver !== "function") return;
    const check = () => {
      const width = top.clientWidth;
      const bars = [...top.querySelectorAll(".coord-bar")];
      if (!width || !bars.length) return;
      const row = Math.min(...bars.map((bar) => bar.offsetTop));
      const crowded = bars.some(
        (bar) =>
          bar.offsetTop > row + 4 || bar.scrollWidth > bar.clientWidth + 1,
      );
      const cut = bars.some(truncated);
      setLevel((current) => {
        if (current > 0 && width > limits.current[current - 1] + HYSTERESIS)
          return current - 1;
        if ((crowded || cut) && current < MAX_LEVEL) {
          limits.current[current] = width;
          return current + 1;
        }
        return current;
      });
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(top);
    for (const bar of top.querySelectorAll(".coord-bar")) observer.observe(bar);
    return () => observer.disconnect();
  }, [topRef, level, resetKey, contentKey]);
  return level;
}
