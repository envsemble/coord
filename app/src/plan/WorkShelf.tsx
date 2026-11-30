// What a work item has for the person to open, at the top of its plan's side column: its slates and
// its diagrams, a row each with its icon and name, which opens it. A row shows hover and press by its
// fill alone. The slate the work item asks the person about breathes with envUI's Halo while the ask
// stands, in the colour of Your turn; it holds still where motion is reduced.
import type { MouseEvent, ReactNode } from 'react';
import { Halo, Link, Text } from '@envsemble/envui';
import type { Work } from '../types';
import { DiagramIcon, SlateIcon } from '../ui/icons';
import { diagramTarget, slateTarget } from '../navigation/targets';
import { useWindow, useWindowActions } from '../window/windowContext';
import { useDiagramList } from '../diagrams/useDiagramList';
import { diagramRows, type SlateAsk } from './shelf';

/** A row: the icon of what it opens, its name and a word after it (a diagram's layer). */
function ShelfRow({ kind, name, after, hint, asked, onOpen }: { kind: 'slate' | 'diagram'; name: string; after?: string | null; hint: string; asked?: boolean; onOpen(): void }) {
  const Icon = kind === 'slate' ? SlateIcon : DiagramIcon;
  const open = (event: MouseEvent) => { event.preventDefault(); onOpen(); };
  const row = <div className="shelf-row" data-kind={kind} data-asked={asked ? '' : undefined}>
    <Icon className="shelf-row-icon" />
    <Link href="#" underline={false} data-row-target draggable={false} className="shelf-row-name" title={hint} onClick={open}>{name}</Link>
    {after && <span className="shelf-row-after">{after}</span>}
  </div>;
  return <li className="shelf-item">{asked ? <Halo render={<div />} className="shelf-halo">{row}</Halo> : row}</li>;
}

function ShelfSection({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return <section className="plan-aside-section shelf">
    <Text render={<h2 />} variant="title" className="plan-aside-heading">{title} <span className="plan-aside-count">{count}</span></Text>
    <ul className="shelf-list">{children}</ul>
  </section>;
}

/** The work item's slates, by name; the one it asks about (`asks`) breathes, and says what it asks when pointed at. */
export function SlatesSection({ work, asks }: { work: Work; asks: SlateAsk[] }) {
  const { open } = useWindowActions();
  const slates = work.slates ?? [];
  if (!slates.length) return null;
  return <ShelfSection title="Slates" count={slates.length}>
    {slates.map(slate => {
      const ask = asks.find(item => item.folder === slate.path);
      return <ShelfRow key={slate.path} kind="slate" name={slate.name} asked={Boolean(ask)} hint={'Open the slate ' + slate.name + (ask ? '\nNeeds you: ' + ask.text : '')} onOpen={() => open(slateTarget(slate.path))} />;
    })}
  </ShelfSection>;
}

/**
 * The work item's diagrams, a row per file, the layers of one diagram after its first file, named.
 * Until the host lists them, as many empty rows as the work item has diagram files hold their
 * place, unseen, so nothing below moves when they come.
 */
export function DiagramsSection({ work }: { work: Work }) {
  const { projectId, files } = useWindow();
  const { open } = useWindowActions();
  const listed = useDiagramList(projectId, work.id, files);
  const count = listed ? listed.length : work.diagrams ?? 0;
  if (!count) return null;
  const rows = listed ? diagramRows(listed) : null;
  return <ShelfSection title="Diagrams" count={count}>
    {rows ? rows.map(row => <ShelfRow key={row.path} kind="diagram" name={row.title} after={row.layer} hint={'Open the diagram ' + row.title + (row.layer ? ' · ' + row.layer : '')} onOpen={() => open(diagramTarget(work.id, row.path))} />)
      : Array.from({ length: count }, (_, index) => <li key={index} className="shelf-item" data-placeholder="" aria-hidden="true"><div className="shelf-row"><DiagramIcon className="shelf-row-icon" /><span className="shelf-row-name">{' '}</span></div></li>)}
  </ShelfSection>;
}
