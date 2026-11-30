// Settings (the title bar's Settings), a page of the window with four pages of its own in a side rail:
// General, the app's appearance; Agents, the agents on this computer that Coord connects (Claude Code
// and Codex); Computers, the devices that can reach the window's computer (remote access) and the
// other computers this one connects to; and Updates, this app's version, release channel and update.
// The rail is text alone, as the pages are few, and marks the page shown with envUI's neutral selected fill; where the window is narrow it is a
// segmented control above the page. The title bar's search finds each setting and opens its page.
// In a window on another computer, Agents and Updates are still this computer's (they say so), remote
// access follows the window's computer, and Other computers is this computer's.
import { useId, useRef, type ReactNode } from 'react';
import { Alert, Column, NavigationDrawer, SegmentedControl, Text, useContainerSize, windowClassOf } from '@envsemble/envui';
import type { ComputerRef, SettingsSection } from '../types';
import { ComputerIcon } from '../ui/icons';
import { Page } from '../ui/Page';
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
  content: ReactNode;
}
interface PageSpec { id: SettingsSection; label: string; sections: SectionSpec[] }

export function SettingsPage({ section, computer, go }: { section: SettingsSection; computer: ComputerRef; go(section: SettingsSection): void }) {
  const frame = useRef<HTMLDivElement>(null);
  const size = useContainerSize(frame);
  // The pages keep a column of their own once the page has room beside the one shown.
  const beside = size !== undefined && !['compact', 'medium'].includes(windowClassOf(size.inlineSize));
  const elsewhere = computer.hostId !== null;
  // What is this computer's, said only where the window shows another computer, where it matters.
  const scope = elsewhere ? thisComputer : undefined;
  const pages: PageSpec[] = [
    { id: 'general', label: 'General', sections: [
      { id: 'appearance', title: 'Appearance', description: 'How Coord looks in every window.', content: <ThemeChoice /> },
    ] },
    { id: 'agents', label: 'Agents', sections: [
      { id: 'agents', title: 'Agents', description: 'Connecting an agent installs Coord’s plugin in it, so its sessions plan with Coord and report their work here.', aside: scope, content: <AgentsSection computer={computer} /> },
    ] },
    { id: 'computers', label: 'Computers', sections: [
      { id: 'remote-access', title: elsewhere ? 'Remote access to ' + computer.name : 'Remote access',
        description: elsewhere ? `Pair your devices with ${computer.name}, and revoke the ones that should no longer reach it.` : 'Work on this computer’s projects from your other devices, such as your laptop. Pair only your own devices.', content: <RemoteAccess key={computer.hostId ?? 'local'} computer={computer} /> },
      { id: 'other-computers', title: 'Other computers', description: 'Computers this one connects to. On the other computer, create a pairing link in its Remote access; connect with it here, then choose that computer in the computer menu.', content: <OtherComputers current={computer} /> },
    ] },
    { id: 'updates', label: 'Updates', sections: [
      { id: 'updates', title: 'Updates', aside: scope, content: <UpdatesSection /> },
    ] },
  ];
  const shown = pages.find(page => page.id === section) ?? pages[0]!;
  const current = shown.id;
  return <Page className="settings-page" title="Settings" width="lg">
    <div ref={frame} className="settings-frame" data-beside={beside || undefined}>
      {beside
        ? <NavigationDrawer aria-label="Settings" className="settings-pages" background="page"
          destinations={pages.map(page => ({ id: page.id, label: page.label, current: page.id === current, onClick: () => go(page.id) }))} />
        : <SegmentedControl aria-label="Settings" className="settings-pages" value={current} onValueChange={value => go(value as SettingsSection)}
          items={pages.map(page => ({ value: page.id, label: page.label }))} />}
      <Column gap={9} className="settings-content">
        {shown.sections.map(spec => <SettingsGroup key={spec.id} spec={spec} />)}
      </Column>
    </div>
  </Page>;
}

const thisComputer = <span className="settings-scope"><ComputerIcon /> This computer</span>;

/** A section of a page: its heading, what it is for, and what it holds. */
function SettingsGroup({ spec }: { spec: SectionSpec }) {
  const heading = useId();
  return <section id={'settings-' + spec.id} className="settings-group" aria-labelledby={heading}>
    <div className="settings-group-heading">
      <Column gap={1}>
        <Text render={<h2 />} variant="headline" id={heading}>{spec.title}</Text>
        {spec.description && <Text variant="body-sm" emphasis="muted" className="settings-description">{spec.description}</Text>}
      </Column>
      {spec.aside}
    </div>
    {spec.content}
  </section>;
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
