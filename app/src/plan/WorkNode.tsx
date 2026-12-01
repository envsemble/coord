// A work item drawn as a node, and the edge from one node to the next: the parts strip under a plan's
// title joins its parts with them, and a roadmap of a project's work is drawn from the same pieces.
// A node is envUI's interactive Card on its muted fill, with no outline: its title a link stretched over it, so it shows hover and
// press by its fill alone, and the open one takes the selected fill. One that waits on the person
// breathes with envUI's Halo, in the colour of Your turn; it holds still where motion is reduced.
// Closed work on the roadmap is quiet: its title and edge muted. A title takes up to two lines, the
// rest in its hint; a mark (New) stands at the end of its first line.
import type { MouseEvent, ReactNode } from 'react';
import { Card, Halo, Link } from '@envsemble/envui';
import type { StepCounts } from '@envsemble/coord/planning/types';
import { statuses, type StatusLook } from './status';
import { StatusIcon } from '../ui/badges';
import { Hint } from '../ui/Hint';
import { workNumber } from '../ui/format';
import { StepBar } from './LedgerProgress';

export interface WorkNodeProps {
  /** Its place among the nodes it is drawn with, such as a part's number, before its title; none where it has none. */
  number?: number | string | null;
  /** What names it at the start of its facts' line, such as its work's number (#0015-1) on the roadmap. */
  reference?: string | null;
  title: string;
  status: StatusLook;
  /** Its steps, when it has any: done, in progress and in all, the planning steps among them in their own colour. */
  counts?: StepCounts | null;
  planning?: { done: number; doing: number };
  /** The node of the page shown: the selected fill, and `aria-current` on its link. */
  current?: boolean;
  /** It waits on the person: the Halo breathes around it. */
  asked?: boolean;
  /** Closed work, drawn quieter than open work. */
  quiet?: boolean;
  /** A mark at the end of its title's line, such as "New". */
  mark?: ReactNode;
  /** What its link says to assistive technology, where the title alone would say too little (a part's place). */
  label?: string;
  /** What pointing at it says, always, in place of the title where the title is cut short: on a roadmap zoomed out past reading, its number, title and state. */
  hint?: string;
  /** Its link's place in the tab order: -1 where the nodes it is drawn with are one stop, moved through by the arrow keys. */
  tabIndex?: number;
  /** Opens what it stands for. */
  onOpen(): void;
}

/** A work item as a node: its number, status icon and title, then its status and its steps. */
export function WorkNode({ number = null, reference = null, title, status, counts = null, planning, current = false, asked = false, quiet = false, mark, label, hint, tabIndex, onOpen }: WorkNodeProps) {
  const open = (event: MouseEvent) => { event.preventDefault(); onOpen(); };
  const steps = counts && counts.total > 0 ? counts : null;
  const node = <Card interactive padding={0} className="work-node" data-current={current ? '' : undefined} data-asked={asked ? '' : undefined} data-quiet={quiet ? '' : undefined}>
    <span className="work-node-head">
      {number !== null && <span className="work-node-number" aria-hidden="true">{number}</span>}
      <StatusIcon status={status} decorative />
      <Link href="#" underline={false} data-row-target draggable={false} className="work-node-title" aria-current={current ? 'page' : undefined} aria-label={label} tabIndex={tabIndex} onClick={open}>
        <Hint content={hint ?? title} rest cut={!hint}><span className="work-node-title-text">{title}</span></Hint>
      </Link>
      {mark}
    </span>
    <span className="work-node-facts" aria-hidden={label ? true : undefined}>
      {reference && <span className="work-node-reference">{reference}</span>}
      <span className="work-node-status" data-tone={status.tone}>{status.label}</span>
      {steps && <><StepBar counts={steps} planning={planning} compact /><span className="work-node-steps">{steps.done} of {steps.total}</span></>}
    </span>
  </Card>;
  return asked ? <Halo render={<div />} className="work-node-halo">{node}</Halo> : node;
}

/**
 * A part the project does not have, where its node would be: its number, dashed, and why it does not
 * open. `label` makes it a stop for the arrow keys among nodes that are (the roadmap's).
 */
export function MissingNode({ number = null, workId, label, tabIndex }: { number?: number | string | null; workId: string; label?: string; tabIndex?: number }) {
  return <div className="work-node work-node-missing" tabIndex={label ? tabIndex ?? -1 : undefined} aria-label={label}>
    <span className="work-node-head">
      {number !== null && <span className="work-node-number" aria-hidden="true">{number}</span>}
      <StatusIcon status={statuses.unknown} decorative />
      <span className="work-node-title" aria-hidden={label ? true : undefined}>{workNumber(workId)}</span>
    </span>
    <span className="work-node-facts" aria-hidden={label ? true : undefined}>Not in this project</span>
  </div>;
}

/** The edge from one node to the next: a line with an arrowhead, drawn for the eye alone. */
export function WorkEdge() {
  return <span className="work-edge" aria-hidden="true" />;
}
