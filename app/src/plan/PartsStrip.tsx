// A work item's parts under its title: a strip of nodes in their numbers' order, joined by edges,
// the open part selected; and at the end of a part's plan, the part after it.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { IconButton, Pager } from '@envsemble/envui';
import { IconArrowForward } from '@envsemble/envui/icons/ArrowForward';
import { IconChevronBackward } from '@envsemble/envui/icons/ChevronBackward';
import { IconChevronForward } from '@envsemble/envui/icons/ChevronForward';
import { nextPart, nodeFacts, type Part, type Parts } from './parts';
import { workTarget } from '../navigation/targets';
import { wholeNumber } from '../ui/format';
import { useWindowActions } from '../window/windowContext';
import { MissingNode, WorkEdge, WorkNode } from './WorkNode';
import { SeenMark } from '../ui/badges';
import { workMark, workSubject } from '../seen/marks';
import { useSeenRecord } from '../seen/seenStore';

/** A part as its node's link says it: its place, title, status and steps, and whether it is new to the user. */
function partLabel(part: Part, count: number, title: string, facts: ReturnType<typeof nodeFacts>, fresh: boolean) {
  const steps = facts.counts ? ', ' + facts.counts.done + ' of ' + facts.counts.total + ' steps done' : '';
  return 'Part ' + part.number + ' of ' + count + ': ' + title + ', ' + facts.status.label + steps + (fresh ? ', new' : '');
}

/** Where an item stands in a list that scrolls sideways, from the start of what the list holds (however it is scrolled). */
const placeIn = (list: HTMLElement, item: HTMLElement) => { const start = item.offsetLeft - list.offsetLeft; return { start, end: start + item.offsetWidth }; };
/** Whether any of an item shows in its list as it is scrolled. */
function inSight(list: HTMLElement, item: HTMLElement): boolean {
  const { start, end } = placeIn(list, item);
  return start < list.scrollLeft + list.clientWidth && end > list.scrollLeft;
}
/** How far the strip fades at an end where it has more parts, in rem; the button that scrolls on stands in the clear start of it. */
const fadeRem = 4.5;

/**
 * The strip: every part of the work item as a node, joined by edges, the open one selected and the
 * others waiting on the person breathing; a part the user has not opened yet is marked New. It
 * scrolls sideways when the parts are more than fit, starting with the open part in view; their
 * order stays one line.
 */
export function PartsStrip({ parts }: { parts: Parts }) {
  const { open, projectId } = useWindowActions();
  const record = useSeenRecord(projectId);
  const strip = useRef<HTMLOListElement>(null);
  const count = parts.parts.length;
  // While its parts are more than fit, the strip fades where parts are out of sight, and a ghost
  // button over each end that has more scrolls on; the buttons take no room, so the strip is as wide
  // whether they show or not. A wheel turned over the strip moves it sideways while it has parts that
  // way, then the page.
  const [more, setMore] = useState({ start: false, end: false });
  /** The open part wholly in view, clear of the fades: the strip scrolls itself sideways, never the page. */
  const reveal = () => {
    const list = strip.current, item = list?.children[parts.open] as HTMLElement | undefined;
    if (!list || !item || list.scrollWidth <= list.clientWidth + 1) return;
    const fade = fadeRem * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
    const { start, end } = placeIn(list, item), last = list.scrollWidth - list.clientWidth;
    const from = list.scrollLeft + (list.scrollLeft > 1 ? fade : 0), to = list.scrollLeft + list.clientWidth - (list.scrollLeft < last - 1 ? fade : 0);
    if (start < from || end > to) list.scrollLeft = Math.min(last, Math.max(0, start - (list.clientWidth - item.offsetWidth) / 2));
  };
  useLayoutEffect(reveal, [parts.open, count]);
  // Whether the open part is in sight: the user may scroll it away, and a resize then leaves the strip where they put it.
  const follows = useRef(true);
  useEffect(() => {
    const list = strip.current;
    if (!list) return;
    const mark = () => {
      const start = list.scrollLeft > 1, end = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
      setMore(was => was.start === start && was.end === end ? was : { start, end });
      const item = list.children[parts.open] as HTMLElement | undefined;
      follows.current = !item || inSight(list, item);
    };
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const room = event.deltaY < 0 ? list.scrollLeft : list.scrollWidth - list.clientWidth - list.scrollLeft;
      if (room <= 1) return;
      event.preventDefault();
      list.scrollLeft += event.deltaY;
    };
    // As the strip changes width with the window, the open part comes wholly into view again while it
    // was in sight; one the user scrolled away from stays away.
    const observer = new ResizeObserver(() => { if (follows.current) reveal(); mark(); });
    observer.observe(list);
    list.addEventListener('scroll', mark, { passive: true });
    list.addEventListener('wheel', wheel, { passive: false });
    mark();
    return () => { observer.disconnect(); list.removeEventListener('scroll', mark); list.removeEventListener('wheel', wheel); };
  }, [count, parts.open]);
  const scroll = (way: -1 | 1) => { const list = strip.current; list?.scrollBy({ left: way * list.clientWidth * 0.75, behavior: 'smooth' }); };
  const moreAt = [more.start && 'start', more.end && 'end'].filter(Boolean).join(' ') || undefined;
  return <nav className="parts-strip" aria-label={'Parts of ' + wholeNumber(parts.whole.id)} data-more={moreAt} style={{ '--parts-strip-fade': fadeRem + 'rem' } as CSSProperties}>
    {more.start && <IconButton variant="ghost" size="sm" className="parts-strip-scroll" data-end="start" icon={<IconChevronBackward />} aria-label="Earlier parts" onClick={() => scroll(-1)} />}
    <ol ref={strip} className="parts-strip-list">
      {parts.parts.map((part, index) => {
        let node: ReactNode;
        if (part.work) {
          const work = part.work, facts = nodeFacts(work);
          // A part waiting on the person points there; the open one says so in its status line.
          const asked = facts.status.key === 'your_turn' && index !== parts.open;
          const fresh = index !== parts.open && workMark(record, workSubject(work)) === 'new';
          node = <WorkNode number={part.number} title={work.title} status={facts.status} counts={facts.counts} planning={facts.planning} mark={fresh && <SeenMark mark="new" />}
            current={index === parts.open} asked={asked} label={partLabel(part, count, work.title, facts, fresh)} onOpen={() => open(workTarget(work.id))} />;
        } else {
          // A part this project does not have: its number, and why it does not open.
          node = <MissingNode number={part.number} workId={part.id} />;
        }
        return <li key={part.id} className="parts-strip-item">{index > 0 && <WorkEdge />}{node}</li>;
      })}
    </ol>
    {more.end && <IconButton variant="ghost" size="sm" className="parts-strip-scroll" data-end="end" icon={<IconChevronForward />} aria-label="Later parts" onClick={() => scroll(1)} />}
  </nav>;
}

/** At the end of a part's plan, the part after it, which opens it; nothing after the last part. */
export function NextPart({ parts }: { parts: Parts }) {
  const { open } = useWindowActions();
  const next = nextPart(parts);
  if (!next?.work) return null;
  const work = next.work;
  return <Pager.Root className="next-part" aria-label={'Next part of ' + wholeNumber(parts.whole.id)}>
    <Pager.Next href="#" label={'Next: part ' + next.number} end={<IconArrowForward />} onClick={event => { event.preventDefault(); open(workTarget(work.id)); }}>{work.title}</Pager.Next>
  </Pager.Root>;
}
