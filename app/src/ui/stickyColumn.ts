// A column that stays in view as the page scrolls, however tall it is, with no scrollbar of its own.
// One that fits below the page's top is held there (position: sticky). One taller than the window
// scrolls with the page until its end comes into view, then stays there; scrolling back up brings
// it along until its top is back in view, then it stays there instead. Its CSS places it at
// `inset-block-start: var(--sticky-top, <its resting offset>)`; this sets --sticky-top as the page
// scrolls and as the column or the window changes size.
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
      element.style.removeProperty('--sticky-top');
      rest = parseFloat(getComputedStyle(element).insetBlockStart) || 0;
      lowest = Math.min(rest, scroller.clientHeight - element.offsetHeight);
      place(0);
    };
    const place = (delta: number) => {
      offset = Math.min(rest, Math.max(lowest, (offset ?? rest) - delta));
      element.style.setProperty('--sticky-top', offset + 'px');
    };
    const scroll = () => { const now = scroller.scrollTop; place(now - last); last = now; };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(scroller);
    scroller.addEventListener('scroll', scroll, { passive: true });
    measure();
    return () => { observer.disconnect(); scroller.removeEventListener('scroll', scroll); element.style.removeProperty('--sticky-top'); };
  }, []);
  return ref;
}
