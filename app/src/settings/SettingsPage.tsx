// Settings, a large dialog over whatever the window shows (the title bar's Settings, Ctrl+, Computer
// settings…, a setting found from the search): its pages in a side panel on a fill of its own, and the
// page shown beside it under a trail (Settings › Appearance) with the dialog's close button. The pages:
// Appearance, the app's theme; Agents, the agents on this computer that Coord connects (Claude Code
// and Codex); Computers, the devices that can reach the window's computer (remote access) and the
// other computers this one connects to; and Updates, this app's version, release channel and update.
// The side panel marks the page shown with envUI's neutral selected fill; where the dialog is narrow,
// the pages are a segmented control above the page. In a window on another computer, Agents and
// Updates are still this computer's (they say so), remote access follows the window's computer, and
// Other computers is this computer's.
import { useRef, type ReactNode } from 'react';
import { Alert, Breadcrumbs, Column, Dialog, IconButton, NavigationDrawer, SegmentedControl, Text, useContainerSize, windowClassOf } from '@envsemble/envui';
import type { ComputerRef, SettingsSection } from '../types';
import { CloseIcon, ComputerIcon } from '../ui/icons';
import { AgentCards, useAgents } from './AgentList';
import { OtherComputers } from '../computers/ComputerMenu';
import { RemoteAccess } from '../computers/RemoteAccess';
import { UpdatesSection } from './Updates';
import { ThemeChoice } from './Appearance';

/** A part of a page: its heading, what it is for, and what it holds. */
interface SectionSpec {
  id: string;
  title: string;
  description?: string;
  aside?: ReactNode;
  /**
   * How the section shows: plain (the default), its heading and description over what it holds;
   * bare, its content alone, which carries its own cards and titles.
   */
  form?: 'plain' | 'bare';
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
    { id: 'general', label: 'Appearance', sections: [
      { id: 'appearance', title: 'Theme', description: 'How Coord looks, in every window.', content: <ThemeChoice /> },
    ] },
    { id: 'agents', label: 'Agents', sections: [
      { id: 'agents', title: 'Agents', description: 'Connecting an agent installs Coord’s plugin in it, so its sessions plan with Coord and report their work here.', aside: scope, content: <AgentsSection computer={computer} /> },
    ] },
    { id: 'computers', label: 'Computers', sections: [
      { id: 'remote-access', title: 'Remote access', form: 'bare', content: <RemoteAccess key={computer.hostId ?? 'local'} computer={computer} /> },
      { id: 'other-computers', title: 'Other computers', form: 'bare', content: <OtherComputers current={computer} /> },
    ] },
    { id: 'updates', label: 'Updates', sections: [
      { id: 'updates', title: 'Updates', description: 'The version of Coord running here, and the builds it updates to.', aside: scope, content: <UpdatesSection /> },
    ] },
  ];
  const shown = pages.find(page => page.id === section) ?? pages[0]!;
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }} aria-label="Settings" className="settings-dialog" width="lg" closeButton={false} initialFocus={scroll}>
    <div ref={frame} className="settings-layout" data-beside={beside || undefined}>
      {beside && <div className="settings-side">
        <Text variant="title" render={<h2 />} className="settings-side-title">Settings</Text>
        <NavigationDrawer aria-label="Settings" className="settings-pages"
          destinations={pages.map(page => ({ id: page.id, label: page.label, current: page.id === shown.id, onClick: () => go(page.id) }))} />
      </div>}
      <div className="settings-main">
        <div className="settings-header">
          <Breadcrumbs wrap={false} items={[{ label: 'Settings' }, { label: shown.label }]} />
          <IconButton variant="ghost" icon={<CloseIcon />} aria-label="Close settings" onClick={onClose} />
        </div>
        <div ref={scroll} className="settings-scroll" tabIndex={-1}>
          {!beside && <SegmentedControl aria-label="Settings" className="settings-pages-narrow" value={shown.id} onValueChange={value => go(value as SettingsSection)}
            items={pages.map(page => ({ value: page.id, label: page.label }))} />}
          <Column gap={7} className="settings-content">
            {shown.sections.map(spec => <SettingsGroup key={spec.id} spec={spec} />)}
          </Column>
        </div>
      </div>
    </div>
  </Dialog>;
}

const thisComputer = <span className="settings-scope"><ComputerIcon /> This computer</span>;

/** A section of a page: its heading and what it is for over what it holds; bare, what it holds alone. */
function SettingsGroup({ spec }: { spec: SectionSpec }) {
  if (spec.form === 'bare') return spec.content;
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
