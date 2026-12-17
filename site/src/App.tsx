// Coord's website, built with envUI in its dark theme, with
// its privacy and terms pages (legal.tsx). One centred column: what Coord is, a download button for
// Windows and one for Linux under a Stable or Nightly switch (the newest build of each, read from GitHub
// Releases in the visitor's browser by releases.ts), and what Coord does, one feature at a time under
// its screenshot.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { Badge, Button, Graphic, Icon, IconButton, Link, Row, SegmentedControl, Text } from '@envsemble/envui';
import { IconAccountTree } from '@envsemble/envui/icons/AccountTree';
import { IconPause } from '@envsemble/envui/icons/Pause';
import { IconPersonAlert } from '@envsemble/envui/icons/PersonAlert';
import { IconPlayArrow } from '@envsemble/envui/icons/PlayArrow';
import logo from '../../assets/coord-horizontal-on-dark.svg';
import envsembleLogo from '../../assets/envsemble-horizontal-on-dark.svg';
import mark from '../public/favicon.svg';
// Each feature's screenshot in each channel's title bar, in the dark theme: screenshots/hub-nightly-dark.webp.
const shots = import.meta.glob<string>('./screenshots/*.webp', { eager: true, import: 'default' });
const shotOf = (feature: string, channel: Channel) => shots[`./screenshots/${feature}-${channel}-dark.webp`]!;
import { HeroField } from './HeroField.tsx';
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
  return <div className="site">
    <header className="site-header">
      <a href="/" className="brand"><Graphic src={logo} alt="Coord" size="md" aspect={711 / 208} /></a>
      <nav className="site-nav" aria-label="Coord">
        <Button href={sourcePage} variant="ghost" size="sm" start={<GitHubLogo />}>GitHub</Button>
      </nav>
    </header>
    {path === '/privacy' ? <Privacy /> : path === '/terms' ? <Terms /> : <Home linked={linked} />}
    {/* The footer, as envUI's site has it: Coord by envsemble, each lockup linking home, and the site's other pages. */}
    <footer className="site-footer">
      <Row gap={5} align="center" justify="between" wrap className="site-footer-inner">
        <Row gap={4} align="center" wrap>
          <Link href="/" underline={false} className="footer-brand" aria-label="Coord home">
            <Graphic src={logo} alt="" size="text" aspect={711 / 208} />
          </Link>
          <a href="https://envsemble.com" className="footer-maker">
            <Text variant="body-sm" emphasis="muted" render={<span />}>by</Text>
            <Graphic src={envsembleLogo} alt="envsemble" size="text" aspect={303 / 63} />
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
  { value: 'nightly', label: 'Nightly' },
] as const;
const names: Record<Platform, string> = { windows: 'Windows', linux: 'Linux' };
const details: Record<Platform, string> = { windows: 'Windows 10 and 11 · .exe', linux: 'x86_64 · AppImage' };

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
  return <main className="home">
    {/* The hero's text, over the field of cubes behind it. */}
    <HeroField>
      {linked && <LinkedWork linked={linked} />}
      {/* One box as wide as its longest line, centred; its lines break where they read best. */}
      <div className="intro">
        <Text render={<h1 />} variant="display" className="intro-heading">
          Hand off the work, <br />not the decisions.
        </Text>
        <Text render={<p />} emphasis="muted" className="intro-lead">
          Plan with <Agent name="Claude" path={claudePath} kind="claude" /> or <Agent name="Codex" path={codexPath} kind="codex" />. They build. <br /><span className="agent agent-coord"><Graphic src={mark} alt="" size="text" aspect={1} className="agent-mark" />Coord</span> tells you when it's your turn.
        </Text>
      </div>
      <SegmentedControl className="channels" aria-label="Release channel" items={channels} value={channel} onValueChange={value => setChannel(value as Channel)} />
      <div className="downloads">
        {platforms.map((platform, index) => <Button key={platform} size="lg" variant={index === 0 ? 'primary' : 'secondary'} className="download"
          // Without a build to offer (GitHub did not answer), the button leads to the releases page.
          href={build?.downloads[platform]?.url ?? releasesPage} pending={builds === 'loading'}
          start={platform === 'windows' ? <WindowsLogo /> : <LinuxLogo />}>
          <span className="download-text">
            <span className="download-label">Download {channel === 'nightly' ? 'Nightly ' : ''}for {names[platform]}</span>
            <span className="download-detail">{details[platform]}</span>
          </span>
        </Button>)}
      </div>
      {/* One quiet line: the version and the licence. Each part keeps its words together, with the dot
          after it, so a narrow line breaks only after a dot. */}
      <Text variant="caption" emphasis="muted" render={<p />} className="note">
        {build ? <span><Link href={build.page}>{channel === 'stable' ? 'Version' : 'Nightly'} {build.version}</Link></span> : channel === 'nightly' && typeof builds === 'object' ? <span>No nightly build yet</span> : null}
        <span>Free and open source</span>
      </Text>
    </HeroField>
    <Screenshots channel={channel} />
  </main>;
}

/**
 * What Coord does, a feature at a time with its screenshot, in the page's theme and with the chosen
 * channel's title bar (Coord Stable or Coord Nightly). text is the caption,
 * with the app's badges; label names it for a screen reader; focus is the part a phone's cropped frame
 * keeps, across the screenshot's width (site.css). The screenshots are the current app's: a window of
 * 1600 by 1000 at 1.6x.
 */
const screenshots: { key: string; prompt: string; label: string; text: ReactNode; focus: string; alt: string }[] = [
  { key: 'hub', prompt: "Coord implement saved payment methods. I'll check back later.", label: 'Coord tells you when it is your turn', focus: '22%',
    text: <>Coord tells you when it's <Badge tone="warning" start={<IconPersonAlert />}>Your turn</Badge></>,
    alt: "A project's plans in the hub, sorted by whose turn it is: at Your turn, a work item of four parts with its parts nested under it and one that asks which way a customer picks a saved card; then the work agents are doing and the work that waits, each with its steps, agents and tokens." },
  { key: 'plan', prompt: 'Grill me until we agree on returns and refunds, in four parts', label: 'One work item, its parts on one page', focus: '85%',
    text: <>One work item, its parts on one page</>,
    alt: "A work item of four parts on one page, at Your turn on its third part: the plans of its open parts in turn, Progress with a bar and the steps of each part, and its two diagrams as cards beside them." },
  { key: 'diagram', prompt: 'Capture our checkout and propose saved payment methods on it', label: 'Changes marked on a class diagram', focus: '10%',
    text: <>Changes marked on a <Badge tone="accent" start={<IconAccountTree />}>class diagram</Badge></>,
    alt: 'A proposal against captured code as a class diagram: Checkout marked Changed, with the line it loses and the lines it gains, the new Vault and SavedMethod marked New, and the changes counted at the top.' },
  { key: 'statistics', prompt: 'Coord implement returns and refunds, all four parts', label: 'What the work took, beside the roadmap', focus: '0%',
    text: <>What the work took, beside the roadmap</>,
    alt: "A project's statistics beside its roadmap: the tokens, agent time and plans completed over twenty days, the work and the models that took the most, and tokens by day charted down the roadmap's dates, with one part of a work item picked out in the list, the chart and the roadmap." },
  { key: 'slate', prompt: 'Show me both ways a customer could pick a saved card', label: 'A page of whatever you ask for', focus: '43%',
    text: <>A page of whatever you ask for</>,
    alt: 'A page an agent made to settle a choice: a list and tiles as two ways to pick a saved card, each shown with a button that chooses it, above the share of sandbox payments approved for each card brand.' },
];
const screenshotTime = 6000;

/** Whether a media query matches now, following it as it changes. */
function useMedia(query: string) {
  const subscribe = useCallback((change: () => void) => {
    const media = matchMedia(query);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, [query]);
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
}

/**
 * The features in turn, one every six seconds, each screenshot fading into the next (and into the other
 * channel's when the switch above changes) with its caption under it, and timed bars, kept as small as
 * the site's other controls. A bar shows its feature; pausing holds the shown one. With reduced motion
 * they start paused. All stay in the page, stacked, so a change is a fade, not a load, and the
 * captions keep the tallest one's height. On a phone the features are a row of slides to swipe.
 */
function Screenshots({ channel }: { channel: Channel }) {
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  // On a phone the features are a row of slides to swipe through, the captions and controls under it.
  const phone = useMedia('(width < 40rem)');
  const slider = useRef<HTMLDivElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  // The slide the tour or a bar is scrolling to, while it scrolls there; a swipe follows the finger instead.
  const target = useRef<number | null>(null);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setShown(index => (index + 1) % screenshots.length), screenshotTime);
    return () => clearTimeout(timer);
  }, [shown, playing]);
  // The slider follows the shown feature (the tour, a bar), and the shown feature and the bars follow a swipe
  // as it moves. Each slide scrolls to its own start, except that the slider's end shows the last one.
  const stops = (row: HTMLDivElement) => {
    const step = ((row.children[1] as HTMLElement).offsetLeft - (row.children[0] as HTMLElement).offsetLeft) || 1;
    return screenshots.map((_, index) => Math.min(index * step, row.scrollWidth - row.clientWidth));
  };
  // Where the slider is, in slides: 1.5 is halfway from the second slide to the third.
  const position = (row: HTMLDivElement) => {
    const at = stops(row), left = row.scrollLeft;
    const index = Math.max(0, at.findLastIndex(stop => stop <= left));
    return index + (index < at.length - 1 ? Math.min(1, (left - at[index]!) / ((at[index + 1]! - at[index]!) || 1)) : 0);
  };
  // Each bar widens as its slide comes into view.
  const paint = (place: number) => [...dots.current?.children ?? []].forEach((dot, index) =>
    (dot as HTMLElement).style.setProperty('--open', String(Math.max(0, 1 - Math.abs(place - index)))));
  useEffect(() => {
    const row = slider.current;
    if (!phone || !row || touch.current?.swipe || Math.round(position(row)) === shown) return;
    target.current = shown;
    row.scrollTo({ left: stops(row)[shown], behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [shown, phone]);
  useLayoutEffect(() => {
    if (phone && slider.current) paint(position(slider.current));
  }, [phone]);
  // Once the slider comes to rest, the slide it rests on is the one shown, however it got there.
  useEffect(() => {
    const row = slider.current;
    if (!phone || !row) return;
    const rested = () => { target.current = null; setShown(Math.round(position(row))); };
    row.addEventListener('scrollend', rested);
    return () => row.removeEventListener('scrollend', rested);
  }, [phone]);
  const scrolled = () => {
    const row = slider.current;
    if (!row) return;
    const place = position(row);
    paint(place);
    if (target.current === null) setShown(Math.round(place));
    else if (Math.abs(place - target.current) < 0.01) target.current = null;
  };
  // Only a sideways swipe takes over from the tour; a touch, or scrolling the page past it, leaves it playing.
  // A touch: where it started, and whether it is a swipe. One slide a swipe is the browser's snapping
  // (scroll-snap-stop in site.css), so the slider is never pulled two ways.
  const touch = useRef<{ x: number; y: number; swipe: boolean } | null>(null);
  const swiping = () => { target.current = null; setPlaying(false); };
  const slides = (item: typeof screenshots[number], index: number) => channels.map(({ value }) => {
    const visible = (phone || index === shown) && value === channel;
    // Only the shown screenshot is named; the others have no alt, which Graphic hides from screen readers.
    const named = visible && (phone ? index === shown : true);
    return <Graphic key={value + '-' + item.key} src={shotOf(item.key, value)} alt={named ? item.alt : ''} size="fill" fit="cover"
      style={{ '--focus': item.focus } as CSSProperties} data-shown={visible ? '' : undefined} />;
  });
  return <section className="screenshots" aria-label="What Coord does" aria-roledescription="carousel">
    {phone ? <div className="screenshot-slider" ref={slider} onScroll={scrolled}
      // A finger on the slider takes over from a scroll the tour or a bar started.
      onTouchStart={event => { target.current = null; touch.current = { x: event.touches[0]!.clientX, y: event.touches[0]!.clientY, swipe: false }; }}
      onTouchMove={event => {
        const start = touch.current, now = event.touches[0]!;
        if (!start || start.swipe) return;
        const x = Math.abs(now.clientX - start.x), y = Math.abs(now.clientY - start.y);
        if (x > 8 && x > y) { start.swipe = true; swiping(); } else if (y > 8) touch.current = null;
      }}
      onTouchEnd={() => { touch.current = null; }}
      onTouchCancel={() => { touch.current = null; }}
      onWheel={event => { if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) swiping(); }}>
      {screenshots.map((item, index) => <div key={item.key} className="screenshot screenshot-slide">{slides(item, index)}</div>)}
    </div> : <div className="screenshot">
      {/* Both channels' screenshots stay in the page too, so switching Stable and Nightly fades as well. */}
      {screenshots.flatMap((item, index) => slides(item, index))}
    </div>}
    <div className="screenshot-captions" aria-live={playing ? 'off' : 'polite'}>
      {/* What you might ask, in your words, and what Coord does with it. */}
      {screenshots.map((item, index) => <Text key={item.key} render={<p />} data-shown={index === shown ? '' : undefined} aria-hidden={index === shown ? undefined : true}>
        <span className="screenshot-prompt">“{item.prompt}”</span> <span className="screenshot-result">{item.text}</span>
      </Text>)}
    </div>
    {/* One small capsule: a dot for each feature (the shown one a bar that fills with its time) and a pause button. */}
    <div className="screenshot-controls">
      <div className="screenshot-dots" ref={dots} role="group" aria-label="Show a feature">
        {screenshots.map((item, index) => <button key={item.key} type="button" className="screenshot-dot" aria-label={item.label}
          aria-current={index === shown ? 'true' : undefined} onClick={() => setShown(index)}>
          <span className="screenshot-bar">{index === shown && <span className="screenshot-fill" data-paused={playing ? undefined : ''} />}</span>
        </button>)}
      </div>
      <IconButton variant="ghost" size="sm" aria-label={playing ? 'Pause' : 'Play'} icon={playing ? <IconPause /> : <IconPlayArrow />} onClick={() => setPlaying(value => !value)} />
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

function GitHubLogo() {
  return <Icon viewBox="0 0 24 24"><path fill="currentColor" d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" /></Icon>;
}

function LinuxLogo() {
  return <Icon viewBox="0 0 24 24"><path fill="currentColor" d={linuxPath} /></Icon>;
}
