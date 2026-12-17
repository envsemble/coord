// What a work item has for the person to open, in a column of its own beside its plan's side column:
// its slates and its diagrams, a card each with its icon, its name and what versions a diagram has, which opens
// it. A card is envUI's interactive Card, its name a link stretched over it, so it shows hover and
// press by its fill alone. The slate the work item asks the person about breathes with envUI's Halo
// while the ask stands, in the colour of Your turn; it holds still where motion is reduced. One not
// opened yet is marked New, a diagram changed since it was last opened Updated (seen/marks.ts). A
// work item of several parts has one shelf for all of them.
import { useEffect, useMemo, type MouseEvent, type ReactNode } from 'react';
import { Card, Halo, Link, Text } from '@envsemble/envui';
import type { DiagramEntry, Work } from '../types';
import { DiagramIcon, SlateIcon } from '../ui/icons';
import { diagramTarget, slateTarget } from '../navigation/targets';
import { useWindow, useWindowActions } from '../window/windowContext';
import { useDiagramLists } from '../diagrams/useDiagramList';
import { useStickyColumn } from '../ui/stickyColumn';
import { parseWorkId } from '@envsemble/coord/planning/ids';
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
 * An item, as an app launcher draws one: the icon of what it opens, large, on its kind's tint, and
 * its name centred under it (up to two lines, the rest in its hint) with a diagram's layer and a
 * New or Updated mark. No card around it: envUI's interactive Card on the page's own fill, its name a link
 * stretched over it, so pointing fills it. The slate asked about breathes around its icon. Pointed at,
 * it says what it opens (`hint`, a line each).
 */
function ShelfCard({ kind, name, layer, hint, asked, mark, onOpen }: { kind: 'slate' | 'diagram'; name: string; layer?: string | null; hint: string[]; asked?: boolean; mark?: SeenMarkKind | null; onOpen(): void }) {
  const Icon = kind === 'slate' ? SlateIcon : DiagramIcon;
  const open = (event: MouseEvent) => { event.preventDefault(); onOpen(); };
  const icon = <span className="shelf-card-icon"><Icon /></span>;
  return <li className="shelf-item">
    <Card interactive padding={0} background="page" className="shelf-card" data-kind={kind} data-asked={asked ? '' : undefined}>
      <span className="shelf-card-head">{asked ? <Halo render={<span />} className="shelf-halo">{icon}</Halo> : icon}</span>
      <Hint rest content={lines(...hint, mark && (mark === 'new' ? 'New' : 'Updated') + ': ' + markWords[mark])}>
        <Link href="#" underline={false} data-row-target draggable={false} className="shelf-card-name" onClick={open}><span className="shelf-card-name-text">{name}</span></Link>
      </Hint>
      {layer && <span className="shelf-card-layer">{layer}</span>}
      {mark && <SeenMark mark={mark} className="shelf-card-mark" />}
    </Card>
  </li>;
}

function ShelfSection({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return <section className="shelf">
    <Text render={<h2 />} variant="title" className="plan-aside-heading shelf-heading">{title} <span className="plan-aside-count">{count}</span></Text>
    <ul className="shelf-list">{children}</ul>
  </section>;
}

/**
 * What the work item has to open, in its own column beside the plan's side column (above the plan
 * where the page is narrower): its slates, then its diagrams, each marked while new to the user; for
 * a work item of several parts, every part's, each saying its part when pointed at. The first time
 * the plan shows them for work that was there when the app began remembering, they all count as seen.
 */
export function WorkShelf({ works, asks }: { works: Work[]; asks: SlateAsk[] }) {
  const { projectId, files, snapshot } = useWindow();
  const lists = useDiagramLists(projectId, works.map(work => work.id), files);
  const record = useSeenRecord(projectId);
  const shown = works.map(work => work.id + ':' + (work.slates ?? []).map(slate => slate.path).join(',')).join(' ');
  const all = useMemo(() => works.map((work, index) => lists[index] ? shelfFiles(work, lists[index]) : null), [lists, shown]);
  useEffect(() => {
    if (record === undefined) return;
    const subjects = snapshot.work.map(workSubject);
    works.forEach((work, index) => {
      const files = all[index];
      if (!files || work.location === 'archived') return;
      const patch = filesPatch(recordOrStart(record, subjects), work.id, files, null);
      if (patch) rememberWork(projectId, work.id, patch, subjects);
    });
  }, [record, all]);
  const several = works.length > 1;
  const items = works.map((work, index) => ({
    work, listed: lists[index],
    part: several ? 'Part ' + (parseWorkId(work.id)?.part ?? 1) : null,
    mark: ((path, revision) => record === undefined ? null : fileMark(record, workSubject(work), path, revision)) as MarkOf,
  }));
  const column = useStickyColumn<HTMLDivElement>();
  return <div ref={column} className="plan-shelf"><SlatesSection items={items} asks={asks} /><DiagramsSection items={items} /></div>;
}

/** A work item (or part) on the shelf: its diagrams as listed (null until read), its part's name when it is one of several, and its marks. */
interface ShelfWork { work: Work; listed: DiagramEntry[] | null; part: string | null; mark: MarkOf }

/** The slates, by name; the one the work item asks about (`asks`) breathes, and says what it asks when pointed at. */
function SlatesSection({ items, asks }: { items: ShelfWork[]; asks: SlateAsk[] }) {
  const { open } = useWindowActions();
  const slates = items.flatMap(item => (item.work.slates ?? []).map(slate => ({ ...item, slate })));
  if (!slates.length) return null;
  return <ShelfSection title="Slates" count={slates.length}>
    {slates.map(({ work, part, mark, slate }) => {
      const ask = asks.find(item => item.folder === slate.path);
      return <ShelfCard key={slate.path} kind="slate" name={slateTitle(slate)} asked={Boolean(ask)} mark={mark(slateKey(work, slate))}
        hint={[(part ? part + ' · ' : '') + 'Open the slate · ' + slateKey(work, slate), ...ask ? ['Needs you: ' + ask.text] : []]} onOpen={() => open(slateTarget(slate.path))} />;
    })}
  </ShelfSection>;
}

/** A diagram's mark, of all its versions: New while any is unopened, else Updated while any changed. */
const rowMark = (marks: (SeenMarkKind | null)[]) => marks.includes('new') ? 'new' : marks.includes('updated') ? 'updated' : null;

/**
 * The diagrams, a card per diagram, its versions on one card. Until the host lists a work item's,
 * as many empty cards as it has diagram files hold their place, unseen, each as tall as a card with
 * its layer line.
 */
function DiagramsSection({ items }: { items: ShelfWork[] }) {
  const { open } = useWindowActions();
  const count = items.reduce((total, item) => total + (item.listed ? diagramRows(item.listed).length : item.work.diagrams ?? 0), 0);
  if (!count) return null;
  return <ShelfSection title="Diagrams" count={count}>
    {items.flatMap(({ work, listed, part, mark }) => {
      if (!listed) return Array.from({ length: work.diagrams ?? 0 }, (_, index) => <li key={work.id + index} className="shelf-item" data-placeholder="" aria-hidden="true"><div className="shelf-card"><span className="shelf-card-head"><span className="shelf-card-icon"><DiagramIcon /></span></span><span className="shelf-card-name">{' '}</span><span className="shelf-card-layer">{' '}</span></div></li>);
      const revisions = new Map(listed.map(entry => [entry.path, entry.revision]));
      return diagramRows(listed).map(row => <ShelfCard key={work.id + row.path} kind="diagram" name={row.name} layer={row.layer} mark={rowMark(row.paths.map(path => mark(path, revisions.get(path))))}
        hint={[(part ? part + ' · ' : '') + 'Open the diagram ' + (row.versions.length ? row.name : row.title) + (row.layer ? ' · ' + row.layer : ''), ...row.versions.length ? [row.versions.join(' · ')] : []]}
        onOpen={() => open(diagramTarget(work.id, row.path))} />);
    })}
  </ShelfSection>;
}
