// What a work item has for the person to open, at the top of its plan's side column: its slates and
// its diagrams, a row each with its icon and name, which opens it. A row shows hover and press by its
// fill alone. The slate the work item asks the person about breathes with envUI's Halo while the ask
// stands, in the colour of Your turn; it holds still where motion is reduced. One not opened yet is
// marked New, a diagram changed since it was last opened Updated (seen/marks.ts).
import { useEffect, useMemo, type MouseEvent, type ReactNode } from 'react';
import { Halo, Link, Text } from '@envsemble/envui';
import type { DiagramEntry, Work } from '../types';
import { DiagramIcon, SlateIcon } from '../ui/icons';
import { diagramTarget, slateTarget } from '../navigation/targets';
import { useWindow, useWindowActions } from '../window/windowContext';
import { useDiagramList } from '../diagrams/useDiagramList';
import { diagramRows, shelfFiles, slateKey, type SlateAsk } from './shelf';
import { SeenMark, type SeenMarkKind } from '../ui/badges';
import { Hint, lines } from '../ui/Hint';
import { slateTitle } from '../ui/format';
import { fileMark, filesPatch, workSubject } from '../seen/marks';
import { recordOrStart, rememberWork, useSeenRecord } from '../seen/seenStore';

/** A row's mark, by its path in the work folder and its revision. */
type MarkOf = (path: string, revision?: string) => SeenMarkKind | null;
const markWords = { new: 'not opened yet', updated: 'changed since you last opened it' } as const;

/**
 * A row: the icon of what it opens, its name on one line and, under it, a diagram's layer; a later
 * layer of a diagram is nested under its first. Pointed at, it says what it opens (`hint`, a line each).
 */
function ShelfRow({ kind, name, layer, hint, asked, mark, nested, onOpen }: { kind: 'slate' | 'diagram'; name: string; layer?: string | null; hint: string[]; asked?: boolean; mark?: SeenMarkKind | null; nested?: boolean; onOpen(): void }) {
  const Icon = kind === 'slate' ? SlateIcon : DiagramIcon;
  const open = (event: MouseEvent) => { event.preventDefault(); onOpen(); };
  const row = <div className="shelf-row" data-kind={kind} data-asked={asked ? '' : undefined} data-nested={nested ? '' : undefined}>
    <Icon className="shelf-row-icon" />
    <span className="shelf-row-text">
      <Hint rest content={lines(...hint, mark && (mark === 'new' ? 'New' : 'Updated') + ': ' + markWords[mark])}>
        <Link href="#" underline={false} data-row-target draggable={false} className="shelf-row-name" onClick={open}>{name}</Link>
      </Hint>
      {layer && <span className="shelf-row-layer">{layer}</span>}
    </span>
    {mark && <SeenMark mark={mark} className="shelf-row-mark" />}
  </div>;
  return <li className="shelf-item">{asked ? <Halo render={<div />} className="shelf-halo">{row}</Halo> : row}</li>;
}

function ShelfSection({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return <section className="plan-aside-section shelf">
    <Text render={<h2 />} variant="title" className="plan-aside-heading">{title} <span className="plan-aside-count">{count}</span></Text>
    <ul className="shelf-list">{children}</ul>
  </section>;
}

/**
 * What the work item has to open, at the top of its plan's side column: its slates, then its
 * diagrams, each marked while new to the user. The first time the plan shows them for work that was
 * there when the app began remembering, they all count as seen.
 */
export function WorkShelf({ work, asks }: { work: Work; asks: SlateAsk[] }) {
  const { projectId, files, snapshot } = useWindow();
  const listed = useDiagramList(projectId, work.id, files);
  const record = useSeenRecord(projectId);
  const all = useMemo(() => listed && shelfFiles(work, listed), [listed, work.path, work.slates]);
  useEffect(() => {
    if (record === undefined || !all || work.location === 'archived') return;
    const subjects = snapshot.work.map(workSubject);
    const patch = filesPatch(recordOrStart(record, subjects), work.id, all, null);
    if (patch) rememberWork(projectId, work.id, patch, subjects);
  }, [record, all]);
  const subject = workSubject(work);
  const mark: MarkOf = (path, revision) => record === undefined ? null : fileMark(record, subject, path, revision);
  return <div className="plan-shelf"><SlatesSection work={work} asks={asks} mark={mark} /><DiagramsSection work={work} listed={listed} mark={mark} /></div>;
}

/** The work item's slates, by name; the one it asks about (`asks`) breathes, and says what it asks when pointed at. */
function SlatesSection({ work, asks, mark }: { work: Work; asks: SlateAsk[]; mark: MarkOf }) {
  const { open } = useWindowActions();
  const slates = work.slates ?? [];
  if (!slates.length) return null;
  return <ShelfSection title="Slates" count={slates.length}>
    {slates.map(slate => {
      const ask = asks.find(item => item.folder === slate.path);
      return <ShelfRow key={slate.path} kind="slate" name={slateTitle(slate)} asked={Boolean(ask)} mark={mark(slateKey(work, slate))} hint={['Open the slate · ' + slateKey(work, slate), ...ask ? ['Needs you: ' + ask.text] : []]} onOpen={() => open(slateTarget(slate.path))} />;
    })}
  </ShelfSection>;
}

/**
 * The work item's diagrams, a row per file, the layers of one diagram after its first file, named.
 * Until the host lists them, as many empty rows as the work item has diagram files hold their
 * place, unseen, each as tall as a row with its layer (most diagrams are a capture or a proposal),
 * so nothing below moves when they come.
 */
function DiagramsSection({ work, listed, mark }: { work: Work; listed: DiagramEntry[] | null; mark: MarkOf }) {
  const { open } = useWindowActions();
  const count = listed ? listed.length : work.diagrams ?? 0;
  if (!count) return null;
  const rows = listed ? diagramRows(listed) : null;
  const revisions = new Map(listed?.map(entry => [entry.path, entry.revision]));
  return <ShelfSection title="Diagrams" count={count}>
    {rows ? rows.map(row => <ShelfRow key={row.path} kind="diagram" name={row.name} layer={row.layer} nested={row.nested} mark={mark(row.path, revisions.get(row.path))} hint={['Open the diagram ' + row.title + (row.layer ? ' · ' + row.layer : '')]} onOpen={() => open(diagramTarget(work.id, row.path))} />)
      : Array.from({ length: count }, (_, index) => <li key={index} className="shelf-item" data-placeholder="" aria-hidden="true"><div className="shelf-row"><DiagramIcon className="shelf-row-icon" /><span className="shelf-row-text"><span className="shelf-row-name">{' '}</span><span className="shelf-row-layer">{' '}</span></span></div></li>)}
  </ShelfSection>;
}
