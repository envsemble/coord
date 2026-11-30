// Settings, a large dialog over whatever the window shows (the title bar's Settings, Ctrl+, Computer
// settings…, a setting found from the search): its pages in a side panel on a fill of its own, and the
// page shown beside it under its name with the dialog's close button. The pages: General, the app's
// theme and its version, release channel and update; Agents, the agents on this computer that Coord
// connects (Claude Code and Codex); and Computers, the devices that can reach the window's computer
// (remote access) and the other computers this one connects to. The side panel's foot gives the
// version. A search at the top of the side panel (/ takes the keyboard to it) shows the sections of
// every page that match what is typed, each under the name of its page, in place of the page.
// The side panel marks the page shown with envUI's neutral selected fill; where the dialog is narrow,
// the pages are a segmented control above the page. In a window on another computer, Agents and
// Updates are still this computer's (they say so), remote access follows the window's computer, and
// Other computers is this computer's.
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Alert, Column, Dialog, EmptyState, IconButton, Kbd, NavigationDrawer, SearchField, SegmentedControl, Text, useContainerSize, windowClassOf } from '@envsemble/envui';
import type { ComputerRef, SettingsSection } from '../types';
import { CloseIcon, ComputerIcon, SearchIcon } from '../ui/icons';
import { AgentCards, useAgents } from './AgentList';
import { OtherComputers } from '../computers/ComputerMenu';
import { RemoteAccess } from '../computers/RemoteAccess';
import { UpdatesSection, useUpdates } from './Updates';
import { ThemeChoice } from './Appearance';

/** A part of a page: its heading, what it is for, and what it holds. */
interface SectionSpec {
  id: string;
  title: string;
  description?: string;
  /** Words the search finds it by, beside its title, description and page. */
  keywords: string;
  aside?: ReactNode;
  /**
   * How the section shows: plain (the default), its heading and description over what it holds;
   * lead, its description alone over what it holds (the page's name is its heading); bare, its
   * content alone, which carries its own cards and titles.
   */
  form?: 'plain' | 'lead' | 'bare';
  content: ReactNode;
}
interface PageSpec { id: SettingsSection; label: string; sections: SectionSpec[] }

export function SettingsDialog({ section, computer, go, onClose }: { section: SettingsSection; computer: ComputerRef; go(section: SettingsSection): void; onClose(): void }) {
  const frame = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const size = useContainerSize(frame);
  // The pages keep a panel of their own once the dialog has room beside the page shown.
  const beside = size === undefined || windowClassOf(size.inlineSize) !== 'compact';
  const elsewhere = computer.hostId !== null;
  // What is this computer's, said only where the window shows another computer, where it matters.
  const scope = elsewhere ? thisComputer : undefined;
  const pages: PageSpec[] = [
    { id: 'general', label: 'General', sections: [
      { id: 'appearance', title: 'Theme', description: 'How Coord looks, in every window.', keywords: 'appearance light dark system mode colour color look', content: <ThemeChoice /> },
      { id: 'updates', title: 'Updates', description: 'The version of Coord running here, and the builds it updates to.', keywords: 'version channel stable nightly download restart release check', aside: scope, content: <UpdatesSection /> },
    ] },
    { id: 'agents', label: 'Agents', sections: [
      { id: 'agents', title: 'Agents', form: 'lead', keywords: 'claude code codex plugin connect disconnect install hooks program', description: 'Connecting an agent installs Coord’s plugin in it, so its sessions plan with Coord and report their work here.', aside: scope, content: <AgentsSection computer={computer} /> },
    ] },
    { id: 'computers', label: 'Computers', sections: [
      { id: 'remote-access', title: 'Remote access', form: 'bare', keywords: 'devices pair pairing link qr code tailscale network address port listen allow revoke laptop phone paired', content: <RemoteAccess key={computer.hostId ?? 'local'} computer={computer} /> },
      { id: 'other-computers', title: 'Other computers', form: 'bare', keywords: 'connect to another computer coord paired forget window', content: <OtherComputers current={computer} /> },
    ] },
  ];
  // Updates is a part of General.
  const shown = pages.find(page => page.id === (section === 'updates' ? 'general' : section)) ?? pages[0]!;
  // The search: while it has words, every page's sections that have them all.
  const [query, setQuery] = useState('');
  const searchField = useRef<HTMLInputElement>(null);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? pages.flatMap(page => page.sections.filter(spec => {
    const text = [page.label, spec.title, spec.description ?? '', spec.keywords].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  }).map(spec => ({ page, spec }))) : null;
  // Choosing a page ends a search: the page shows as it is.
  const open = (id: SettingsSection) => { setQuery(''); go(id); };
  // / takes the keyboard to the search, wherever it is not typed.
  const slash = (event: KeyboardEvent) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) return;
    event.preventDefault();
    searchField.current?.focus();
  };
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }} aria-label="Settings" className="settings-dialog" width="lg" closeButton={false} initialFocus={scroll} onKeyDown={slash}>
    <div ref={frame} className="settings-layout" data-beside={beside || undefined}>
      {beside && <div className="settings-side">
        <SearchField ref={searchField} className="settings-search" label="Search settings" placeholder="Search" value={query} onValueChange={setQuery}
          endAction={query ? undefined : <Kbd>/</Kbd>} />
        <NavigationDrawer aria-label="Settings" className="settings-pages"
          destinations={pages.map(page => ({ id: page.id, label: page.label, current: !found && page.id === shown.id, onClick: () => open(page.id) }))} />
        <SideFooter />
      </div>}
      <div className="settings-main">
        <div className="settings-header">
          <Text variant="headline" render={<h2 />}>{found ? 'Search' : shown.label}</Text>
          <IconButton variant="ghost" icon={<CloseIcon />} aria-label="Close settings" onClick={onClose} />
        </div>
        <div ref={scroll} className="settings-scroll" tabIndex={-1}>
          {!beside && <SegmentedControl aria-label="Settings" className="settings-pages-narrow" value={found ? '' : shown.id} onValueChange={value => open(value as SettingsSection)}
            items={pages.map(page => ({ value: page.id, label: page.label }))} />}
          {found === null ? <Column gap={shown.sections.every(spec => spec.form === 'bare') ? 4 : 8} className="settings-content">
            {shown.sections.map(spec => <SettingsGroup key={spec.id} spec={spec} />)}
          </Column>
          : found.length ? <Column gap={8} className="settings-content">
            {found.map(({ page, spec }) => <Column key={spec.id} gap={2}>
              <Text variant="caption" emphasis="muted" render={<span className="settings-found-page" />}>{page.label}</Text>
              <SettingsGroup spec={spec} />
            </Column>)}
          </Column>
          : <EmptyState icon={<SearchIcon />} title="No settings match" description={<>Nothing in Settings mentions “{query.trim()}”. Try a shorter word, such as theme, agent, pair or update.</>} />}
        </div>
      </div>
    </div>
  </Dialog>;
}

const thisComputer = <span className="settings-scope"><ComputerIcon /> This computer</span>;

/** The side panel's foot: the version running and where its update stands. */
function SideFooter() {
  const updates = useUpdates();
  const status = updates?.status;
  const state = !status ? '' : status.kind === 'available' ? ' · update available' : status.kind === 'ready' ? ' · restart to update'
    : status.kind === 'downloading' ? ' · downloading' : status.kind === 'idle' && status.checkedAt ? ' · up to date' : '';
  return <Column gap={2} className="settings-side-footer">
    {updates && <Text variant="caption" emphasis="muted" tabularNumbers render={<span />}>Coord {updates.version}{state}</Text>}
  </Column>;
}

/** A section of a page: its heading and what it is for over what it holds; bare, what it holds alone. */
function SettingsGroup({ spec }: { spec: SectionSpec }) {
  if (spec.form === 'bare') return spec.content;
  if (spec.form === 'lead') return <Column gap={4} render={<section id={'settings-' + spec.id} aria-label={spec.title} />}>
    <div className="settings-group-heading">
      {spec.description && <Text variant="body-sm" emphasis="muted" className="settings-description">{spec.description}</Text>}
      {spec.aside}
    </div>
    {spec.content}
  </Column>;
  return <Column gap={4} render={<section id={'settings-' + spec.id} aria-label={spec.title} />}>
    <div className="settings-group-heading">
      <Column gap={1}>
        <Text variant="title" render={<h3 />}>{spec.title}</Text>
        {spec.description && <Text variant="body-sm" emphasis="muted" className="settings-description">{spec.description}</Text>}
      </Column>
      {spec.aside}
    </div>
    {spec.content}
  </Column>;
}

/** The agents on this computer: each one's status and plugin version, whether it runs Coord, connected or disconnected here. */
function AgentsSection({ computer }: { computer: ComputerRef }) {
  const agents = useAgents();
  return <>
    {computer.hostId !== null && <Alert tone="info">These are the agents on this computer, not on {computer.name}: connecting one installs Coord’s plugin here. Agents on {computer.name} are connected in Coord there.</Alert>}
    {agents.error && <Alert tone="warning" announce>{agents.error}</Alert>}
    <AgentCards agents={agents} />
  </>;
}
