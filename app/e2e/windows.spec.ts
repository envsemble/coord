import { renameSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { createWork } from '@envsemble/coord/planning';
import { addProject, close, expectHub, filterHub, goHome, hubRows, launch, launchProject, openPlan, projectHome, removeDirectory, searchPopup, secondInstance, titleButton, windowTitles, type Launched } from './app';

let launched: Launched | undefined;
const homes: string[] = [];
test.afterEach(async () => { await close(launched); launched = undefined; for (const home of homes.splice(0)) removeDirectory(home); });

/** New Window from the application menu, in the first window. */
async function newWindow(app: ElectronApplication): Promise<Page> {
  const opened = app.waitForEvent('window');
  await app.evaluate(({ Menu, BrowserWindow }) => {
    Menu.getApplicationMenu()!.items.find(entry => entry.label === '&File')!.submenu!.items.find(entry => entry.label === 'New &Window')!.click(undefined, BrowserWindow.getAllWindows()[0], undefined as never);
  });
  const page = await opened;
  await page.waitForLoadState('domcontentloaded');
  return page;
}

test('a second launch brings the running app forward, and windows open again showing what they showed next time; a window closed by hand is forgotten', async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  launched = await launchProject(home);
  const { app, window } = launched;
  // New Window opens another window on the same computer, on the hub.
  const second = await newWindow(app);
  await expectHub(second);
  await openPlan(second, 'Saved payment methods');
  // Starting Coord again only brings it forward (single instance).
  expect(secondInstance(home.dataDirectory, [])).toBe(0);
  await new Promise(resolve => setTimeout(resolve, 1000));
  expect((await windowTitles(app)).length).toBe(2);
  await window.waitForTimeout(600);
  await app.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => undefined);
  await app.waitForEvent('close').catch(() => undefined);

  launched = await launch({ dataDirectory: home.dataDirectory });
  await expect.poll(() => windowTitles(launched!.app).then(titles => titles.length)).toBe(2);
  const shown = async () => (await Promise.all(launched!.app.windows().map(page => page.locator('.hub h1, .work-page h1').first().textContent()))).sort();
  await expect.poll(shown).toEqual(['Plans', 'Saved payment methods']);

  // The newer window closes by hand; the one left keeps its place when Coord quits, and opens alone next time.
  const again = launched.app;
  await again.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().sort((a, b) => b.id - a.id)[0].close(); });
  await expect.poll(() => windowTitles(again).then(titles => titles.length)).toBe(1);
  await expect.poll(() => again.windows().length).toBe(1);
  const left = again.windows()[0];
  await goHome(left);
  // Opened from the search, it is under the search's Recent after the restart too.
  await left.keyboard.press('Control+K');
  await searchPopup(left).getByRole('combobox').fill('Order fulfilment');
  await expect(searchPopup(left).getByRole('option').first()).toContainText('Order fulfilment model');
  await searchPopup(left).getByRole('combobox').press('Enter');
  await expect(left.locator('.work-page h1')).toHaveText('Order fulfilment model');
  await left.waitForTimeout(600);
  await again.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => undefined);
  await again.waitForEvent('close').catch(() => undefined);
  launched = await launch({ dataDirectory: home.dataDirectory });
  await expect.poll(() => windowTitles(launched!.app).then(titles => titles.length)).toBe(1);
  await expect(launched.window.locator('.work-page h1')).toHaveText('Order fulfilment model');
  await launched.window.keyboard.press('Control+K');
  await expect(searchPopup(launched.window).locator('.env-command-palette-group', { hasText: 'Recent' })).toContainText('Order fulfilment model');
});

test('what the user has seen is remembered across restarts: nothing is new at first, work that appears is New until its plan is opened', async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  launched = await launchProject(home);
  const { app, window } = launched;
  await filterHub(window, 'Northwind');
  // The first run takes what is there as seen.
  await expect(hubRows(window, 'Order fulfilment model')).toBeVisible();
  await expect(window.locator('.hub .seen-mark')).toHaveCount(0);
  await createWork(home.folder, { title: 'Gift wrapping' });
  await createWork(home.folder, { title: 'Store pickup' });
  const mark = (title: string) => hubRows(window, title).locator('.seen-mark');
  await expect(mark('Gift wrapping')).toHaveText('New');
  await expect(mark('Store pickup')).toHaveText('New');
  await openPlan(window, 'Gift wrapping');
  await goHome(window);
  await expect(hubRows(window, 'Store pickup')).toBeVisible();
  await expect(mark('Gift wrapping')).toHaveCount(0);
  await expect(mark('Store pickup')).toHaveText('New');
  await app.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => undefined);
  await app.waitForEvent('close').catch(() => undefined);

  launched = await launch({ dataDirectory: home.dataDirectory });
  const again = launched.window;
  await expect(hubRows(again, 'Store pickup').locator('.seen-mark')).toHaveText('New');
  await expect(hubRows(again, 'Gift wrapping').locator('.seen-mark')).toHaveCount(0);
});

test('a plan of a project whose folder is not a planning folder at the start shows again when it is', async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  const harbor = addProject(home.dataDirectory, 'harbor', 'Harbor');
  launched = await launchProject(home);
  await filterHub(launched.window, 'Harbor');
  await openPlan(launched.window, 'Customer order notifications');
  await launched.window.waitForTimeout(600);
  await close(launched);
  // Harbor's planning.json is briefly away: it is not listed, and the window shows the hub meanwhile.
  renameSync(path.join(harbor, 'planning.json'), path.join(harbor, 'planning.json.away'));
  launched = await launch({ dataDirectory: home.dataDirectory });
  await expectHub(launched.window);
  await launched.window.waitForTimeout(600);
  await close(launched);
  renameSync(path.join(harbor, 'planning.json.away'), path.join(harbor, 'planning.json'));
  launched = await launch({ dataDirectory: home.dataDirectory });
  await expect(launched.window.locator('.work-page h1')).toHaveText('Customer order notifications');
  await expect(launched.window.locator('.window-page .breadcrumb')).toContainText('Harbor');
});

/** Open a plan of the project Shop from the hub, and see it read from its folder. */
async function openShopPlan(window: Page, title: string) {
  if (!await window.locator('.hub h1', { hasText: 'Shop' }).count()) await filterHub(window, 'Shop');
  await openPlan(window, title);
  await expect(window.locator('.window-page .breadcrumb')).toContainText('Shop');
  await expect(window.locator('.reader .prose')).toContainText('Outcome');
}

test('a closed window leaves a project it showed open in the others', async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  addProject(home.dataDirectory, 'shop', 'Shop');
  launched = await launchProject(home);
  const { app, window } = launched;
  await openShopPlan(window, 'Saved payment methods');
  // Closing another window that showed the project leaves it open in this one.
  await openShopPlan(await newWindow(app), 'Customer order notifications');
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().sort((a, b) => b.id - a.id)[0].close(); });
  await expect.poll(() => windowTitles(app).then(titles => titles.length)).toBe(1);
  await expect(window.locator('.reader .prose')).toContainText('Current checkout');
  await expect(window.locator('.window-page .breadcrumb')).toContainText('Shop');
});

test('a new home starts with the onboarding until it is finished, with no agent connected if none is chosen; the window shows after it, and at the next launch', async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  launched = await launch({ dataDirectory: home.dataDirectory, onboarding: true });
  const { window } = launched;
  await expect(window.getByRole('heading', { name: 'Welcome to Coord' })).toBeVisible();
  await window.getByRole('button', { name: 'Next', exact: true }).click();
  // The agents on this computer, checked there (nothing is connected without Connect).
  await expect(window.getByRole('heading', { name: 'Connect your agents' })).toBeFocused();
  await expect(window.getByRole('list', { name: 'Agents on this computer' }).locator('.agent-row')).toHaveCount(2);
  // There is no Skip: the agents found start ticked, and with none ticked Next leads past Connect to the Start step.
  await expect(window.getByRole('button', { name: 'Skip' })).toHaveCount(0);
  for (const box of await window.getByRole('checkbox', { name: /^Connect / }).all()) if (await box.isChecked()) await box.click();
  await window.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(window.getByRole('heading', { name: 'Start a session' })).toBeFocused();
  await window.getByRole('button', { name: 'Finish', exact: true }).click();
  await expectHub(window);
  await window.waitForTimeout(600);
  await close(launched);
  launched = await launch({ dataDirectory: home.dataDirectory, onboarding: true });
  await expectHub(launched.window);
  await expect(launched.window.getByRole('heading', { name: 'Welcome to Coord' })).toHaveCount(0);
});

test('a home without projects opens on the hub, which makes one; About Coord, from the menu, shows the version in the window and copies the details', async () => {
  launched = await launch();
  const { app, window } = launched;
  await expect(window.getByRole('heading', { name: 'No projects yet' })).toBeVisible();
  await window.locator('.hub').getByRole('button', { name: 'New project', exact: true }).click();
  const create = window.getByRole('dialog', { name: 'Create project' });
  await expect(create).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(create).toHaveCount(0);

  // About Coord, a page of Settings: the version and what Coord runs on, the details a bug report needs.
  const version = await app.evaluate(({ app: electronApp }) => electronApp.getVersion());
  await titleButton(window, 'Settings').click();
  const settings = window.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('navigation', { name: 'Settings' }).getByText('About & updates', { exact: true }).click();
  const about = settings.getByRole('region', { name: 'About Coord' });
  await expect(about).toContainText('Coord ' + version);
  await expect(about.locator('dt')).toHaveText(['Electron', 'Chromium', 'Node.js', 'System', 'Coord home']);
  await expect(about.locator('dd').last()).toHaveText(launched.dataDirectory);
  // The details, without the home's path.
  await about.getByRole('button', { name: 'Copy system info' }).click();
  await expect(about.getByRole('button', { name: 'Copied' })).toBeVisible();
  const copied = await app.evaluate(({ clipboard }) => clipboard.readText());
  expect(copied.split('\n')[0]).toBe('Coord ' + version);
  expect(copied).toMatch(/^Electron \S+$/m);
  expect(copied).not.toContain(launched.dataDirectory);
  await window.keyboard.press('Escape');
  await expect(settings).toHaveCount(0);

  // The application menu's About opens Settings at About in the window in front; no system dialog opens.
  const help = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.find(entry => entry.label === '&Help')!.submenu!.items.map(item => item.label));
  expect(help).toEqual(['Open &Logs', '', '&About Coord']);
  await app.evaluate(({ dialog, Menu }) => {
    dialog.showMessageBox = (async () => { throw new Error('A system dialog opened.'); }) as typeof dialog.showMessageBox;
    Menu.getApplicationMenu()!.items.find(entry => entry.label === '&Help')!.submenu!.items.find(item => item.label === '&About Coord')!.click();
  });
  await expect(about).toContainText('Coord ' + version);
  await window.keyboard.press('Escape');
  await expect(settings).toHaveCount(0);
});

test('a link that names work opens it: when it starts Coord, and when Coord already runs', async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  // Started by the link, as the system starts Coord for one it is registered for: the window opens on that plan.
  launched = await launch({ dataDirectory: home.dataDirectory, args: ['coord://open/northwind/0002-1'] });
  const { window } = launched;
  await expect(window.locator('.work-page h1')).toHaveText('Order fulfilment model');
  // Clicked while Coord runs: the second launch hands the link over and ends, and the window shows that work.
  // The project is named as its planning folder is, whatever its case; a number alone names the first part.
  expect(secondInstance(home.dataDirectory, ['coord://open/Northwind/0001'])).toBe(0);
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
  // A link to a project this computer does not have says so, and the window stays where it is.
  expect(secondInstance(home.dataDirectory, ['coord://open/elsewhere/0001-1'])).toBe(0);
  await expect(window.getByText('A link names the project elsewhere, which is not on this computer.').first()).toBeVisible();
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
});
