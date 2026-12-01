// A column that stays in view as the page scrolls, however tall it is, with no scrollbar of its own.
// One that fits below the page's top is held there (position: sticky). One taller than the window
// scrolls with the page until its end comes into view, then stays there; scrolling back up brings
// it along until its top is back in view, then it stays there instead. Its CSS gives it its resting
// offset (`position: sticky; inset-block-start`); this sets the offset on the column itself as the
// page scrolls, only when it changes, and measures again as the column or the window changes size;
// it holds still while the page brings something into view itself (the scroller's `data-revealing`).
import { useEffect, useRef } from 'react';

/** The element that scrolls the page `element` is on. */
export function scrollParent(element: HTMLElement): HTMLElement | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) if (/auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent;
  return null;
}

export function useStickyColumn<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const element = ref.current, scroller = element && scrollParent(element);
    if (!element || !scroller) return;
    let last = scroller.scrollTop, offset: number | null = null, rest = 0, lowest = 0;
    /** Where the column rests (its CSS offset, read with ours lifted) and how far up it may go to show its end. */
    const measure = () => {
      element.style.removeProperty('inset-block-start');
      rest = parseFloat(getComputedStyle(element).insetBlockStart) || 0;
      lowest = Math.min(rest, scroller.clientHeight - element.offsetHeight);
      const was = offset;
      offset = null;
      place(was === null ? 0 : rest - was);
    };
    const place = (delta: number) => {
      const next = Math.min(rest, Math.max(lowest, (offset ?? rest) - delta));
      if (next === offset) return;
      offset = next;
      element.style.insetBlockStart = next === rest ? '' : next + 'px';
    };
    // While the page brings something into view itself (`data-revealing`), the column holds still.
    const scroll = () => { const now = scroller.scrollTop; if (!('revealing' in scroller.dataset)) place(now - last); last = now; };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(scroller);
    scroller.addEventListener('scroll', scroll, { passive: true });
    measure();
    return () => { observer.disconnect(); scroller.removeEventListener('scroll', scroll); element.style.removeProperty('inset-block-start'); };
  }, []);
  return ref;
}
