import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { close, hubRows, launchProject, openPlan, projectHome, removeDirectory, searchPopup, showFiles, type Launched } from './app';

let launched: Launched | undefined;
let folder: string;
let dataDirectory: string;
test.beforeEach(() => { ({ dataDirectory, folder } = projectHome()); });
test.afterEach(async () => { await close(launched); launched = undefined; removeDirectory(dataDirectory); });

test('a slate opens in place from its plan link, Files and search, saves a choice, follows its files live, and a broken one shows why while Coord carries on', async () => {
  launched = await launchProject({ dataDirectory, folder });
  const { window } = launched;
  const slate = path.join(folder, 'active/0001-saved-payment-methods/slates/card-picker');
  // Its hub row names the slate its ask is on, after what it asks.
  await expect(hubRows(window, 'Saved payment methods').first().locator('.hub-row-slate')).toHaveText('Choosing a saved card');
  await openPlan(window, 'Saved payment methods');
  await showFiles(window);
  // The work item is the person's turn at the slate: its status line offers it, and its link and Files mark it.
  const row = window.locator('.plan-files [role="treeitem"][data-id="d:active/0001-saved-payment-methods/slates/card-picker"]');
  await expect(window.locator('.work-status .work-status-slate .slate-link')).toHaveText('Choosing a saved card');
  // The column of what there is to open lists its slates, the one asked about breathing.
  const asked = window.locator('.plan-shelf .shelf-card[data-asked]');
  await expect(asked).toHaveText('Choosing a saved card');
  await expect(window.locator('.plan-shelf .shelf-halo')).toHaveCount(1);
  await expect(window.locator('.prose .slate-link .attention-dot')).toBeVisible();
  await expect(window.locator('.plan-files [role="treeitem"][data-id="d:active/0001-saved-payment-methods/slates"] .attention-dot')).toBeVisible();
  // The plan's link reads as a slate and opens it in place, under the plan's breadcrumb, marked in Files.
  await window.locator('.prose .slate-link', { hasText: 'the card picker' }).click();
  await expect(window.locator('.slate-view .breadcrumb')).toContainText('#0001-1');
  await expect(window.locator('.plan-files [role="treeitem"][data-id="d:active/0001-saved-payment-methods/slates/card-picker"]')).toHaveAttribute('aria-selected', 'true');
  const frame = window.frameLocator('iframe.slate-frame');
  // Built on the stack: envUI, an icon, its data, the Coord tools and the work item's diagram.
  await expect(frame.getByRole('heading', { name: 'Choosing a saved card' })).toBeVisible();
  await expect(frame.getByText('the plan has 7 steps')).toBeVisible();
  await expect(frame.locator('.coord-slate-diagram .node').first()).toBeVisible();
  // The mouse's back button pressed on the slate steps back through the window's history, as anywhere
  // in Coord (the frame hands it on); forward, on the window, comes back to the slate.
  const press = (button: 3 | 4) => frame.locator('body').evaluate((body, which) => { for (const type of ['mousedown', 'mouseup']) body.dispatchEvent(new MouseEvent(type, { button: which, bubbles: true, cancelable: true })); }, button);
  await press(3);
  await expect(window.locator('.slate-view')).toHaveCount(0);
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
  await window.evaluate(() => { for (const type of ['mousedown', 'mouseup']) globalThis.dispatchEvent(new MouseEvent(type, { button: 4, cancelable: true })); });
  await expect(frame.getByRole('heading', { name: 'Choosing a saved card' })).toBeVisible();
  // A choice is saved beside the slate, where the agent reads it.
  await frame.getByRole('button', { name: 'Choose Tiles' }).click();
  await expect(frame.getByText('Chosen')).toBeVisible();
  await expect.poll(() => { try { return JSON.parse(readFileSync(path.join(slate, 'choices.json'), 'utf8')).layout?.value; } catch { return null; } }).toBe('tiles');
  // Its data changes: the slate reads it again, in place, and the choice it made stays.
  const layouts = JSON.parse(readFileSync(path.join(slate, 'layouts.json'), 'utf8')) as object[];
  writeFileSync(path.join(slate, 'layouts.json'), JSON.stringify([...layouts, { key: 'sheet', title: 'Sheet', summary: 'Saved cards in a sheet over the form.' }]));
  await expect(frame.getByRole('button', { name: 'Choose Sheet' })).toBeVisible();
  // The agent closes the choice: the slate says it is settled and can't change it.
  writeFileSync(path.join(slate, 'choices.json'), JSON.stringify({ layout: { value: 'tiles', chosenAt: '2026-11-13T10:00:00Z', closed: true, note: 'tiles, as agreed' } }));
  await expect(frame.getByText('Settled: tiles, as agreed.')).toBeVisible();
  await expect(frame.getByRole('button', { name: 'Choose List' })).toBeDisabled();
  // Nothing on it waits for the person any more: the agent's next state clears the ask, and Files stops marking it.
  await expect(row.locator('.attention-dot')).toBeVisible();
  const plan = path.join(folder, 'active/0001-saved-payment-methods/plan.md');
  writeFileSync(plan, readFileSync(plan, 'utf8').replace(/^state: your_turn$/m, 'state: working').replace(/^state_slate: card-picker$/m, 'state_slate: null'));
  await expect(row.locator('.attention-dot')).toHaveCount(0);
  // Its card stops breathing, and opens the slate. (The shelf has the slate's card and one for the diagram, whatever its versions.)
  await window.locator('.plan-files [role="treeitem"]', { hasText: 'plan.md' }).click();
  await expect(window.locator('.plan-shelf .shelf-card')).toHaveCount(2);
  await expect(window.locator('.plan-shelf .shelf-halo')).toHaveCount(0);
  await window.locator('.plan-shelf').getByRole('link', { name: 'Choosing a saved card', exact: true }).click();
  await expect(window.locator('.slate-view .breadcrumb')).toContainText('#0001-1');

  // Its code breaks: why shows in its place; Files and the breadcrumb still work.
  const source = readFileSync(path.join(slate, 'slate.tsx'), 'utf8');
  writeFileSync(path.join(slate, 'slate.tsx'), source.replace('export default function CardPicker() {', 'export default function CardPicker() { return <div>;'));
  await expect(window.locator('.slate-view-state')).toContainText('This slate doesn’t build');
  await expect(window.locator('.slate-view-state')).toContainText('slate.tsx:');
  // A slate that throws as it runs shows the failure in its frame.
  writeFileSync(path.join(slate, 'slate.tsx'), source.replace('export default function CardPicker() {', 'export default function CardPicker() { throw new Error("No cards to pick"); '));
  await expect(frame.getByText('No cards to pick')).toBeVisible();
  writeFileSync(path.join(slate, 'slate.tsx'), source);
  await expect(frame.getByRole('heading', { name: 'Choosing a saved card' })).toBeVisible();

  // Files opens it as itself; search finds it by its name.
  await window.locator('.plan-files [role="treeitem"]', { hasText: 'plan.md' }).click();
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
  await window.locator('.plan-files [role="treeitem"][data-id="d:active/0001-saved-payment-methods/slates/card-picker"]').click();
  await expect(frame.getByRole('heading', { name: 'Choosing a saved card' })).toBeVisible();
  await window.keyboard.press('Control+P');
  await searchPopup(window).getByRole('combobox').fill('card picker');
  await expect(searchPopup(window).getByRole('group', { name: 'Slates' })).toBeVisible();
});
