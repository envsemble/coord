// The site's screenshots from today's app at 2x, light and dark, Stable and Nightly, desktop and phone:
// one plan at four stages of its life (moved along with Coord's own command, as an agent's tools would),
// statistics and a proposal, all from the e2e fixture's Northwind project. It writes the site's webp
// frames and stage-boxes.json to site/src/screenshots, the README's images to assets/, and the link
// preview to site/public/og.png. From app/, after `npx electron-vite build`:
//   COORD_E2E_UNPACKAGED=1 node ../site/scripts/screenshots.mts
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import path from 'node:path';
import type { Page } from 'playwright';
import { HomeDatabase } from '../../packages/coord/src/planning/index.ts';
import { close, launch, projectHome, openPlan, openProjectStatistics, searchPopup, goHome } from '../../app/e2e/app.ts';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const out = mkdtempSync(path.join(tmpdir(), 'coord-site-shots-'));
const args = ['--force-device-scale-factor=2'];
const width = 1200, height = 750;

async function prepare(launched: { app: any; window: Page }) {
  await launched.window.locator('.window-title-bar').waitFor();
  await launched.app.evaluate(({ BrowserWindow }: any, [w, h]: number[]) => { for (const b of BrowserWindow.getAllWindows()) b.setContentSize(w, h); }, [width, height]);
}
const theme = async (window: Page, value: 'light' | 'dark') => { await window.evaluate(v => (globalThis as any).coord.setTheme(v), value); await window.emulateMedia({ colorScheme: value }); };
// The title bar's edition, as Coord Dev's Show the Sky Of menu sets it: the sky and the label only.
const edition = (window: Page, value: 'stable' | 'nightly') => window.evaluate(v => {
  for (const element of document.querySelectorAll<HTMLElement>('.window-title-bar [data-edition]')) element.dataset.edition = v;
  for (const label of document.querySelectorAll('.window-title-bar .edition-label')) label.textContent = v === 'stable' ? 'Stable' : 'Nightly';
}, value);
const size = (window: Page, w: number, h: number) => launched.app.evaluate(({ BrowserWindow }: any, [a, b]: number[]) => { for (const x of BrowserWindow.getAllWindows()) x.setContentSize(a, b); }, [w, h]);
// Each view at the desktop size and at a phone's width, where the app takes its narrow layout.
let scrollTo: ((window: Page) => Promise<void>) | null = null;
const shoot = async (window: Page, name: string) => {
  await scrollTo?.(window);
  await shootAt(window, name);
  await size(window, 430, 720);
  // A phone's picture is the page alone: the Files panel beside it cropped away, as a crop would.
  // Windows keeps a window about 650 px wide at least: zoom the page so it lays out at a phone's width, with a phone's type.
  const style = await window.addStyleTag({ content: '.env-scaffold-drawer { display: none !important; } html { zoom: 1.35; } * { scrollbar-width: none !important; }' });
  await window.waitForTimeout(800);
  await scrollTo?.(window);
  await shootAt(window, name + '-phone');
  await style.evaluate(element => element.remove());
  await size(window, width, height);
  await window.waitForTimeout(800);
};
const shootAt = async (window: Page, name: string) => {
  for (const mode of ['dark', 'light'] as const) {
    await theme(window, mode);
    for (const shown of ['stable', 'nightly'] as const) {
      await edition(window, shown);
      await window.mouse.move(width - 4, height - 4);
      await window.waitForTimeout(900);
      await window.screenshot({ path: path.join(out, `${name}-${shown}-${mode}.png`) });
    }
    await edition(window, 'stable');
  }
};

// The fixture: its statistics and a proposal.
const { dataDirectory: fixtureHome, folder } = projectHome();
// Coord's own command moves the plan from stage to stage, as an agent's tools would.
const cli = (...words: string[]) => execFileSync(process.execPath, [path.join(repo, 'packages/coord/bin/coord.js'), ...words, '--planning-dir', folder], { cwd: folder, env: { ...process.env, COORD_HOME: fixtureHome }, stdio: 'pipe' });
{ const database = HomeDatabase.open(fixtureHome); try { database.setSetting('host.name', 'Workstation'); } finally { database.close(); } }
// The first start writes the computer's identity; then its name becomes the README's Workstation.
await (await launch({ dataDirectory: fixtureHome, args })).app.close();
{ const database = HomeDatabase.open(fixtureHome); try { database.setSetting('host.name', 'Workstation'); } finally { database.close(); } }
const launched = await launch({ dataDirectory: fixtureHome, ownsData: true, args });
try {
  await prepare(launched);
  const { window } = launched;
  await window.locator('.hub').waitFor();
  // One plan through its life, each stage a real state of the app: the draft being grilled; accepted;
  // its steps under way; and back to the user.
  // The plan as a grilling agent keeps it: the decisions straight under its opening line.
  {
    const file = path.join(folder, 'active', '0002-order-fulfilment-model', 'plan.md');
    const text = readFileSync(file, 'utf8');
    const start = text.indexOf('## Participants');
    const end = text.indexOf('\n## ', start + 3);
    const section = text.slice(start, end + 1);
    const rest = text.slice(0, start) + text.slice(end + 1);
    // Open questions first: the Proposed decision leads its list.
    const lines = section.split('\n');
    const proposed = lines.findIndex(line => line.startsWith('- **Proposed**'));
    const first = lines.findIndex(line => line.startsWith('- '));
    if (proposed > first) lines.splice(first, 0, ...lines.splice(proposed, 1));
    writeFileSync(file, rest.replace('\n## Problem', '\n' + lines.join('\n') + '\n## Problem'));
  }
  // The other plans' states as of today: an ask from this morning, a plain blocked reason.
  cli('work', 'state', 'work-0001', 'your_turn', 'Choose how a customer picks a saved card, on the card picker page');
  cli('work', 'state', 'work-0003', 'blocked', 'Waiting on the mail provider to approve the account');
  await openPlan(window, 'Order fulfilment model');
  await window.waitForTimeout(1200);
  scrollTo = async w => { await w.locator('.env-scaffold-body').evaluate(b => b.scrollTo(0, 0)); await w.waitForTimeout(600); };
  // Where each stage's changes sit in its frame, as fractions of the window: the status line, and what
  // else changed at that stage. The site marks them as the stage arrives.
  const boxes: Record<string, { x: number; y: number; w: number; h: number }[]> = {};
  const boxOf = (selector: string, nth?: 'last' | 'doing') => window.evaluate(([sel, which, w, h]) => {
    const all = (sel === 'proposed' ? [...document.querySelectorAll('.work-layout li')].filter(li => li.textContent?.startsWith('Proposed')) : [...document.querySelectorAll(sel)]) as HTMLElement[];
    const el = which === 'last' ? all.at(-1) : which === 'doing' ? all.find(e => /doing|current/.test(e.className) || e.getAttribute('aria-current')) : all[0];
    if (!el) return null;
    // A row is as wide as what is in it, not the column it sits in.
    const parts = el.children.length && getComputedStyle(el).display.includes('flex') ? [...el.children] : [el];
    const rects = parts.map(part => part.getBoundingClientRect());
    const left = Math.min(...rects.map(r => r.left)), right = Math.max(...rects.map(r => r.right));
    const top = Math.min(...rects.map(r => r.top)), bottom = Math.max(...rects.map(r => r.bottom));
    return { x: left / w, y: top / h, w: (right - left) / w, h: (bottom - top) / h };
  }, [selector, nth, width, height] as const);
  const stage = async (name: string, badge: RegExp, more: [string, ('last' | 'doing')?][]) => {
    await window.locator('.work-page').getByText(badge).first().waitFor(); await window.waitForTimeout(1200);
    await scrollTo?.(window);
    boxes['stage-' + name] = (await Promise.all([['.work-status'] as [string], ...more].map(([sel, which]) => boxOf(sel, which)))).filter(Boolean) as never;
    await shoot(window, 'stage-' + name);
  };
  await stage('draft', /^Draft$/, [['proposed']]);
  // Accepting settles the proposed decisions; the agent rewrites the plan's opening to say so.
  const planFile = path.join(folder, 'active', '0002-order-fulfilment-model', 'plan.md');
  const rewrite = (from: RegExp | string, to: string) => writeFileSync(planFile, readFileSync(planFile, 'utf8').replace(from, to));
  rewrite('Draft, being grilled. Items marked **Settled** are agreed; **Proposed** items are recommendations awaiting a decision.', 'Accepted. Every decision below is settled; the steps build it.');
  rewrite(/\*\*Proposed\*\*/g, '**Settled**');
  cli('work', 'accept', 'work-0002');
  await stage('accepted', /^Ready$/, [['.work-layout p:not(.ledger-progress-summary)'], ['.work-layout ul']]);
  cli('work', 'start', 'work-0002', '--step', 'Model the shipment lifecycle', '--step', 'Split shipments by warehouse', '--step', 'Derive the order status');
  cli('work', 'step', 'set', 'work-0002', 'Model the shipment lifecycle', 'done');
  cli('work', 'step', 'set', 'work-0002', 'Split shipments by warehouse', 'doing');
  cli('work', 'state', 'work-0002', 'working');
  await stage('working', /^Working$/, [['.ledger-step-doing']]);
  cli('work', 'state', 'work-0002', 'your_turn', 'Choose whether a failed delivery is retried or refunded');
  await goHome(window);
  await window.locator('.hub').getByText('Choose whether a failed delivery').first().waitFor();
  scrollTo = async w => { await w.locator('.env-scaffold-body').evaluate(b => b.scrollTo(0, 0)); await w.waitForTimeout(600); };
  await window.waitForTimeout(1200);
  boxes['stage-turn'] = [await window.evaluate(([w, h]) => {
    const row = [...document.querySelectorAll('.hub-row')].find(r => r.textContent?.includes('Order fulfilment model')) as HTMLElement;
    const r = row.getBoundingClientRect();
    return { x: r.x / w, y: r.y / h, w: r.width / w, h: r.height / h };
  }, [width, height] as const)];
  await shoot(window, 'stage-turn');
  writeFileSync(path.join(out, 'stage-boxes.json'), JSON.stringify(boxes, null, 2));
  scrollTo = null;
  await goHome(window);
  await openProjectStatistics(window);
  await window.getByRole('radio', { name: 'Last 3 months' }).click();
  await window.waitForTimeout(800);
  await shoot(window, 'statistics');
  await goHome(window);
  await openPlan(window, 'Customer order notifications');
  await window.keyboard.press('Control+P');
  const palette = searchPopup(window);
  await palette.getByRole('combobox').fill('Checkout · proposed payment methods');
  await palette.getByRole('option').first().waitFor();
  await palette.getByRole('combobox').press('Enter');
  await window.locator('.diagrams .diagram-title').waitFor();
  await window.waitForTimeout(1000);
  // A narrower window opens a proposal with its changes folded away: open them, as they say what the plan changes.
  const changes = window.getByRole('complementary', { name: 'Changes in this proposal' });
  if (!(await changes.isVisible().catch(() => false))) await window.getByRole('button', { name: /^Changes/ }).click();
  await changes.waitFor();
  await window.waitForTimeout(1200);
  await shoot(window, 'diagram');
} finally { await close(launched); }

// The site's frames as webp, the README's images, and the link preview.
const screenshots = path.join(repo, 'site', 'src', 'screenshots');
for (const name of readdirSync(screenshots)) if (name.endsWith('.webp')) rmSync(path.join(screenshots, name));
copyFileSync(path.join(out, 'stage-boxes.json'), path.join(screenshots, 'stage-boxes.json'));
for (const [from, to] of [['stage-turn', 'hub'], ['stage-working', 'plan'], ['statistics', 'statistics'], ['diagram', 'comparison-dark']])
  copyFileSync(path.join(out, `${from}-stable-dark.png`), path.join(repo, 'assets', `${to}.png`));
const browser = await chromium.launch();
const page = await browser.newPage();
// The statistics card shows the phone-width capture only.
for (const name of readdirSync(out).filter(name => name.endsWith('.png') && !/^statistics-(stable|nightly)-/.test(name))) {
  const webp = await page.evaluate(async src => {
    const image = new Image(); image.src = src; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    canvas.getContext('2d')!.drawImage(image, 0, 0);
    return canvas.toDataURL('image/webp', 0.9);
  }, 'data:image/png;base64,' + readFileSync(path.join(out, name)).toString('base64'));
  writeFileSync(path.join(screenshots, name.replace(/\.png$/, '.webp')), Buffer.from(webp.split(',')[1]!, 'base64'));
}
await browser.close();
await previewImage(path.join(out, 'stage-draft-stable-dark.png'), path.join(repo, 'assets', 'coord-horizontal-on-dark.svg'), path.join(repo, 'site', 'public', 'og.png'));
rmSync(out, { recursive: true, force: true });
console.log('screenshots written');


/** The link preview: Coord's wordmark and promise over the real Draft frame, under the Stable sky. */
async function previewImage(shot: string, logo: string, file: string) {
  const data = (from: string, type: string) => `data:${type};base64,` + readFileSync(from).toString('base64');
const html = `<!doctype html><html><body style="margin:0;width:1200px;height:630px;overflow:hidden;background:#161718;font-family:'Segoe UI Variable','Segoe UI',system-ui,sans-serif;color:#eceef2;position:relative">
<div style="position:absolute;inset:-200px -100px auto;height:640px;background:radial-gradient(ellipse 40% 50% at 70% 40%,rgba(214,130,22,.55),transparent),radial-gradient(ellipse 30% 40% at 25% 30%,rgba(196,96,40,.4),transparent);filter:blur(40px)"></div>
<div style="position:relative;padding:56px 64px 0">
<img src="${data(logo, 'image/svg+xml')}" style="height:44px">
<div style="margin-top:28px;max-width:560px;font-size:56px;font-weight:600;letter-spacing:-.02em;line-height:1.1">Plan with your agent<br>before it builds</div>
<div style="margin-top:14px;font-size:24px;color:#b9bdc4">Claude Code or Codex · Windows and Linux<br>Free and open source</div><div style="margin-top:30px"><span style="display:inline-block;padding:6px 14px;border-radius:999px;background:#3a3c40;color:#e4e6ea;font-size:24px;font-weight:600">Draft</span><span style="color:#8a8f98;font-size:22px;margin:0 10px">→</span><span style="display:inline-block;padding:6px 14px;border-radius:999px;background:#3a3c40;color:#e4e6ea;font-size:24px;font-weight:600">Ready</span><span style="color:#8a8f98;font-size:22px;margin:0 10px">→</span><span style="display:inline-block;padding:6px 14px;border-radius:999px;background:#163d2c;color:#7ee2a8;font-size:24px;font-weight:600">Working</span><span style="color:#8a8f98;font-size:22px;margin:0 10px">→</span><span style="display:inline-block;padding:6px 14px;border-radius:999px;background:#45330f;color:#ffcf5a;font-size:24px;font-weight:600">Your turn</span></div>
</div>
<div style="position:absolute;left:64px;bottom:48px;font-size:24px;color:#9aa0a8">coord.envsemble.com</div>
<div style="position:absolute;left:648px;top:250px;width:600px;height:420px;overflow:hidden;border-radius:16px 0 0 0;box-shadow:0 30px 80px rgba(0,0,0,.6);background:#1b1c1e">
<div style="height:50px;overflow:hidden"><img src="${data(shot, 'image/png')}" style="display:block;width:1560px"></div>
<div style="height:370px;overflow:hidden"><img src="${data(shot, 'image/png')}" style="display:block;width:1560px;margin:-50px 0 0 -330px"></div>
</div>
</body></html>`;
  const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html); await page.waitForTimeout(500);
await page.screenshot({ path: file });
await browser.close();

}
