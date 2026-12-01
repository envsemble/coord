// Coord's badges on envUI: a work item's status as an icon or a badge, and a provenance badge.
import type { SVGProps } from 'react';
import { Badge } from '@envsemble/envui';
import type { Provenance } from '@envsemble/coord/planning/provenance';
import type { StatusLook } from '../plan/status';
import { AbandonedIcon, BlockedIcon, CompleteIcon, DraftIcon, InProgressIcon, NeedsYouIcon, NoStateIcon, OpenIcon, SupersededIcon, UnknownIcon, WaitingIcon } from './icons';

export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'done';
/**
 * envUI's tones by meaning: work agents are on is success, the user's turn warning, work waiting on
 * something primary, complete work done, blocked work danger; work nobody is on stays neutral.
 */
export const statusTones: Record<StatusLook['tone'], Tone> = { open: 'success', started: 'primary', done: 'done', danger: 'danger', attention: 'warning', muted: 'neutral' };

const statusIcons = {
  your_turn: NeedsYouIcon, working: InProgressIcon, planning: DraftIcon, waiting: WaitingIcon, blocked: BlockedIcon, draft: DraftIcon, ready: OpenIcon, nostate: NoStateIcon,
  complete: CompleteIcon, partial: InProgressIcon, superseded: SupersededIcon, abandoned: AbandonedIcon, unknown: UnknownIcon,
} satisfies Record<StatusLook['key'], unknown>;

/** A work item's status as a coloured icon; named for assistive technology unless decorative. */
export function StatusIcon({ status, decorative = false, ...props }: { status: StatusLook; decorative?: boolean } & SVGProps<SVGSVGElement>) {
  const Icon = statusIcons[status.key];
  return <Icon className={'status-icon ' + (props.className ?? '')} data-tone={statusTones[status.tone]} data-status={status.key} label={decorative ? undefined : status.label} {...props} />;
}

export function StatusBadge({ status }: { status: StatusLook }) {
  return <Badge className="state-label" tone={statusTones[status.tone]} variant="soft" start={<StatusIcon status={status} decorative />}>{status.label}</Badge>;
}

export function ProvenanceBadge({ provenance, title }: { provenance: Provenance; title?: string }) {
  if (!provenance.label) return null;
  return <Badge tone={provenance.tone} title={title ?? (provenance.detail || undefined)}>{provenance.label}</Badge>;
}

/** What a mark says: new since the user last looked, or (a diagram) changed since they last opened it. */
export type SeenMarkKind = 'new' | 'updated';
/**
 * Something new to the user, or changed since they opened it: a small static tag in a neutral tone,
 * so it neither pulses (only an ask waiting on the user does) nor takes the colour of links or of Your turn.
 */
export function SeenMark({ mark, className }: { mark: SeenMarkKind; className?: string }) {
  return <Badge className={'seen-mark' + (className ? ' ' + className : '')} tone="neutral" data-mark={mark}>{mark === 'new' ? 'New' : 'Updated'}</Badge>;
}
