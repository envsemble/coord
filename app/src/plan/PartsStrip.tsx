// A work item's parts under its title: a strip of nodes in their numbers' order, joined by edges,
// the open part selected; and at the end of a part's plan, the part after it.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Pager } from '@envsemble/envui';
import { IconArrowForward } from '@envsemble/envui/icons/ArrowForward';
import { nextPart, nodeFacts, type Part, type Parts } from './parts';
import { workTarget } from '../navigation/targets';
import { wholeNumber, workNumber } from '../ui/format';
import { useWindowActions } from '../window/windowContext';
import { WorkEdge, WorkNode } from './WorkNode';
import { SeenMark, StatusIcon } from '../ui/badges';
import { workMark, workSubject } from '../seen/marks';
import { useSeenRecord } from '../seen/seenStore';
import { statuses } from './status';

/** A part as its node's link says it: its place, title, status and steps, and whether it is new to the user. */
function partLabel(part: Part, count: number, title: string, facts: ReturnType<typeof nodeFacts>, fresh: boolean) {
  const steps = facts.counts ? ', ' + facts.counts.done + ' of ' + facts.counts.total + ' steps done' : '';
  return 'Part ' + part.number + ' of ' + count + ': ' + title + ', ' + facts.status.label + steps + (fresh ? ', new' : '');
}

/**
 * The strip: every part of the work item as a node, joined by edges, the open one selected and one
 * other waiting on the person breathing; a part the user has not opened yet is marked New. It scrolls sideways when the
 * parts are more than fit, starting with the open part in view; their order stays one line.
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
  // Which of its edges have parts out of sight beyond them, for the strip to fade there.
  useEffect(() => {
    const list = strip.current, nav = list?.parentElement;
    if (!list || !nav) return;
    const mark = () => {
      const more = [list.scrollLeft > 1 && 'start', list.scrollLeft + list.clientWidth < list.scrollWidth - 1 && 'end'].filter(Boolean).join(' ');
      if (more) nav.dataset.more = more; else delete nav.dataset.more;
    };
    const observer = new ResizeObserver(mark);
    observer.observe(list);
    list.addEventListener('scroll', mark, { passive: true });
    mark();
    return () => { observer.disconnect(); list.removeEventListener('scroll', mark); };
  }, [count]);
  return <nav className="parts-strip" aria-label={'Parts of ' + wholeNumber(parts.whole.id)}>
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
          node = <div className="work-node work-node-missing">
            <span className="work-node-head"><span className="work-node-number" aria-hidden="true">{part.number}</span><StatusIcon status={statuses.unknown} decorative /><span className="work-node-title">{workNumber(part.id)}</span></span>
            <span className="work-node-facts">Not in this project</span>
          </div>;
        }
        return <li key={part.id} className="parts-strip-item">{index > 0 && <WorkEdge />}{node}</li>;
      })}
    </ol>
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
