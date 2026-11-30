// Coord's website, built with envUI in the theme the visitor's system uses (or the one they pick), with
// its privacy and terms pages (legal.tsx). One centred column: what Coord is; a download button for
// Windows and one for Linux, with a Stable or Nightly switch (the newest build of each, read from GitHub
// Releases in the visitor's browser by releases.ts); what Coord does, a feature at a time with its
// screenshot; how to start; and the downloads again.
import { Fragment, useCallback, useEffect, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { Badge, Button, Card, CopyButton, Graphic, Icon, IconButton, Link, Row, SegmentedControl, Text, ThemeToggle, useTheme } from '@envsemble/envui';
import { IconAccountTree } from '@envsemble/envui/icons/AccountTree';
import { IconBarChart } from '@envsemble/envui/icons/BarChart';
import { IconBedtime } from '@envsemble/envui/icons/Bedtime';
import { IconEditNote } from '@envsemble/envui/icons/EditNote';
import { IconPause } from '@envsemble/envui/icons/Pause';
import { IconPending } from '@envsemble/envui/icons/Pending';
import { IconPersonAlert } from '@envsemble/envui/icons/PersonAlert';
import { IconRadioButtonUnchecked } from '@envsemble/envui/icons/RadioButtonUnchecked';
import { IconPlayArrow } from '@envsemble/envui/icons/PlayArrow';
import { IconTaskAlt } from '@envsemble/envui/icons/TaskAlt';
import logoOnDark from '../../assets/coord-horizontal-on-dark.svg';
import logoOnLight from '../../assets/coord-horizontal-on-light.svg';
import envsembleOnDark from '../../assets/envsemble-horizontal-on-dark.svg';
import envsembleOnLight from '../../assets/envsemble-horizontal-on-light.svg';
// Each feature's screenshot in each channel's title bar and each theme: screenshots/hub-nightly-dark.webp.
const shots = import.meta.glob<string>('./screenshots/*.webp', { eager: true, import: 'default' });
const shotOf = (feature: string, channel: Channel, dark: boolean): string => shots[`./screenshots/${feature}-${channel}-${dark ? 'dark' : 'light'}.webp`]!;
import { Privacy, Terms } from './legal.tsx';
import { linuxPath } from './linuxPath.ts';
import { claudePath, codexPath } from './marks.ts';
import { fetchBuilds, releasesPage, sourcePage, visitorPlatform, type Build, type Channel, type Platform } from './releases.ts';
// The rules of a link to work are the app's own (packages/coord), read from the repository beside this folder.
import { linkOfFragment } from '../../packages/coord/src/planning/work/links.ts';
import { shownName } from './shown.ts';
// Where each stage's frame changed, as fractions of the app's window, measured where the frames were taken.
import stageBoxes from './screenshots/stage-boxes.json';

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
        <Link href={sourcePage} underline={false}>GitHub</Link>
        <ThemeToggle variant="ghost" size="sm" />
      </nav>
    </header>
    {path === '/privacy' ? <Privacy /> : path === '/terms' ? <Terms /> : <Home linked={linked} />}
    {/* The footer, as envUI's site has it: Coord by envsemble, each lockup linking home, and the site's other pages. */}
    <footer className="site-footer">
      <Row gap={5} align="center" justify="between" wrap className="site-footer-inner">
        <Row gap={4} align="center" wrap>
          <Link href="/" underline={false} className="footer-brand" aria-label="Coord home">
            <Graphic src={dark ? logoOnDark : logoOnLight} alt="" size="text" aspect={711 / 208} />
          </Link>
          <a href="https://envsemble.com" className="footer-maker">
            <Text variant="body-sm" emphasis="muted" render={<span />}>by</Text>
            <Graphic src={dark ? envsembleOnDark : envsembleOnLight} alt="envsemble" size="text" aspect={303 / 63} />
          </a>
        </Row>
        <nav aria-label="Footer">
          <Row render={<ul />} gap={5} align="center" wrap className="footer-links">
            {footerLinks.map(link => <li key={link.label}><Text variant="body-sm"><Link href={link.href} underline={false}>{link.label}</Link></Text></li>)}
          </Row>
        </nav>
      </Row>
    </footer>
  </div>;
}

const footerLinks = [
  { label: 'Releases', href: releasesPage },
  { label: 'Source', href: sourcePage },
  { label: 'License', href: sourcePage + '/blob/main/LICENSE' },
  { label: 'Privacy', href: '/privacy' },
  { label: 'Terms', href: '/terms' },
];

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
const details: Record<Platform, string> = { windows: 'Windows 10 and 11 · .exe', linux: 'x86_64 · AppImage' };
/** A file's size as the button says it, such as 112 MB. */
const megabytes = (bytes: number | undefined) => bytes ? Math.round(bytes / 1_000_000) + ' MB' : null;
const phoneQuery = '(width < 40rem)';
/** A release's date as the page shows it, such as Nov 10, 2026. */
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** The newest stable and nightly builds, read from GitHub in the visitor's browser. */
function useBuilds(): Builds {
  const [builds, setBuilds] = useState<Builds>('loading');
  useEffect(() => {
    // In development, /?sample shows sample releases (sample.ts) in place of GitHub's.
    const builds = import.meta.env.DEV && new URLSearchParams(location.search).has('sample') ? import('./sample.ts').then(sample => sample.sampleBuilds()) : fetchBuilds();
    builds.then(setBuilds, () => setBuilds('failed'));
  }, []);
  return builds;
}

/** Whether a media query matches now, following it as it changes. */
function useMedia(query: string) {
  const subscribe = useCallback((change: () => void) => {
    const media = matchMedia(query);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, [query]);
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
}

const visitor = visitorPlatform({ userAgent: navigator.userAgent, platform: navigator.platform });
/** Whether this computer can run Coord: Windows or Linux. */
const desktop = visitor === 'windows' || visitor === 'linux';

function Home({ linked }: { linked: Linked }) {
  const builds = useBuilds();
  const [channel, setChannel] = useState<Channel>('stable');
  // The header's download shows once the page's own are out of view.
  const [offscreen, setOffscreen] = useState(false);
  const [started, setStarted] = useState<Platform | null>(null);
  // The floating note says its piece, then gets out of the way.
  useEffect(() => {
    if (!started) return;
    const timer = setTimeout(() => setStarted(null), 15000);
    return () => clearTimeout(timer);
  }, [started]);
  useEffect(() => {
    const blocks = [...document.querySelectorAll('.get')];
    const seen = new Set<Element>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) entry.isIntersecting ? seen.add(entry.target) : seen.delete(entry.target);
      setOffscreen(seen.size === 0 && scrollY > 200);
    });
    for (const block of blocks) observer.observe(block);
    return () => observer.disconnect();
  }, []);
  return <main className="home" data-channel={channel}>
    <div className="home-sky" aria-hidden="true" />
    {linked && <LinkedWork linked={linked} />}
    {/* One box as wide as its longest line, centred; its lines break where they read best. */}
    <div className="intro">
      <Text render={<h1 />} variant="display" className="intro-heading">
        A desktop app for <span className="intro-accent">planning</span> <br />with <Agent name="Claude" path={claudePath} kind="claude" /> or <Agent name="Codex" path={codexPath} kind="codex" />
      </Text>
      <Text render={<p />} emphasis="muted" className="intro-lead">
        Agents are fast, and happy to build the wrong thing. Coord gets you both on the same page, then tracks the work and tells you when it's your turn.
      </Text>
    </div>
    <Downloads builds={builds} channel={channel} onChannel={setChannel} />
    <Features channel={channel} />
    <Views channel={channel} />
    <HowItWorks />
    {/* The page ends where a convinced visitor is: at the downloads again. */}
    <section className="closing" aria-labelledby="closing-heading">
      <div className="closing-sky" aria-hidden="true" />
      <Text render={<h2 id="closing-heading" />} variant="headline" className="closing-heading">Plan with your agent before it builds</Text>
      <Downloads builds={builds} channel={channel} onChannel={setChannel} compact />
    </section>
    {desktop && <div className="floating-get" data-shown={offscreen ? '' : undefined} aria-hidden={offscreen ? undefined : true}>
      <DownloadButton platform={visitor as Platform} build={typeof builds === 'object' ? builds[channel] : null} loading={builds === 'loading'} primary size="sm" tabbable={offscreen} onStart={() => setStarted(visitor as Platform)} />
      {started && <Text variant="body-sm" role="status" render={<p />} className="started floating-started">{startedNote(started)}</Text>}
    </div>}
  </main>;
}

/** What the system asks once a download starts, and the next step. */
function startedNote(platform: Platform) {
  return platform === 'windows'
    ? <>The installer isn't code-signed yet, so Windows asks first: choose <strong>More info</strong>, then <strong>Run anyway</strong>. Then open Coord and press <strong>Connect</strong> beside your agent.</>
    : <>Make the AppImage executable (<code>chmod +x</code>) and run it. Then press <strong>Connect</strong> beside your agent.</>;
}

/** One download: what it downloads, and what the file is (and its size, once known) under it. */
function DownloadButton({ platform, build, loading, primary, size = 'lg', tabbable = true, onStart }: {
  platform: Platform; build: Build | null; loading: boolean; primary: boolean; size?: 'sm' | 'lg'; tabbable?: boolean; onStart?(): void;
}) {
  const file = build?.downloads[platform];
  return <Button size={size} variant={primary ? 'primary' : 'secondary'} className="download" tabIndex={tabbable ? undefined : -1} onClick={onStart}
    // Without a build to offer (GitHub did not answer), the button leads to the releases page.
    href={file?.url ?? releasesPage} pending={loading}
    start={platform === 'windows' ? <WindowsLogo /> : <LinuxLogo />}>
    <span className="download-text">
      <span className="download-label">Download for {names[platform]}</span>
      {size === 'lg' && <span className="download-detail">{[details[platform], megabytes(file?.size)].filter(Boolean).join(' · ')}</span>}
    </span>
  </Button>;
}

/**
 * The downloads: a button for Windows and one for Linux, the visitor's own system first; under them
 * the Stable or Nightly switch and the facts a developer checks before running an installer. A
 * visitor on a phone or a Mac, where Coord has no build, is told so first and can copy the link to
 * open it on their computer. compact leaves the switch and facts to the first block.
 */
function Downloads({ builds, channel, onChannel, compact = false }: { builds: Builds; channel: Channel; onChannel(channel: Channel): void; compact?: boolean }) {
  const build = typeof builds === 'object' ? builds[channel] : null;
  const [started, setStarted] = useState<Platform | null>(null);
  const platforms: Platform[] = visitor === 'linux' ? ['linux', 'windows'] : ['windows', 'linux'];
  return <div className="get">
    {visitor === 'mac' ? <div className="elsewhere">
      <Text variant="body-sm" emphasis="muted" render={<span />}>Coord runs on Windows and Linux; there is no macOS build yet.</Text>
      <Button variant="secondary" href={releasesPage}>Follow releases on GitHub</Button>
    </div>
      : !desktop && <div className="elsewhere">
      <Text variant="body-sm" emphasis="muted" render={<span />}>Coord runs on Windows and Linux. Open this page on your computer:</Text>
      <CopyButton value={() => location.href} variant="primary" size="lg" className="elsewhere-copy">Copy link</CopyButton>
    </div>}
    {desktop ? <div className="downloads">
      {platforms.map((platform, index) => <DownloadButton key={platform} platform={platform} build={build} loading={builds === 'loading'} primary={index === 0} onStart={() => setStarted(platform)} />)}
    </div> : <Text variant="body-sm" emphasis="muted" render={<p />} className="note">
      <span>Or download it here: <Link href={build?.downloads.windows?.url ?? releasesPage}>Windows</Link> · <Link href={build?.downloads.linux?.url ?? releasesPage}>Linux</Link></span>
    </Text>}
    {/* Once a download starts: what the system will ask, and the next step. */}
    {started && <Text variant="body-sm" role="status" render={<p />} className="started">{startedNote(started)}</Text>}
    {compact ? <Text variant="caption" emphasis="muted" render={<p />} className="note">
      {build && <span><Link href={build.page}>{channel === 'stable' ? 'Stable' : 'Nightly'} {build.version}</Link>{build.publishedAt && ', ' + shortDate(build.publishedAt)}</span>}
      <span>Free and open source</span>
      <span>Coord is planned in Coord</span>
    </Text> : <div className="get-facts">
      {desktop && <SegmentedControl size="sm" aria-label="Release channel" items={channels} value={channel} onValueChange={value => onChannel(value as Channel)} />}
      {/* One quiet line; each part keeps the dot after it, so a narrow line breaks only after a dot. */}
      <Text variant="caption" emphasis="muted" render={<p />} className="note">
        {build ? <span><Link href={build.page}>Version {build.version}</Link></span> : channel === 'nightly' && typeof builds === 'object' ? <span>No nightly build yet</span> : null}
        <span>No account</span>
        <span>Works with Claude Code and Codex</span>
        <span><Link href={sourcePage + '/blob/main/LICENSE'}>MIT licensed</Link></span>
      </Text>
    </div>}
  </div>;
}

/**
 * What Coord does: one plan through its life, a tab for each stage as the app's badge says it (drafted
 * and grilled, accepted and ready, its steps worked through, back to you). Each shows its screenshot, in the page's theme and with the chosen channel's title bar (Coord Stable or
 * Coord Nightly), under that channel's sky; a phone gets the app at a phone's width. The stages are real
 * states of one plan of the e2e fixture's Northwind project, moved along with Coord's own command.
 */
type Feature = { key: string; label: string; badge?: ReactNode; gloss?: string; text: ReactNode; alt: string };
const stages: Feature[] = [
  { key: 'stage-draft', label: 'Draft', badge: <Badge start={<IconEditNote />}>Draft</Badge>, gloss: 'you agree',
    text: <>Your agent drafts the plan in its session and grills you until every decision is settled</>,
    alt: 'A draft plan, Order fulfilment model, at Settle the design: one of four planning steps done.' },
  { key: 'stage-accepted', label: 'Ready', badge: <Badge start={<IconRadioButtonUnchecked />}>Ready</Badge>, gloss: 'accepted, not built',
    text: <>Nothing is built until you accept the plan; then it's ready</>,
    alt: 'The same plan, accepted: its four planning steps done.' },
  { key: 'stage-working', label: 'Working', badge: <Badge tone="success" start={<IconPending />}>Working</Badge>, gloss: 'agent builds',
    text: <>Coord tracks each step as your agent builds it</>,
    alt: 'The same plan, working: five of seven steps done, the agent on Split shipments by warehouse.' },
  { key: 'stage-turn', label: 'Your turn', badge: <Badge tone="warning" start={<IconPersonAlert />}>Your turn</Badge>, gloss: 'you decide',
    text: <>Then every plan that needs you, Your turn first, each saying what to decide</>,
    alt: 'Every plan: Your turn first, the same plan on top asking whether a failed delivery is retried or refunded, and one more plan waiting on an outside approval.' },
];
/** Each stage's marks in its badge's tone. */
const markTones: Record<string, string> = { 'stage-draft': 'neutral', 'stage-accepted': 'neutral', 'stage-working': 'success', 'stage-turn': 'warning' };
const featureTime = 5000;

/**
 * The plan's stages in turn, five seconds each: the shown tab fills with its time, and the screenshot
 * fades into the next (and into the other channel's when the switch changes). The tour goes through
 * the stages and round again. Picking a tab or focusing it stops it; pointing at the features holds it, and
 * with reduced motion it starts stopped. The screenshots stay in the page, stacked, so a change is a
 * fade, not a load; the other channel's come a few seconds after the page, for the switch.
 */
function Features({ channel }: { channel: Channel }) {
  const dark = useTheme().theme === 'dark';
  const phone = useMedia(phoneQuery);
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [held, setHeld] = useState(false);
  const moving = playing && !held;
  const both = useSoon();
  useEffect(() => {
    if (!moving) return;
    const timer = setTimeout(() => setShown(index => (index + 1) % stages.length), featureTime);
    return () => clearTimeout(timer);
  }, [shown, moving]);
  const pick = (index: number) => { setShown(index); setPlaying(false); };
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (shown + step + stages.length) % stages.length;
    pick(next);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };
  const tab = (item: Feature, index: number) => <button key={item.key} type="button" role="tab" id={'feature-' + item.key}
    className="stage-tab" aria-selected={index === shown} aria-controls="feature-shot"
    tabIndex={index === shown ? 0 : -1} onClick={() => pick(index)}>
    {index === shown && <span className="feature-fill" data-paused={moving ? undefined : ''} aria-hidden="true" />}
    {item.badge}
    {item.gloss && <span className="stage-gloss">{item.gloss}</span>}
  </button>;
  return <section className="features" aria-label="What Coord does" aria-roledescription="carousel"
    onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}
    // Keyboard focus coming in stops the tour, as a carousel's should; Play starts it again. A press
    // focuses what it presses too, and that press says what it wants itself.
    onFocus={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null) && (event.target as Element).matches(':focus-visible')) setPlaying(false); }}>
    <div className="story">
      <div className="story-stages" role="tablist" aria-label="A plan in Coord" onKeyDown={keys}>
        {stages.map((item, index) => <Fragment key={item.key}>
          {index > 0 && <span className="stage-arrow" aria-hidden="true">→</span>}
          {tab(item, index)}
        </Fragment>)}
      </div>
      <IconButton variant="ghost" size="md" className="story-play" aria-label={playing ? 'Pause the tour' : 'Play the tour'} icon={playing ? <IconPause /> : <IconPlayArrow />} onClick={() => setPlaying(value => !value)} />
    </div>
    <div className="feature-captions" aria-live={moving ? 'off' : 'polite'}>
      {stages.map((item, index) => <Text key={item.key} render={<p />} data-shown={index === shown ? '' : undefined} aria-hidden={index === shown ? undefined : true}>{item.text}</Text>)}
    </div>
    <div className="feature-stage">
      <div className="feature-sky" aria-hidden="true" />
      <div className="feature-shot" id="feature-shot" role="tabpanel" aria-labelledby={'feature-' + stages[shown]!.key}>
        {channels.filter(({ value }) => both || value === channel).flatMap(({ value }) => stages.map((item, index) => {
          const visible = index === shown && value === channel;
          return <Graphic key={value + '-' + item.key} src={shotOf(phone ? item.key + '-phone' : item.key, value, dark)} alt={item.alt} size="fill" fit="cover"
            data-shown={visible ? '' : undefined} aria-hidden={visible ? undefined : true} />;
        }))}
        {/* What changed at this stage, marked for a moment as it arrives (desktop; not with reduced motion). */}
        {!phone && <div className="feature-marks" key={stages[shown]!.key} data-tone={markTones[stages[shown]!.key]} aria-hidden="true">
          {((stageBoxes as Record<string, { x: number; y: number; w: number; h: number }[]>)[stages[shown]!.key] ?? []).map((box, index) =>
            <span key={index} className="feature-mark" style={{ left: box.x * 100 + '%', top: box.y * 100 + '%', width: box.w * 100 + '%', height: box.h * 100 + '%' }} />)}
        </div>}
      </div>
    </div>
  </section>;
}

/** True a few seconds after the page settles: for what the visitor may want next, loaded after what they see. */
function useSoon(delay = 3000) {
  const [soon, setSoon] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSoon(true), delay); return () => clearTimeout(timer); }, [delay]);
  return soon;
}

/** Two more views of the app, each a card with its screenshot cropped to what it says. */
const views: { key: string; title: ReactNode; text: string; alt: string }[] = [
  { key: 'diagram', title: <><IconAccountTree /> Diagrams</>,
    text: 'Captures your code as a class diagram, and shows what a plan would change in it.',
    alt: 'A proposal against captured TypeScript code: its new classes, SavedPaymentMethod, CardBrand and PaymentToken, outlined in green on the diagram, and the list of changes beside them.' },
  { key: 'statistics', title: <><IconBarChart /> Statistics</>,
    text: "Counts every model's agent time and tokens, and how long plans take.",
    alt: "A project's statistics: agent time, plans completed, the median time to complete, and the work over time by model." },
];

function Views({ channel }: { channel: Channel }) {
  const dark = useTheme().theme === 'dark';
  const phone = useMedia(phoneQuery);
  return <section className="views" aria-label="More of Coord">
    {views.map(view => <Card key={view.key} headingLevel={3} title={<span className="view-title">{view.title}</span>} className={'view view-' + view.key}>
      <Text emphasis="muted" render={<p />} className="view-text">{view.text}</Text>
      <div className="view-shot"><Graphic src={shotOf(view.key === 'diagram' && !phone ? 'diagram' : view.key + '-phone', channel, dark)} alt={view.alt} size="fill" fit="cover" /></div>
    </Card>)}
  </section>;
}

/** How to start, in three steps, each true of the app today. */
const steps: { title: string; text: ReactNode }[] = [
  { title: 'Download and install', text: 'The Windows installer or the Linux AppImage. No account: your plans are Markdown files on your computer, to read, edit and commit.' },
  { title: 'Connect your agent', text: 'Coord finds Claude Code and Codex on your computer and installs its plugin into them when you press Connect.' },
  { title: 'Plan, then build', text: <>Start a session in your repository. Your agent drafts the plan with you; once you accept it, it's <Badge start={<IconRadioButtonUnchecked />}>Ready</Badge>, and Coord tracks the steps and tells you when it's your turn.</> },
];

function HowItWorks() {
  return <section className="steps" aria-labelledby="steps-heading">
    <Text render={<h2 id="steps-heading" />} variant="headline" className="steps-heading">From download to your first plan</Text>
    <ol className="steps-list">
      {steps.map((step, index) => <li key={step.title} className="step">
        <Text render={<h3 />} variant="title" className="step-title"><span className="step-number">{index + 1}</span>{step.title}</Text>
        <Text emphasis="muted" render={<p />} className="step-text">{step.text}</Text>
      </li>)}
    </ol>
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
