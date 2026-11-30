// Coord's website, built with envUI in the theme the visitor's system uses (or the one they pick), with
// its privacy and terms pages (legal.tsx). The hero: what Coord is, a download button for Windows and
// one for Linux (the newest build of the chosen channel, read from GitHub Releases in the visitor's
// browser by releases.ts), and a showcase of the app, a feature at a time, under the sky of the chosen
// channel: the glow the app's title bar shows for its edition, gold for Stable and green into indigo
// for Nightly.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Badge, Button, Graphic, Icon, Link, SegmentedControl, Text, ThemeToggle, useTheme } from '@envsemble/envui';
import { IconAccountTree } from '@envsemble/envui/icons/AccountTree';
import { IconBarChart } from '@envsemble/envui/icons/BarChart';
import { IconBedtime } from '@envsemble/envui/icons/Bedtime';
import { IconChecklist } from '@envsemble/envui/icons/Checklist';
import { IconEditNote } from '@envsemble/envui/icons/EditNote';
import { IconPersonAlert } from '@envsemble/envui/icons/PersonAlert';
import { IconTaskAlt } from '@envsemble/envui/icons/TaskAlt';
import logoOnDark from '../../assets/coord-horizontal-on-dark.svg';
import logoOnLight from '../../assets/coord-horizontal-on-light.svg';
import envsembleOnDark from '../../assets/envsemble-horizontal-on-dark.svg';
import envsembleOnLight from '../../assets/envsemble-horizontal-on-light.svg';
import diagramDark from './screenshots/diagram-dark.webp';
import diagramLight from './screenshots/diagram-light.webp';
import hubDark from './screenshots/hub-dark.webp';
import hubLight from './screenshots/hub-light.webp';
import planDark from './screenshots/plan-dark.webp';
import planLight from './screenshots/plan-light.webp';
import statisticsDark from './screenshots/statistics-dark.webp';
import statisticsLight from './screenshots/statistics-light.webp';
import { Privacy, Terms } from './legal.tsx';
import { linuxPath } from './linuxPath.ts';
import { claudePath, codexPath } from './marks.ts';
import { fetchBuilds, releasesPage, sourcePage, visitorPlatform, type Build, type Channel, type Platform } from './releases.ts';
// The rules of a link to work are the app's own (packages/coord), read from the repository beside this folder.
import { linkOfFragment } from '../../packages/coord/src/planning/work/links.ts';
import { shownName } from './shown.ts';

type Builds = Record<Channel, Build | null> | 'loading' | 'failed';

/** The site: the home page, or the privacy or terms page by its path, under one header and footer. */
export function App() {
  const path = location.pathname.replace(/\/+$/, '');
  const linked = useLinkedWork(path === '/open');
  const dark = useTheme().theme === 'dark';
  return <div className="site">
    <header className="site-header">
      <a href="/" className="brand"><Graphic src={dark ? logoOnDark : logoOnLight} alt="Coord" size="md" aspect={711 / 208} /></a>
      <nav className="site-nav" aria-label="Coord">
        <Button variant="ghost" size="sm" href={releasesPage}>Releases</Button>
        <Button variant="ghost" size="sm" href={sourcePage}>GitHub</Button>
        <ThemeToggle size="sm" />
      </nav>
    </header>
    {path === '/privacy' ? <Privacy /> : path === '/terms' ? <Terms /> : <Home linked={linked} />}
    <footer className="site-footer">
      {/* Coord is made by envsemble: the copyright, with the company's lockup as its name, linking to its site. */}
      <div className="maker">
        <Text variant="caption" render={<span />}>© 2026</Text>
        <a href="https://envsemble.com" className="maker-logo"><Graphic src={dark ? envsembleOnDark : envsembleOnLight} alt="envsemble" size="text" aspect={303 / 63} /></a>
      </div>
      <nav aria-label="Site" className="footer-nav">
        <Link href={releasesPage} underline={false}>Releases</Link>
        <Link href={sourcePage + '/blob/main/LICENSE'} underline={false}>MIT license</Link>
        <Link href="/privacy" underline={false}>Privacy</Link>
        <Link href="/terms" underline={false}>Terms</Link>
      </nav>
    </footer>
  </div>;
}

/** What a link to work adds to the page: the work's name as the page shows it, the app link, and whether this computer can have the app. */
type Linked = { name: string; link: string; here: boolean } | 'none' | null;
/** The app link this visit has already asked the app for, so that it is asked once. */
let asked = '';
const siteTitle = document.title;

/** A link to work is this site's home page at /open with the work after the `#` (`/open#coord/0032-2`),
 *  which never reaches a server. The page writes Coord's own link afresh from it
 *  (`coord://open/coord/0032-2`, which the installed app is registered for) and goes there at once: the
 *  app opens the work, and the page stays as it is, with one line that says what the link opens. The
 *  page cannot tell whether the app answered, so the line never says that it did. On a system Coord
 *  has no build for (a phone, a Mac) nothing is asked, since nothing there can answer. Returns what
 *  the link names; 'none' when it names no work; null for a visit without one. */
function useLinkedWork(open: boolean): Linked {
  const read = (): Linked => {
    if (!open || location.hash.length < 2) return null;
    const found = linkOfFragment(location.hash);
    if (!found) return 'none';
    const visitor = visitorPlatform({ userAgent: navigator.userAgent, platform: navigator.platform });
    return { name: shownName(found.name), link: found.link, here: visitor === 'windows' || visitor === 'linux' };
  };
  const [linked, setLinked] = useState(read);
  useEffect(() => {
    // Another link pasted into the same tab changes only what follows the `#`.
    const change = () => setLinked(read());
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  const work = linked && linked !== 'none' ? linked : null;
  useEffect(() => {
    // /open is the home page under another address: search engines keep to the home page itself.
    if (open && !document.querySelector('meta[name="robots"]')) document.head.append(Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' }));
    // The tab names the work when the page shows its whole name (a project that is not one plain word is
    // not repeated). Only at /open: the privacy and terms pages title themselves.
    if (open) document.title = work && !work.name.startsWith('#') ? work.name + ' · Coord' : siteTitle;
    if (!work?.here || asked === work.link) return;
    asked = work.link;
    location.href = work.link;
  }, [open, work?.link, work?.name, work?.here]);
  return linked;
}

/** The line above the heading for a visit by a link to work: what the link opens, and the link again
 *  for a browser that asked first or did nothing. */
function LinkedWork({ linked }: { linked: Exclude<Linked, null> }) {
  if (linked === 'none') return <p className="linked">This link doesn't lead to a work item.</p>;
  const what = linked.name.startsWith('#') ? <>work item <strong>{linked.name}</strong></> : <strong>{linked.name}</strong>;
  return <p className="linked">
    {linked.here ? <>This link opens {what} in Coord. <Link href={linked.link}>Try again</Link></> : <>This link opens {what} in Coord on a Windows or Linux computer.</>}
  </p>;
}

const channels = [
  { value: 'stable', label: 'Stable' },
  { value: 'nightly', label: 'Nightly', start: <IconBedtime /> },
] as const;
const names: Record<Platform, string> = { windows: 'Windows', linux: 'Linux' };

function Home({ linked }: { linked: Linked }) {
  const [builds, setBuilds] = useState<Builds>('loading');
  useEffect(() => {
    // In development, /?sample shows sample releases (sample.ts) in place of GitHub's.
    const builds = import.meta.env.DEV && new URLSearchParams(location.search).has('sample') ? import('./sample.ts').then(sample => sample.sampleBuilds()) : fetchBuilds();
    builds.then(setBuilds, () => setBuilds('failed'));
  }, []);
  const visitor = visitorPlatform({ userAgent: navigator.userAgent, platform: navigator.platform });
  const [channel, setChannel] = useState<Channel>('stable');
  const build = typeof builds === 'object' ? builds[channel] : null;
  // The visitor's system first, as the main action.
  const platforms: Platform[] = visitor === 'linux' ? ['linux', 'windows'] : ['windows', 'linux'];
  return <main className="hero" data-channel={channel}>
    <header className="hero-intro">
      {linked && <LinkedWork linked={linked} />}
      <Text render={<h1 />} variant="display" className="hero-lede">
        A desktop app for planning with <Agent name="Claude" path={claudePath} kind="claude" /> or <Agent name="Codex" path={codexPath} kind="codex" />
      </Text>
      <Text render={<p />} emphasis="muted" className="hero-lead">
        Agents are fast, and happy to build the wrong thing. Coord gets you both on the same page, then tracks the work and tells you when it's your turn.
      </Text>
      <div className="hero-start">
        <div className="hero-actions">
          {platforms.map((platform, index) => <Button key={platform} variant={index === 0 ? 'primary' : 'secondary'}
            // Without a build to offer (GitHub did not answer), the button leads to the releases page.
            href={build?.downloads[platform]?.url ?? releasesPage} pending={builds === 'loading'}
            start={platform === 'windows' ? <WindowsLogo /> : <LinuxLogo />}>Download for {names[platform]}</Button>)}
          <SegmentedControl aria-label="Release channel" items={channels} value={channel} onValueChange={value => setChannel(value as Channel)} />
        </div>
        <Text variant="caption" emphasis="muted" render={<p />} className="hero-facts">
          {build ? <span className="hero-version"><a href={build.page}>Version {build.version}</a></span> : channel === 'nightly' && builds !== 'loading' ? <span>No nightly build yet</span> : null}
          <span>{channel === 'stable' ? 'Tested, for everyday use' : 'Built every six hours'}</span>
          <span>Free and open source</span>
        </Text>
      </div>
    </header>
    <div className="hero-stage">
      <div className="hero-sky" aria-hidden="true" />
      <Showcase />
    </div>
  </main>;
}

/**
 * What Coord does, a feature at a time, in a window like the app's: its tabs and the feature's line at
 * the top, the screenshot (in the page's theme) under them. The tabs move on by themselves every
 * six seconds until someone picks one, points at the window or moves into it; with reduced motion they
 * stay. text is the feature's line, with the app's badges; focus is the part a phone's cropped frame
 * keeps, across the screenshot's width (site.css). The screenshots are at 2x, in both themes.
 */
const features: { key: string; label: string; icon: ReactNode; text: ReactNode; light: string; dark: string; focus: string; alt: string }[] = [
  { key: 'turn', label: 'Your turn', icon: <IconPersonAlert />, light: hubLight, dark: hubDark, focus: '0%',
    text: <>Shows which plans are <Badge tone="warning" start={<IconPersonAlert />}>Your turn</Badge>, and what to do next</>,
    alt: "Coord's and envUI's own plans in the hub, each with its project's avatar: Your turn first, each saying what to do next, with a work item's parts nested under it." },
  { key: 'plan', label: 'Plans', icon: <IconChecklist />, light: planLight, dark: planDark, focus: '38%',
    text: <>Grills you until the plan goes <Badge start={<IconEditNote />}>Draft</Badge> → <Badge tone="success" start={<IconTaskAlt />}>Accepted</Badge></>,
    alt: "One of Coord's own plans, complete: what it does in short, the decisions it settled, and its steps from understanding the request to accepted and done." },
  { key: 'diagram', label: 'Diagrams', icon: <IconAccountTree />, light: diagramLight, dark: diagramDark, focus: '55%',
    text: <>Captures your code and database as a <Badge tone="accent" start={<IconAccountTree />}>class diagram</Badge>, and shows what a plan changes</>,
    alt: 'A proposal against captured TypeScript code: its new and changed classes marked on the diagram, and the list of changes beside it.' },
  { key: 'statistics', label: 'Statistics', icon: <IconBarChart />, light: statisticsLight, dark: statisticsDark, focus: '38%',
    text: <>Counts every model's agent time and tokens</>,
    alt: "A project's statistics for three months: agent time, plans completed, the work over time by model, and each model's agent time, share and tokens." },
];
const featureTime = 6000;

function Showcase() {
  const dark = useTheme().theme === 'dark';
  const [shown, setShown] = useState(features[0]!.key);
  // The tour stops for good once someone picks a feature, and waits while they point at or move into the window.
  const [touring, setTouring] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!touring || held) return;
    const timer = setTimeout(() => setShown(key => features[(features.findIndex(item => item.key === key) + 1) % features.length]!.key), featureTime);
    return () => clearTimeout(timer);
  }, [shown, touring, held]);
  const current = features.find(item => item.key === shown)!;
  return <section className="showcase" aria-label="What Coord does" ref={box}
    onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}
    onFocus={() => setHeld(true)} onBlur={event => { if (!box.current?.contains(event.relatedTarget as Node | null)) setHeld(false); }}>
    <div className="showcase-bar">
      <SegmentedControl size="sm" aria-label="Feature" value={shown}
        onValueChange={value => { setShown(value); setTouring(false); }}
        items={features.map(item => ({ value: item.key, label: item.label, start: item.icon }))} />
      <Text render={<p />} className="showcase-caption" aria-live={touring && !held ? 'off' : 'polite'}>{current.text}</Text>
    </div>
    <div className="showcase-shot">
      {/* Every screenshot stays in the page, stacked, so a change is a fade, not a load. */}
      {features.map(item => <Graphic key={item.key} src={dark ? item.dark : item.light} alt={item.alt} size="fill" fit="cover"
        style={{ '--focus': item.focus } as CSSProperties} data-shown={item.key === shown ? '' : undefined} aria-hidden={item.key === shown ? undefined : true} />)}
    </div>
  </section>;
}

/** An agent by its name, with its maker's mark, as the app shows a model. */
function Agent({ name, path, kind }: { name: string; path: string; kind: 'claude' | 'codex' }) {
  return <span className={'agent agent-' + kind}><svg className="agent-mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d={path} /></svg>{name}</span>;
}

/** The systems' marks as envUI icons, so a button sizes them as its own (Simple Icons, CC0). */
function WindowsLogo() {
  return <Icon viewBox="0 0 24 24"><path fill="currentColor" d="M0 0h11.377v11.372H0zm12.623 0H24v11.372H12.623zM0 12.623h11.377V24H0zm12.623 0H24V24H12.623z" /></Icon>;
}

function LinuxLogo() {
  return <Icon viewBox="0 0 24 24"><path fill="currentColor" d={linuxPath} /></Icon>;
}
