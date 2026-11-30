// Settings, a large dialog over whatever the window shows (the title bar's Settings, Ctrl+, Computer
// settings…, a setting found from the search): its pages in a side panel on a fill of its own, and the
// page shown beside it under its name with the dialog's close button. The pages: Appearance, the app's
// theme; About & updates, Coord's mark, its version, release channel and update, what it runs on and its logs; Agents, the agents on this computer that Coord
// connects (Claude Code and Codex); and Remote access, the devices that can reach the window's computer
// (remote access) and the other computers this one connects to. The side panel's foot offers an
// update on its way. A search at the top of the side panel (/ takes the keyboard to it) shows the sections of
// every page that match what is typed, each under the name of its page, in place of the page.
// The side panel marks the page shown with envUI's neutral selected fill; where the dialog is narrow,
// the pages are a segmented control above the page. In a window on another computer, Agents and
// Updates are still this computer's (they say so), remote access follows the window's computer, and
// Other computers is this computer's.
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Alert, Button, Card, Column, Dialog, EmptyState, IconButton, Kbd, NavigationDrawer, SearchField, SegmentedControl, Surface, Text, useContainerSize, windowClassOf } from '@envsemble/envui';
import type { ComputerRef, SettingsSection } from '../types';
import { CloseIcon, ComputerIcon, SearchIcon, UpdateIcon } from '../ui/icons';
import { AgentCards, useAgents } from './AgentList';
import { OtherComputers } from '../computers/ComputerMenu';
import { RemoteAccess } from '../computers/RemoteAccess';
import { UpdatesSection, useUpdates } from './Updates';
import { AboutActions, AboutFacts, useAbout } from './About';
import { ThemeChoice } from './Appearance';

/**
 * A part of a page. Only a page's name, and the sentence under it, sit on the page; every part is a
 * card: by default one with its title and description over what it holds, or (bare) what it holds,
 * which brings its own cards.
 */
interface SectionSpec {
  id: string;
  title: string;
  description?: string;
  /** Words the search finds it by, beside its title, description and page. */
  keywords: string;
  aside?: ReactNode;
  form?: 'card' | 'bare';
  content: ReactNode;
}
/** A page: its name, the sentence under it, and what is this computer's (in a window on another). */
interface PageSpec { id: SettingsSection; label: string; description?: string; aside?: ReactNode; sections: SectionSpec[] }

export function SettingsDialog({ section, computer, go, onClose, onError }: { section: SettingsSection; computer: ComputerRef; go(section: SettingsSection): void; onClose(): void; onError(message: string): void }) {
  const about = useAbout();
  const frame = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const size = useContainerSize(frame);
  // The pages keep a panel of their own once the dialog has room beside the page shown.
  const beside = size === undefined || windowClassOf(size.inlineSize) !== 'compact';
  const elsewhere = computer.hostId !== null;
  // What is this computer's, said only where the window shows another computer, where it matters.
  const scope = elsewhere ? thisComputer : undefined;
  const pages: PageSpec[] = [
    { id: 'general', label: 'Appearance', sections: [
      { id: 'appearance', title: 'Theme', keywords: 'appearance light dark system mode colour color look', content: <ThemeChoice /> },
    ] },
    { id: 'agents', label: 'Agents', description: 'Connect an agent so its sessions plan with Coord.', aside: scope, sections: [
      { id: 'agents', title: 'Agents', form: 'bare', keywords: 'claude code codex plugin connect disconnect install hooks program', description: 'Connecting an agent installs Coord’s plugin in it, so its sessions plan with Coord and report their work here.', aside: scope, content: <AgentsSection computer={computer} /> },
    ] },
    { id: 'computers', label: 'Remote access', sections: [
      { id: 'remote-access', title: 'Remote access', form: 'bare', keywords: 'allow remote network tailscale address port listen on off local', content: <RemoteAccess key={computer.hostId ?? 'local'} computer={computer} part="network" /> },
      { id: 'paired-devices', title: 'Paired devices', form: 'bare', keywords: 'pair pairing link qr code laptop phone revoke paired devices manage access', content: <RemoteAccess key={(computer.hostId ?? 'local') + ':devices'} computer={computer} part="devices" /> },
      { id: 'other-computers', title: 'Other computers', form: 'bare', keywords: 'connect to another computer coord paired forget window', content: <OtherComputers current={computer} /> },
    ] },
    { id: 'updates', label: 'About & updates', aside: scope, sections: [
      { id: 'updates', title: 'About Coord', form: 'bare', keywords: 'about coord version updates channel stable nightly download restart release check logs log electron chromium node system home folder details bug report help',
        content: <Card background="default" actions={<AboutActions about={about} onError={onError} />} render={<section id="settings-updates" aria-label="About Coord" />}>
          <Column gap={6}><UpdatesSection mark /><AboutFacts about={about} /></Column>
        </Card> },
    ] },
  ];
  const shown = pages.find(page => page.id === section) ?? pages[0]!;
  // The search: while it has words, every page's sections that have them all.
  const [query, setQuery] = useState('');
  const searchField = useRef<HTMLInputElement>(null);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? pages.map(page => ({ page, sections: page.sections.filter(spec => {
    const text = [page.label, spec.title, spec.description ?? '', spec.keywords].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  }) })).filter(group => group.sections.length) : null;
  const matches = (id: SettingsSection) => found?.find(group => group.page.id === id)?.sections.length ?? 0;
  // Choosing a page ends a search: the page shows as it is.
  const open = (id: SettingsSection) => { setQuery(''); go(id); };
  // / takes the keyboard to the search, wherever it is not typed.
  const slash = (event: KeyboardEvent) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) return;
    event.preventDefault();
    searchField.current?.focus();
  };
  const search = <SearchField ref={searchField} variant="ghost" className="settings-search" label="Search settings" placeholder="Search" value={query} onValueChange={setQuery}
    endAction={query ? undefined : <Kbd>/</Kbd>} />;
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }} aria-label="Settings" className="settings-dialog" width="lg" closeButton={false} initialFocus={scroll} onKeyDown={slash}>
    <div ref={frame} className="settings-layout" data-beside={beside || undefined}>
      {beside && <Surface background="default" padding={0} radius="none" className="settings-side"><NavigationDrawer aria-label="Settings"
        header={search} footer={<SideFooter onUpdates={() => open('updates')} />}
        destinations={pages.map(page => ({ id: page.id, label: page.label, current: !found && page.id === shown.id, onClick: () => open(page.id), ...found && { count: matches(page.id) } }))} /></Surface>}
      <div className="settings-main">
        <div className="settings-header">
          <Column gap={1}>
            <Text variant="headline" render={<h2 />}>{found ? 'Search' : shown.label}</Text>
            {!found && shown.description && <Text variant="body-sm" emphasis="muted" className="settings-description">{shown.description}</Text>}
          </Column>
          {!found && shown.aside}
          <IconButton variant="ghost" icon={<CloseIcon />} aria-label="Close settings" onClick={onClose} />
        </div>
        <div ref={scroll} className="settings-scroll" tabIndex={-1} onScroll={event => { event.currentTarget.dataset.scrolled = event.currentTarget.scrollTop > 0 ? 'true' : ''; }}>
          {!beside && search}
          {!beside && <SegmentedControl aria-label="Settings" className="settings-pages-narrow" value={found ? '' : shown.id} onValueChange={value => open(value as SettingsSection)}
            items={pages.map(page => ({ value: page.id, label: page.label }))} />}
          {found === null ? <Column gap={4} className="settings-content">
            {shown.sections.map(spec => <SettingsGroup key={spec.id} spec={spec} />)}
          </Column>
          : found.length ? <Column gap={7} className="settings-content">
            {found.map(({ page, sections }) => <Column key={page.id} gap={3}>
              <Text variant="body-sm" emphasis="default" render={<h3 className="settings-found-page" />}>{page.label}</Text>
              <Column gap={4}>{sections.map(spec => <SettingsGroup key={spec.id} spec={spec} />)}</Column>
            </Column>)}
          </Column>
          : <EmptyState icon={<SearchIcon />} title={<>No settings match “{query.trim()}”</>}
            actions={<Button variant="secondary" onClick={() => { setQuery(''); searchField.current?.focus(); }}>Clear search</Button>} />}
        </div>
      </div>
    </div>
  </Dialog>;
}

const thisComputer = <span className="settings-scope"><ComputerIcon /> This computer</span>;

/** The side panel's foot: an update on its way, which opens About; nothing otherwise. */
function SideFooter({ onUpdates }: { onUpdates(): void }) {
  const status = useUpdates()?.status;
  const label = status?.kind === 'available' ? `Coord ${status.version} is out` : status?.kind === 'downloading' ? `Downloading Coord ${status.version}`
    : status?.kind === 'ready' ? 'Restart to update' : null;
  return label ? <Button variant="ghost" size="sm" start={<UpdateIcon />} className="settings-side-update" onClick={onUpdates}>{label}</Button> : null;
}

/** A section of a page: a card with its title and description over what it holds; bare, what it holds alone. */
function SettingsGroup({ spec }: { spec: SectionSpec }) {
  if (spec.form === 'bare') return spec.content;
  return <Card background="default" headingLevel={3} title={spec.title} headerEnd={spec.aside}
    description={spec.description && <Text variant="body-sm" emphasis="muted" render={<span />}>{spec.description}</Text>}
    render={<section id={'settings-' + spec.id} aria-label={spec.title} />}>{spec.content}</Card>;
}

/** The agents on this computer: each one's status and plugin version, whether it runs Coord, connected or disconnected here. */
function AgentsSection({ computer }: { computer: ComputerRef }) {
  const agents = useAgents();
  return <Column gap={4} render={<section id="settings-agents" aria-label="Agents" />}>
    {computer.hostId !== null && <Alert tone="info">These are this computer’s agents, not {computer.name}’s.</Alert>}
    {agents.error && <Alert tone="warning" announce>{agents.error}</Alert>}
    <AgentCards agents={agents} />
  </Column>;
}
