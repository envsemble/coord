// A work item's parts under its title: a strip of nodes in their numbers' order, joined by edges,
// the open part selected; and at the end of a part's plan, the part after it.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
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
  // The open part in view: the strip scrolls itself sideways, never the page.
  useLayoutEffect(() => {
    const list = strip.current, item = list?.children[parts.open] as HTMLElement | undefined;
    if (!list || !item || list.scrollWidth <= list.clientWidth) return;
    const start = item.offsetLeft - list.offsetLeft, end = start + item.offsetWidth;
    if (start < list.scrollLeft || end > list.scrollLeft + list.clientWidth) list.scrollLeft = Math.max(0, start - (list.clientWidth - item.offsetWidth) / 2);
  }, [parts.open, count]);
  // While its parts are more than fit, a ghost button at each end scrolls on, unavailable at the end
  // reached, and the strip fades where parts are out of sight. A wheel turned over the strip moves it
  // sideways while it has parts that way, then the page.
  const [more, setMore] = useState({ overflows: false, start: false, end: false });
  useEffect(() => {
    const list = strip.current;
    if (!list) return;
    const mark = () => {
      const overflows = list.scrollWidth > list.clientWidth + 1, start = list.scrollLeft > 1, end = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
      setMore(was => was.overflows === overflows && was.start === start && was.end === end ? was : { overflows, start, end });
    };
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const room = event.deltaY < 0 ? list.scrollLeft : list.scrollWidth - list.clientWidth - list.scrollLeft;
      if (room <= 1) return;
      event.preventDefault();
      list.scrollLeft += event.deltaY;
    };
    const observer = new ResizeObserver(mark);
    observer.observe(list);
    list.addEventListener('scroll', mark, { passive: true });
    list.addEventListener('wheel', wheel, { passive: false });
    mark();
    return () => { observer.disconnect(); list.removeEventListener('scroll', mark); list.removeEventListener('wheel', wheel); };
  }, [count]);
  const scroll = (way: -1 | 1) => { const list = strip.current; list?.scrollBy({ left: way * list.clientWidth * 0.75, behavior: 'smooth' }); };
  const moreAt = [more.start && 'start', more.end && 'end'].filter(Boolean).join(' ') || undefined;
  return <nav className="parts-strip" aria-label={'Parts of ' + wholeNumber(parts.whole.id)} data-more={moreAt}>
    {more.overflows && <IconButton variant="ghost" size="sm" className="parts-strip-scroll" icon={<IconChevronBackward />} aria-label="Earlier parts" disabled={!more.start} onClick={() => scroll(-1)} />}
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
    {more.overflows && <IconButton variant="ghost" size="sm" className="parts-strip-scroll" icon={<IconChevronForward />} aria-label="Later parts" disabled={!more.end} onClick={() => scroll(1)} />}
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
