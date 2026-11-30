// Coord's website: one near-black page, with its privacy and terms pages (legal.tsx). The name, one line on what Coord is, a download button for
// Windows and one for Linux under a Stable or Nightly switch (the newest build of each, read from GitHub Releases in the visitor's
// browser by releases.ts), and what Coord does, one feature at a time under its screenshot.
import { useEffect, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import logo from '../../assets/coord-horizontal-on-dark.svg';
import envsembleLogo from '../../assets/envsemble-horizontal-on-dark.svg';
import diagram from '../../assets/comparison-dark.png';
import hub from '../../assets/hub.png';
import plan from '../../assets/plan.png';
import statistics from '../../assets/statistics.png';
import { Privacy, Terms } from './legal.tsx';
import { linuxPath } from './linuxPath.ts';
import { acceptedPath, claudePath, codexPath, diagramPath, draftPath, moonPath, pagePath, yourTurnPath } from './marks.ts';
import { fetchBuilds, releasesPage, sourcePage, visitorPlatform, type Build, type Channel, type Platform } from './releases.ts';
// The rules of a link to work are the app's own (packages/coord), read from the repository beside this folder.
import { linkOfFragment } from '../../packages/coord/src/planning/work/links.ts';
import { shownName } from './shown.ts';

type Builds = Record<Channel, Build | null> | 'loading' | 'failed';

/** The site: the home page, or the privacy or terms page by its path, under one header and footer. */
export function App() {
  const path = location.pathname.replace(/\/+$/, '');
  const linked = useLinkedWork(path === '/open');
  return <>
    <header className="header">
      <a href="/" className="brand"><img src={logo} alt="Coord" width={711} height={208} /></a>
      <a href={sourcePage} className="quiet">GitHub</a>
    </header>
    {path === '/privacy' ? <Privacy /> : path === '/terms' ? <Terms /> : <Home linked={linked} />}
    <footer className="footer">
      {/* Coord is made by envsemble: the copyright, with the company's lockup as its name, linking to its site. */}
      <div className="maker">
        <span>© 2026</span>
        <a href="https://envsemble.com" className="maker-logo"><img src={envsembleLogo} alt="envsemble" width={303} height={63} /></a>
      </div>
      <nav aria-label="Site">
        <a href={releasesPage}>Releases</a>
        <a href={sourcePage + '/blob/main/LICENSE'}>MIT license</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
      </nav>
    </footer>
  </>;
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
    {linked.here ? <>This link opens {what} in Coord. <a href={linked.link}>Try again</a></> : <>This link opens {what} in Coord on a Windows or Linux computer.</>}
  </p>;
}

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
  // The visitor's system first.
  const platforms: Platform[] = visitor === 'linux' ? ['linux', 'windows'] : ['windows', 'linux'];
  return <main>
      {linked && <LinkedWork linked={linked} />}
      {/* One box as wide as its longest line, centred; its lines break where they read best. */}
      <div className="intro">
        <h1>A desktop app for planning <br />with <Agent name="Claude" path={claudePath} kind="claude" /> or <Agent name="Codex" path={codexPath} kind="codex" /></h1>
        <p className="lead">Agents are fast, and happy to build the wrong thing. Coord gets you both on the same page, then tracks the work and tells you when it's your turn.</p>
      </div>
      <ChannelPicker channel={channel} onChange={setChannel} />
      <div className="downloads" data-channel={channel}>
        {platforms.map(platform => <DownloadButton key={platform} platform={platform} build={build} loading={builds === 'loading'} />)}
      </div>
      <p className="note">
        {/* One quiet line: what the channel is, its version, all releases, and the licence. Each part
            keeps its words together, with the dot after it, so a narrow line breaks only after a dot. */}
        <span className="nowrap">{channel === 'stable' ? 'Tested, for everyday use' : 'Built every six hours, expect rough edges'} ·</span>
        {' '}{build ? <span className="nowrap"><a href={build.page}>Version {build.version}</a> ·</span> : channel === 'nightly' && builds !== 'loading' ? <span className="nowrap">No nightly build yet ·</span> : null}
        {' '}<span className="nowrap"><a href={releasesPage}>All releases</a> ·</span> <span className="nowrap">Free and open source</span>
      </p>
      <Screenshots />
    </main>;
}

/**
 * What Coord does, a feature at a time with its screenshot. text is the caption, with the app's badges;
 * label names it for a screen reader; focus is the part a phone's cropped frame keeps, across the
 * screenshot's width (site.css). The screenshots are the README's (assets/), at 2x in the dark theme.
 */
const screenshots: { key: string; label: string; text: ReactNode; shot: string; focus: string; alt: string }[] = [
  { key: 'turn', label: 'Shows which plans are Your turn', text: <>Shows which plans are <State kind="turn">Your turn</State></>,
    shot: hub, focus: '0%', alt: "Coord's and envUI's own plans, each with its project's avatar: Your turn first, each saying what to do, then Working, Waiting and Later, with the models that worked on them." },
  { key: 'plan', label: 'Grills you until the plan goes Draft to Accepted', text: <>Grills you until the plan goes <span className="nowrap"><State kind="draft">Draft</State> → <State kind="accepted">Accepted</State></span></>,
    shot: plan, focus: '38%', alt: "One of Coord's own plans, its steps all done: what it does in short, what is left for the user, the decisions it settled, and its steps from understanding the request to accepted and done." },
  { key: 'diagram', label: 'Captures your code and database as a class diagram', text: <>Captures your code and database as a <Ref kind="diagram">class diagram</Ref></>,
    shot: diagram, focus: '55%', alt: "A proposal against captured TypeScript code: its new and changed classes marked on the diagram, and the list of changes beside it." },
  { key: 'statistics', label: "Counts every model's agent time and tokens", text: <>Counts every model's agent time and tokens</>,
    shot: statistics, focus: '38%', alt: "A project's statistics for three months: agent time, plans completed, the work over time by model, and each model's agent time, share and tokens." },
];
const screenshotTime = 6000;

/**
 * The features in turn, one every six seconds, each screenshot fading into the next with its caption
 * under it, and timed dots as on Apple's product pages, kept as small as the site's other controls. A
 * dot shows its feature; pausing holds the shown one. With reduced motion they start paused. All stay
 * in the page, stacked, so the change is a fade, not a load, and the captions keep the tallest one's height.
 */
function Screenshots() {
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setShown(index => (index + 1) % screenshots.length), screenshotTime);
    return () => clearTimeout(timer);
  }, [shown, playing]);
  return <section className="screenshots" aria-label="What Coord does" aria-roledescription="carousel">
    <div className="screenshot">
      {screenshots.map((item, index) => <img key={item.key} src={item.shot} alt={item.alt} width={2180} height={1364}
        decoding="async" style={{ '--focus': item.focus } as CSSProperties} data-shown={index === shown ? '' : undefined} aria-hidden={index === shown ? undefined : true} />)}
    </div>
    <div className="screenshot-captions" aria-live={playing ? 'off' : 'polite'}>
      {screenshots.map((item, index) => <p key={item.key} data-shown={index === shown ? '' : undefined} aria-hidden={index === shown ? undefined : true}>{item.text}</p>)}
    </div>
    {/* One small capsule, like the Stable and Nightly switch: a dot for each feature (the shown one a
        bar that fills with its time) and a pause button. */}
    <div className="screenshot-controls">
      <div className="screenshot-dots" role="group" aria-label="Show a feature">
        {screenshots.map((item, index) => <button key={item.key} type="button" className="screenshot-dot" aria-label={item.label}
          aria-current={index === shown ? 'true' : undefined} onClick={() => setShown(index)}>
          {index === shown && <span className="screenshot-fill" data-paused={playing ? undefined : ''} />}
        </button>)}
      </div>
      <button type="button" className="screenshot-play" aria-label={playing ? 'Pause' : 'Play'} onClick={() => setPlaying(value => !value)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {playing ? <path fill="currentColor" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path fill="currentColor" d="M8 5.5v13l10.5-6.5z" />}
        </svg>
      </button>
    </div>
  </section>;
}

/** A Material Symbol from envUI, on its 960-unit grid. */
function Symbol({ path, className = 'symbol' }: { path: string; className?: string }) {
  return <svg className={className} viewBox="0 -960 960 960" aria-hidden="true"><path fill="currentColor" d={path} /></svg>;
}
/** An agent by its name, with its maker's mark, as the app shows a model. */
function Agent({ name, path, kind }: { name: string; path: string; kind: 'claude' | 'codex' }) {
  return <span className={'agent agent-' + kind}><svg className="agent-mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d={path} /></svg>{name}</span>;
}
/** A plan's state as the app's badge shows it: Draft, Accepted or Your turn. */
function State({ kind, children }: { kind: 'draft' | 'accepted' | 'turn'; children: ReactNode }) {
  const path = kind === 'draft' ? draftPath : kind === 'accepted' ? acceptedPath : yourTurnPath;
  return <span className={'state state-' + kind}><Symbol path={path} />{children}</span>;
}
/** A plan's link to one of its diagrams or pages, in the app's colours: purple, and teal. */
function Ref({ kind, children }: { kind: 'diagram' | 'page'; children: ReactNode }) {
  return <span className={'ref ref-' + kind}><Symbol path={kind === 'diagram' ? diagramPath : pagePath} />{children}</span>;
}

const channels: { value: Channel; label: string }[] = [{ value: 'stable', label: 'Stable' }, { value: 'nightly', label: 'Nightly' }];

/** Stable or Nightly, as a segmented control above the download buttons; the arrow keys move between them. */
function ChannelPicker({ channel, onChange }: { channel: Channel; onChange: (channel: Channel) => void }) {
  const move = (event: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const next = channel === 'stable' ? 'nightly' : 'stable';
    onChange(next);
    (event.currentTarget.parentElement?.querySelector(`[data-value="${next}"]`) as HTMLElement | null)?.focus();
  };
  return <div className="channels" role="radiogroup" aria-label="Release channel">
    {channels.map(item => <button key={item.value} type="button" role="radio" data-value={item.value} aria-checked={item.value === channel}
      tabIndex={item.value === channel ? 0 : -1} onClick={() => onChange(item.value)} onKeyDown={move}>{item.value === 'nightly' && <Symbol path={moonPath} />}{item.label}</button>)}
  </div>;
}

const names: Record<Platform, string> = { windows: 'Windows', linux: 'Linux' };
const details: Record<Platform, string> = { windows: 'Windows 10 and 11 · .exe', linux: 'x86_64 · AppImage' };

/** A store-style download button: the system's logo, "Download for …", and what the file is; Windows's in its blue. */
function DownloadButton({ platform, build, loading }: { platform: Platform; build: Build | null; loading: boolean }) {
  // Without a build to offer (GitHub did not answer), the button leads to the releases page.
  const href = build?.downloads[platform]?.url ?? releasesPage;
  return <a className={'download download-' + platform} href={href} aria-busy={loading || undefined}>
    {platform === 'windows' ? <WindowsLogo /> : <LinuxLogo />}
    <span className="download-text">
      <span className="download-label">Download for {names[platform]}</span>
      <span className="download-detail">{details[platform]}</span>
    </span>
  </a>;
}

function WindowsLogo() {
  return <svg className="logo" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" d="M0 0h11.377v11.372H0zm12.623 0H24v11.372H12.623zM0 12.623h11.377V24H0zm12.623 0H24V24H12.623z" />
  </svg>;
}

function LinuxLogo() {
  return <svg className="logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d={linuxPath} /></svg>;
}
