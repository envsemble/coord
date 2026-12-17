import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { setState, updateWork } from '@envsemble/coord/planning';
import {
  addProject, applicationMenu, close, closeMenus, expectArchived, expectHub, expectProjects, titleButton, filesSidebar, filterHub, goHome, hubRows, launch, launchProject, openPlan,
  openProjectMenu, pageScroll, settledScroll, listedProjects, projectAction, projectButton, projectDetails, projectHome, removeDirectory, restoreProject, searchPopup, showFiles, temporaryDirectory, titleBar, type Launched,
} from './app';

let launched: Launched | undefined;
const homes: string[] = [];
test.afterEach(async () => { await close(launched); launched = undefined; for (const home of homes.splice(0)) removeDirectory(home); });

const row = (id: string) => `[role="treeitem"][data-id="${id}"]`;
/** The last step of a work item's trail: its number. */
const trailEnd = (window: Page) => window.locator('.window-page .breadcrumb [aria-current="page"]');
const titles = (launchedApp: Launched) => launchedApp.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(item => item.getTitle()));
const groupRows = (window: Page, group: string) => window.getByRole('region', { name: group }).locator('.hub-row');

test('a window opens on the hub: every plan of every active project, grouped by its status, each one click from its plan', async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  addProject(home.dataDirectory, 'harbor', 'Harbor');
  launched = await launch({ dataDirectory: home.dataDirectory });
  const { window } = launched;
  await expectHub(window);
  await expect.poll(() => titles(launched!)).toEqual(['Coord']);
  // By whose turn their agents say they are: the user's (with what for), then waiting or blocked, then later (the drafts); each row says its project.
  await expect(window.locator('.hub-group-heading')).toHaveText([/^Your turn\s*2$/, /^Waiting\s*2$/, /^Later\s*2$/]);
  await expect(groupRows(window, 'Your turn').first().locator('.hub-row-note')).toHaveText('Choose how a customer picks a saved card, on the card picker');
  await expect(groupRows(window, 'Waiting').locator('.status-icon').first()).toHaveAttribute('aria-label', 'Blocked');
  await expect(groupRows(window, 'Later')).toHaveText([/Order fulfilment model\s*#0002-1\s*(Project)?[NH]?(Northwind|Harbor)/, /Order fulfilment model\s*#0002-1\s*(Project)?[NH]?(Northwind|Harbor)/]);
  await expect(hubRows(window, 'Saved payment methods').locator('.hub-row-project-name')).toHaveText(['Northwind', 'Harbor']);
  // One click on the row, away from its title, opens the plan; Back returns to the hub.
  const plan = hubRows(window, 'Customer order notifications').first();
  await expect(plan.getByRole('link')).toHaveAttribute('draggable', 'false');
  const number = (await plan.locator('.hub-row-number').boundingBox())!;
  await window.mouse.click(number.x + number.width / 2, number.y + number.height / 2);
  await expect(window.locator('.work-page h1')).toHaveText('Customer order notifications');
  await window.getByRole('button', { name: 'Back', exact: true }).click();
  await expectHub(window);
  // So does a click on what answers when pointed at: the line under the title lies above the row's link, for its hint.
  await groupRows(window, 'Your turn').first().locator('.hub-row-note').click();
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
  await window.getByRole('button', { name: 'Back', exact: true }).click();
  await expectHub(window);
  // Plans › All Plans leads back to the hub from anywhere.
  await openPlan(window, 'Order fulfilment model');
  await goHome(window);
  await expect(window.getByRole('button', { name: 'Back', exact: true })).not.toHaveAttribute('aria-disabled', 'true');
});

test("the hub's search button opens the search and it never filters the hub; the project and state filters narrow its plans; on a plan the search finds its project's documents", async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  addProject(home.dataDirectory, 'harbor', 'Harbor');
  launched = await launch({ dataDirectory: home.dataDirectory });
  const { window } = launched;
  await expect(hubRows(window)).toHaveCount(6);
  // The search is the title bar's, on the hub as on every page; the hub has none of its own.
  await expect(window.getByRole('button', { name: 'Search every project' })).toHaveCount(0);
  const trigger = titleBar(window).getByRole('button', { name: 'Search', exact: true });
  const popup = searchPopup(window);
  const input = popup.getByRole('combobox');
  // A click opens the search; what is typed goes there, and the hub's list stays as it is.
  await trigger.click();
  await expect(popup).toBeVisible();
  await expect(input).toBeFocused();
  await window.keyboard.type('payment');
  await expect(input).toHaveValue('payment');
  await expect(popup.getByRole('option', { name: /^Saved payment methods/ })).toHaveCount(2);
  await expect(hubRows(window)).toHaveCount(6);
  await window.keyboard.press('Escape');
  await expect(popup).toHaveCount(0);
  await expect(trigger).toBeFocused();
  // Enter on it opens it again, empty.
  await window.keyboard.press('Enter');
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await window.keyboard.type('fulfil harbor');
  await expect(hubRows(window)).toHaveCount(6);
  await popup.getByRole('option', { name: /Order fulfilment model.*Harbor/ }).click();
  await expect(window.locator('.work-page h1')).toHaveText('Order fulfilment model');
  await expect(window.locator('.window-page .breadcrumb')).toContainText('Harbor');
  await goHome(window);
  await window.keyboard.press('Control+P');
  await expect(popup).toBeVisible();
  // From the hub it finds plans, not documents.
  await input.fill('payments-cons');
  await expect(popup.getByRole('option')).toHaveCount(0);
  await window.keyboard.press('Escape');
  await expect(hubRows(window)).toHaveCount(6);
  // The project menu: All projects by default.
  await expect(projectButton(window, 'All projects')).toBeVisible();
  await filterHub(window, 'Harbor');
  await expect(hubRows(window)).toHaveCount(3);
  // One project shown: its name would repeat on every row, so the Project column goes.
  await expect(hubRows(window).locator('.hub-row-project')).toHaveCount(0);
  // Back and forward set it.
  await window.getByRole('button', { name: 'Back', exact: true }).click();
  await expectHub(window);
  await expect(hubRows(window)).toHaveCount(6);
  await window.getByRole('button', { name: 'Forward', exact: true }).click();
  await expectHub(window, 'Harbor');
  // Closed work only on request: open by default, closed, or all.
  const state = window.getByRole('radiogroup', { name: 'Plan state' });
  await state.getByRole('radio', { name: /^Closed/ }).click();
  await expect(hubRows(window, 'Saved payment methods')).toHaveCount(0);
  await expect(window.locator('.hub-group-heading')).toHaveText([/^Closed\s*1$/]);
  await expect(window.getByRole('region', { name: 'Closed' }).locator('.hub-row .status-icon')).toHaveAttribute('aria-label', 'Complete');
  await expect(window.getByRole('region', { name: 'Closed' }).locator('.hub-row')).toContainText('Inventory reservations');
  await expect(window.getByRole('region', { name: 'Closed' }).locator('.hub-row .handoff-continued')).toHaveText('continued in #0001-1');
  await state.getByRole('radio', { name: /^All/ }).click();
  await expect(hubRows(window, 'Saved payment methods')).toHaveCount(1);
  // The filter menu beside it narrows them further: its button, which has a hint, opens its menu.
  await window.getByRole('button', { name: 'Filters', exact: true }).click();
  await window.getByRole('menuitemcheckbox', { name: 'Your turn' }).click();
  await expect(hubRows(window)).toHaveCount(1);
  await window.keyboard.press('Escape');
  await window.getByRole('button', { name: 'Filters, 1 on', exact: true }).click();
  await window.getByRole('menuitem', { name: 'Clear filters' }).click();
  await expect(hubRows(window)).toHaveCount(4);
  // The state filter stays while the window shows something else.
  await openPlan(window, 'Saved payment methods');
  // On a plan, the title bar's search finds the documents of its project too.
  await titleBar(window).getByRole('button', { name: 'Search', exact: true }).click();
  await input.fill('payments-cons');
  await expect(popup.getByRole('option').first()).toContainText('payments-constraints.md');
  await expect(popup.getByRole('group', { name: 'Documents' })).toBeVisible();
  await input.press('Escape');
  await window.keyboard.press('Alt+ArrowLeft');
  await expect(state.getByRole('radio', { name: /^All/ })).toHaveAttribute('aria-checked', 'true');
});

test("a plan opens from the hub with its summary and its side column, and with its request folded; its project leads to the project's plans", async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  const work = path.join(home.folder, 'active/0001-saved-payment-methods');
  const summary = 'Customers save a card at checkout and pay with it next time. The gateway work is under way.';
  writeFileSync(path.join(work, 'plan.md'), readFileSync(path.join(work, 'plan.md'), 'utf8').replace('title: Saved payment methods\n', 'title: Saved payment methods\nsummary: "' + summary + '"\n'));
  // The first two steps settled the design.
  let planning = 0;
  writeFileSync(path.join(work, 'ledger.md'), readFileSync(path.join(work, 'ledger.md'), 'utf8').replace(/    status: done\n/g, match => planning++ < 2 ? match + '    phase: planning\n' : match));
  const plan = path.join(home.folder, 'active/0002-order-fulfilment-model/plan.md');
  writeFileSync(plan, readFileSync(plan, 'utf8').replace('## Problem', '## Request (Jacob, 2026-09-07)\n\n> Model how an order is fulfilled before we build it.\n\n### Later\n\nAnd split shipments too.\n\n## Problem\n\nAs [asked later](#later).'));
  launched = await launchProject(home);
  const { window } = launched;
  // The hub shows the summary in a card once the pointer rests on the title, and the steps done with the planning ones in their colour.
  const row = hubRows(window, 'Saved payment methods');
  await row.locator('.hub-row-name').hover();
  await expect(window.locator('.env-hover-card')).toContainText(summary);
  await expect(row.locator('.hub-row-steps')).toHaveText('2 of 7');
  await expect(row.locator('.step-bar-planning-done')).toHaveCount(1);
  await openPlan(window, 'Saved payment methods');
  await expect(window.locator('.work-page .env-page-header-description')).toHaveText(summary);
  await expect(window.locator('.reader .prose')).toContainText('Current checkout');
  // One list of steps: the planning steps in a colour of their own, and named so.
  const steps = window.locator('.plan-aside .ledger-step');
  await expect(steps.nth(0).locator('.step-icon')).toHaveAttribute('aria-label', 'Planning step, done');
  // Its hint (envUI's tooltip, not a native title) names it too.
  await steps.nth(0).hover();
  await expect(window.locator('.env-tooltip')).toHaveText(/^Planning step: .+, done$/);
  await window.mouse.move(0, 0);
  await expect(window.locator('.env-tooltip')).toHaveCount(0);
  await expect(steps.nth(2).locator('.step-icon')).toHaveAttribute('aria-label', 'In progress');
  const colour = (index: number) => steps.nth(index).locator('.step-icon').evaluate(element => getComputedStyle(element).color);
  expect(await colour(0)).not.toBe(await colour(2));
  await expect(window.locator('.plan-aside .step-bar-planning-done')).toHaveCount(1);
  // The side column keeps progress and dates; the statistics are at the page's end.
  await expect(window.locator('.plan-aside .ledger-progress-summary')).toHaveText('2 of 7 steps done · 5 left');
  await expect(window.locator('.plan-aside .ledger-step')).toHaveCount(7);
  await expect(window.locator('.window-page .breadcrumb')).toHaveText(/^Plans.*Northwind.*#0001-1$/);
  await expect(trailEnd(window)).toHaveText('#0001-1');
  // The work it continues opens its ledger, not as a step, and leads to that plan, whose status line and hub row say where it continues.
  const handoff = window.locator('.plan-aside .ledger-steps > .ledger-handoff');
  await expect(handoff).toHaveText('Continues #0004-1 · Inventory reservations at checkout');
  await expect(window.locator('.plan-aside .ledger-steps > li').first()).toHaveClass(/ledger-handoff/);
  await handoff.getByRole('link').click();
  await expect(window.locator('.work-page h1')).toHaveText('Inventory reservations at checkout');
  await expect(window.locator('.work-status')).toContainText('continued in #0001-1');
  await expect(window.locator('.plan-aside .ledger-handoff')).toHaveText('Continued in #0001-1 · Saved payment methods');
  await window.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
  // A diagram opens from its link in the plan; Back returns to the plan.
  await window.locator('.prose .diagram-link').first().click();
  await expect(window.locator('.diagrams .coord-panel').first()).toBeVisible();
  await expect(window.locator('.diagrams .diagram-title')).toHaveCount(1);
  await window.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
  // The trail's project leads to the hub filtered to the project, which Back leaves again.
  await window.locator('.window-page .breadcrumb').getByRole('button', { name: 'Northwind' }).click();
  await expectHub(window, 'Northwind');
  await expect(projectButton(window, 'Northwind')).toBeVisible();
  await window.keyboard.press('Alt+ArrowLeft');
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');

  // A plan's request shows folded, its heading one press from opening it.
  await goHome(window);
  await openPlan(window, 'Order fulfilment model');
  const toggle = window.locator('.prose').getByRole('button', { name: 'Request (Jacob, 2026-09-07)' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(window.locator('.prose').getByText('Model how an order is fulfilled')).toBeHidden();
  await expect(window.locator('.prose').getByText('And split shipments too.')).toBeHidden();
  // Everything else shows as before.
  await expect(window.locator('.prose h2', { hasText: 'Problem' })).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(window.locator('.prose').getByText('Model how an order is fulfilled')).toBeVisible();
  await expect(window.locator('.prose').getByText('And split shipments too.')).toBeVisible();
  // It stays open while the plan changes on disk.
  writeFileSync(plan, readFileSync(plan, 'utf8') + '\n## Added meanwhile\n\nA new section.\n');
  await expect(window.locator('.prose h2', { hasText: 'Added meanwhile' })).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(window.locator('.prose').getByText('And split shipments too.')).toBeVisible();
  await toggle.click();
  await expect(window.locator('.prose').getByText('Model how an order is fulfilled')).toBeHidden();
  // A link to a heading inside the folded request opens it there.
  await window.locator('.prose').getByRole('link', { name: 'asked later' }).click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(window.locator('.prose').getByText('And split shipments too.')).toBeInViewport();
});

test('a window shows one place at a time, and shows it again at the next start', async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  addProject(home.dataDirectory, 'harbor', 'Harbor');
  launched = await launch({ dataDirectory: home.dataDirectory });
  let { window } = launched;
  await filterHub(window, 'Harbor');
  await openPlan(window, 'Saved payment methods');
  await expect(window.locator('.window-page .breadcrumb')).toContainText('Harbor');
  await window.waitForTimeout(600);
  await close(launched);

  launched = await launch({ dataDirectory: home.dataDirectory });
  window = launched.window;
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
  await expect(window.locator('.window-page .breadcrumb')).toContainText('Harbor');
  await expect(trailEnd(window)).toHaveText('#0001-1');
  await showFiles(window);
});

test("the plan's files are beside its pages with the plan's own folder, open a file on the page, and take the keyboard with Ctrl+Shift+E", async () => {
  launched = await launchProject();
  const { window } = launched;
  const sidebar = filesSidebar(window);
  // Not on the hub.
  await expect(sidebar).toHaveCount(0);
  await openPlan(window, 'Saved payment methods');
  // Closed until asked for: the title bar's toggle opens them, and the window remembers it.
  await expect(sidebar).toHaveCount(0);
  const files = await showFiles(window);
  await expect(sidebar.getByRole('heading', { name: 'Files' })).toBeVisible();
  // Only the plan's folder: its plan (marked, it is shown), ledger, context, diagrams and evidence, never its .coord folder or another plan.
  await expect(files.locator(row('f:active/0001-saved-payment-methods/plan.md'))).toHaveAttribute('aria-selected', 'true');
  await expect(files.locator('[role="treeitem"]', { hasText: '.coord' })).toHaveCount(0);
  await expect(files.locator('[role="treeitem"][data-id^="d:active/0002-"]')).toHaveCount(0);
  // Its end edge resizes it, and the width stays as the window shows another plan.
  const narrow = (await sidebar.boundingBox())!.width;
  const edge = (await sidebar.getByRole('separator', { name: 'Resize files' }).boundingBox())!;
  await window.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await window.mouse.down();
  await window.mouse.move(edge.x + edge.width / 2 + 80, edge.y + edge.height / 2, { steps: 5 });
  await window.mouse.up();
  const wide = (await sidebar.boundingBox())!.width;
  expect(wide).toBeGreaterThan(narrow + 60);
  await goHome(window);
  await openPlan(window, 'Customer order notifications');
  await expect.poll(async () => (await filesSidebar(window).boundingBox())?.width).toBe(wide);
  await goHome(window);
  await openPlan(window, 'Saved payment methods');
  // Ctrl+Shift+E brings the keyboard to the tree.
  await window.keyboard.press('Control+Shift+E');
  await expect(files.getByRole('tree')).toBeFocused();
  // A folder opens in place; a diagram file opens as a diagram, any other file on the page; the sidebar stays.
  await files.locator(row('d:active/0001-saved-payment-methods/diagrams')).click();
  // A diagram's layers are under its first file, with a tag each.
  await expect(files.locator(row('f:active/0001-saved-payment-methods/diagrams/checkout-proposal.puml'))).toHaveCount(0);
  // Opening the diagram opens its layers.
  await files.locator(row('f:active/0001-saved-payment-methods/diagrams/checkout-capture.puml')).click();
  await expect(files.locator(row('f:active/0001-saved-payment-methods/diagrams/checkout-proposal.puml'))).toContainText('Proposal');
  await files.locator(row('f:active/0001-saved-payment-methods/diagrams/checkout-proposal.puml')).click();
  await expect(window.locator('.diagrams .diagram-title')).toHaveText('Checkout · proposed payment methods');
  await expect(sidebar).toBeVisible();
  await files.locator(row('f:active/0001-saved-payment-methods/CONTEXT.md')).click();
  await expect(files.locator(row('f:active/0001-saved-payment-methods/CONTEXT.md'))).toHaveAttribute('aria-selected', 'true');
  // The file is on the page as the plan is: under its plan's breadcrumb (Plans, project, plan), not a crumb of its own, its name below its title, with Show in folder beside it.
  await expect(window.locator('.window-page .breadcrumb')).toHaveText(/^Plans.*Northwind.*#0001-1$/);
  await expect(window.locator('.file-page .file-name')).toHaveText('CONTEXT.md');
  await expect(window.locator('.file-page').getByRole('button', { name: 'Show in folder' })).toBeVisible();
  await expect(window.locator('.file-page .reader .prose')).toBeVisible();
  await expect(window.locator('.reader-toolbar')).toHaveCount(0);
  // plan.md opens as the plan itself, not as a file.
  await files.locator(row('f:active/0001-saved-payment-methods/plan.md')).click();
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
  await expect(window.locator('.file-page')).toHaveCount(0);
  // The hub has none.
  await goHome(window);
  await expect(sidebar).toHaveCount(0);
});

test("the hub's project menu makes a project from a name and a folder, gives a project folders and takes them away, and renames, archives and restores projects", async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  const workspace = temporaryDirectory('coord-e2e-workspace-');
  homes.push(workspace);
  launched = await launch({ dataDirectory: home.dataDirectory });
  const { window } = launched;
  await expectHub(window);
  await expectProjects(window, ['Northwind']);
  // A project: its name, with its open plans and when it changed.
  await expect((await openProjectMenu(window)).getByRole('group', { name: 'Projects' }).getByRole('menuitem', { name: 'Northwind', exact: true })).toContainText('open plan');
  await closeMenus(window);
  // Its planning folder and folders are in its Folders….
  const details = await projectDetails(window, 'Northwind');
  await expect(details).toContainText(home.folder);
  await expect(details).toContainText('None: agents find the project only in its planning folder');
  // Folders, added (chosen in the system's folder dialog, never typed) and removed there: each change goes into its planning.json.
  const workspaces = () => JSON.parse(readFileSync(path.join(home.folder, 'planning.json'), 'utf8')).folders;
  const [first, second] = [temporaryDirectory('coord-e2e-workspace-'), temporaryDirectory('coord-e2e-workspace-')];
  homes.push(first, second);
  const choose = (chosen: string | null) => launched!.app.evaluate(({ dialog }, target) => {
    dialog.showOpenDialog = (async () => ({ canceled: !target, filePaths: target ? [target] : [] })) as unknown as typeof dialog.showOpenDialog;
  }, chosen);
  const folders = details.getByRole('list', { name: 'Folders' }).getByRole('listitem');
  const add = async (added: string) => {
    await choose(added);
    await details.getByRole('button', { name: 'Add folder…' }).click();
    await expect(folders.last()).toHaveText(added);
  };
  await add(first);
  await add(second);
  await expect(folders).toHaveText([first, second]);
  expect(workspaces()).toEqual([first, second]);
  // Removing one waits for the change before the next.
  await details.getByRole('button', { name: 'Remove ' + first }).click();
  await expect(folders).toHaveText([second]);
  expect(workspaces()).toEqual([second]);
  await details.getByRole('button', { name: 'Remove ' + second }).click();
  await expect(folders).toHaveCount(0);
  expect(workspaces()).toEqual([]);
  // Cancelling the folder dialog adds nothing.
  await choose(null);
  await details.getByRole('button', { name: 'Add folder…' }).click();
  await expect(details.getByRole('button', { name: 'Add folder…' })).toBeEnabled();
  await expect(folders).toHaveCount(0);
  await window.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  await (await openProjectMenu(window)).getByRole('menuitem', { name: 'New Project…', exact: true }).click();
  const dialog = window.getByRole('dialog', { name: 'Create project' });
  await expect(dialog.getByRole('textbox', { name: 'Folder' })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Create project' })).toBeDisabled();
  // Chosen with no name yet, the folder names the project, until a name is typed; it can be removed and chosen again.
  await choose(workspace);
  await dialog.getByRole('button', { name: 'Add folder', exact: true }).click();
  await expect(dialog.getByLabel('Project name')).toHaveValue(path.basename(workspace));
  await expect(dialog.locator('.folder-list-path')).toHaveText(workspace);
  await dialog.getByLabel('Project name').fill('Harbor');
  await dialog.getByRole('button', { name: 'Remove ' + path.basename(workspace) }).click();
  // A named project may cover no folders.
  await expect(dialog.getByRole('button', { name: 'Create project' })).toBeEnabled();
  await dialog.getByRole('button', { name: 'Add folder', exact: true }).click();
  await expect(dialog.getByLabel('Project name')).toHaveValue('Harbor');
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(dialog).toHaveCount(0);
  const folder = path.join(home.dataDirectory, 'planning', 'harbor');
  const registry = JSON.parse(readFileSync(path.join(folder, 'planning.json'), 'utf8'));
  expect([registry.schema_version, registry.name, registry.folders, 'repositories' in registry]).toEqual([3, 'Harbor', [workspace], false]);
  expect(existsSync(path.join(folder, '.git')) && existsSync(path.join(folder, 'AGENTS.md'))).toBe(true);
  await expectProjects(window, ['Northwind', 'Harbor']);
  // Rename: the name goes into its planning.json.
  await projectAction(window, 'Harbor', 'Rename…');
  await window.getByRole('dialog', { name: 'Rename project' }).getByLabel('Name').fill('Harbor platform');
  await window.getByRole('dialog', { name: 'Rename project' }).getByRole('button', { name: 'Rename' }).click();
  await expectHub(window, 'Harbor platform');
  await expectProjects(window, ['Northwind', 'Harbor platform']);
  expect(JSON.parse(readFileSync(path.join(folder, 'planning.json'), 'utf8')).name).toBe('Harbor platform');
  // There is no delete, and no hiding.
  await openProjectMenu(window);
  await expect(window.getByRole('menuitem', { name: /^(Hide|Show)$|Delete/ })).toHaveCount(0);
  await closeMenus(window);
  // Archived, a project leaves the projects to choose for the archived ones, and its plans leave the
  // hub, which shows every project's.
  await expectArchived(window, []);
  await projectAction(window, 'Northwind', 'Archive');
  await expectHub(window);
  await expectProjects(window, ['Harbor platform']);
  await expectArchived(window, ['Northwind']);
  await expect(hubRows(window, 'Saved payment methods')).toHaveCount(0);
  await restoreProject(window, 'Northwind');
  await expectProjects(window, ['Northwind', 'Harbor platform']);
  await expect(hubRows(window, 'Saved payment methods')).toHaveCount(1);
  // A project chosen in the menu shows its plans; the window opens there next time, and on the hub
  // once it has gone back to the hub, a project made since the window opened included.
  await filterHub(window, 'Harbor platform');
  await goHome(window);
  await window.waitForTimeout(600);
  await close(launched);
  launched = await launch({ dataDirectory: home.dataDirectory });
  await expectHub(launched.window);
});

test('one row at the top: the logo, back and forward, Plans and Settings, the computer, search in the middle, record health and the Files toggle', async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  addProject(home.dataDirectory, 'harbor', 'Harbor');
  launched = await launch({ dataDirectory: home.dataDirectory });
  const { window, app } = launched;
  await expect(hubRows(window)).toHaveCount(6);
  const bar = titleBar(window);
  await expect(bar.getByRole('menubar')).toHaveCount(0);
  await expect(bar.getByRole('button', { name: 'Theme' })).toHaveCount(0);
  await openPlan(window, 'Customer order notifications');
  const left = async (name: string) => (await bar.getByRole('button', { name, exact: true }).boundingBox())!.x;
  const order = [await left('Back'), await left('Forward'), await left('Plans'), await left('Settings'), (await bar.getByRole('button', { name: /^Computer:/ }).boundingBox())!.x, await left('Search'), await left('Files')];
  expect(order).toEqual([...order].sort((a, b) => a - b));
  const regions = await window.evaluate(() => {
    const region = (element: Element | null) => element ? getComputedStyle(element).getPropertyValue('-webkit-app-region') : null;
    return { bar: region(document.querySelector('.window-title-bar')), search: region(document.querySelector('.search-button')) };
  });
  expect(regions).toEqual({ bar: 'drag', search: 'no-drag' });
  // The plan's Files sidebar, opened from its toggle, is below the title bar, never over a part of the window that drags it, at any width.
  await showFiles(window);
  for (const width of [1440, 900]) {
    await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setContentSize(size, 800), width);
    const sidebar = (await filesSidebar(window).boundingBox())!, top = (await bar.boundingBox())!;
    expect(sidebar.y, String(width)).toBeGreaterThanOrEqual(top.y + top.height);
  }

  // Plans goes to every plan, marked while it shows.
  await titleButton(window, 'Plans').click();
  await expectHub(window);
  await expect(titleButton(window, 'Plans')).toHaveAttribute('aria-current', 'page');
  // Settings opens a dialog over the hub at General, with the theme; Escape closes it, and the hub
  // is still there. Remote access… opens it at Remote access.
  const settings = window.getByRole('dialog', { name: 'Settings' });
  await titleButton(window, 'Settings').click();
  const settingsTab = settings.getByRole('navigation', { name: 'Settings' }).locator('[aria-current="page"]');
  await expect(settingsTab).toHaveText('Appearance');
  await expect(settings.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'true');
  await window.keyboard.press('Escape');
  await expect(settings).toHaveCount(0);
  await expectHub(window);
  await bar.getByRole('button', { name: /^Computer:/ }).click();
  const computerMenu = window.getByRole('menu', { name: /^Computer/ });
  await expect(computerMenu.getByRole('menuitem')).toHaveText([/This computer/, 'Remote access…']);
  await computerMenu.getByRole('menuitem', { name: 'Remote access…' }).click();
  await expect(settingsTab).toHaveText('Remote access');
  await expect(settings.getByRole('heading', { name: 'Allow connections' })).toBeVisible();
  await expect(computerMenu).toHaveCount(0);
  await settings.getByRole('button', { name: 'Close settings' }).click();
  await expect(settings).toHaveCount(0);
  // The search finds a setting by the words people look for it by, and opens Settings at its page.
  await window.keyboard.press('Control+K');
  await searchPopup(window).getByRole('combobox').fill('pair a device');
  await expect(searchPopup(window).getByRole('option').first()).toContainText('Pair a device…');
  await searchPopup(window).getByRole('combobox').press('Enter');
  await expect(settingsTab).toHaveText('Remote access');
  await window.keyboard.press('Escape');
  await expectHub(window);
  // Main's application menu keeps the shortcuts (and is the menu bar on macOS), with Plans and Statistics in View.
  // Search shows Ctrl+K; its Ctrl+P alias is an item of its own, hidden from the menu.
  const items = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.map(entry => [entry.label, entry.submenu!.items.filter(item => item.type !== 'separator').map(item => item.accelerator ? item.label + ' ' + item.accelerator : item.label || item.role)]));
  // Electron gives the roles the system's own shortcuts: Exit and Redo differ on Windows.
  const windows = process.platform === 'win32';
  // A development build (COORD_E2E_UNPACKAGED) adds the developer's tools to View.
  const devTools = process.env.COORD_E2E_UNPACKAGED === '1' ? ['Reload CmdOrCtrl+R', 'Toggle Developer Tools Ctrl+Shift+I'] : [];
  expect(items).toEqual([
    ['&File', ['New &Window CmdOrCtrl+Shift+N', 'New &Project…', '&Settings… CmdOrCtrl+,', 'Close Win&dow CmdOrCtrl+Shift+W', windows ? 'E&xit' : 'E&xit CommandOrControl+Q']],
    ['&Edit', ['Undo CommandOrControl+Z', windows ? 'Redo Control+Y' : 'Redo Shift+CommandOrControl+Z', 'Cut CommandOrControl+X', 'Copy CommandOrControl+C', 'Paste CommandOrControl+V', 'Select All CommandOrControl+A']],
    ['&View', ['&Back Alt+Left', '&Forward Alt+Right', '&Plans', 'S&tatistics', '&Search… CmdOrCtrl+K', 'Search… CmdOrCtrl+P', 'F&iles CmdOrCtrl+Shift+E', 'Zoom &In CmdOrCtrl+Plus', 'Zoom &Out CmdOrCtrl+-', '&Actual Size CmdOrCtrl+0', 'Toggle Full Screen F11', ...devTools]],
    ['&Help', ['Open &Logs', '&About Coord']],
  ]);
  await applicationMenu(app, '&File', 'New &Project…');
  await expect(window.getByRole('dialog', { name: 'Create project' })).toBeVisible();
  await window.keyboard.press('Escape');
  // The shortcuts: zoom (Ctrl+= without Shift too), search, the plan's files taking the keyboard, back and forward.
  const zoomLevel = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomLevel());
  await window.keyboard.press('Control+Equal');
  await expect.poll(zoomLevel).toBeGreaterThan(0);
  // (The application menu takes Ctrl+0, which keys sent to the page don't reach.)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomLevel(0));
  // Ctrl and the wheel zoom as in a browser, up in and down out. (The wheel goes in as the system's
  // does: Playwright's own reaches the page alone.)
  const ctrlWheel = (deltaY: number) => app.evaluate(({ BrowserWindow }, deltaY) => BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'mouseWheel', x: 200, y: 200, deltaY, wheelTicksY: Math.sign(deltaY), canScroll: true, modifiers: ['control'] }), deltaY);
  await ctrlWheel(120);
  await expect.poll(zoomLevel).toBeGreaterThan(0);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomLevel(0));
  await ctrlWheel(-120);
  await expect.poll(zoomLevel).toBeLessThan(0);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomLevel(0));
  await window.keyboard.press('Control+P');
  await expect(searchPopup(window)).toBeVisible();
  await window.keyboard.press('Escape');
  await openPlan(window, 'Saved payment methods');
  await showFiles(window);
  await window.keyboard.press('Control+Shift+E');
  await expect(filesSidebar(window).getByRole('tree')).toBeFocused();
  await window.keyboard.press('Alt+ArrowLeft');
  await expectHub(window);
  // Edit's keys act on the focused field.
  await window.keyboard.press('Control+P');
  const input = searchPopup(window).getByRole('combobox');
  await input.fill('fulfil');
  await input.selectText();
  await window.keyboard.press('Control+C');
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('fulfil');
  await window.keyboard.press('Escape');
  // Statistics and Plans come from the application menu too.
  await applicationMenu(app, '&View', 'S&tatistics');
  await expect(window.getByRole('heading', { level: 1, name: 'Statistics', exact: true })).toBeVisible();
  await applicationMenu(app, '&View', '&Plans');
  await expectHub(window);
});

test("the search shows the host's results grouped by kind with their project, work item and snippet, opens them, and shows nothing stale", async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  addProject(home.dataDirectory, 'harbor', 'Harbor');
  launched = await launch({ dataDirectory: home.dataDirectory });
  const { window, app } = launched;
  await expect(hubRows(window).first()).toBeVisible();
  const listed = await listedProjects(window);
  const projectIdOf = (name: string) => listed.find(project => project.name === name)!.id;
  const northwind = projectIdOf('Northwind'), harbor = projectIdOf('Harbor');
  const result = (change: Record<string, unknown>) => ({ kind: 'plan', title: '', snippet: null, projectId: northwind, projectName: 'Northwind', work: null, path: null, anchor: null, element: null, ...change });
  const results = [
    result({ kind: 'element', title: 'Shipment', work: 'work-0002', path: 'active/0002-order-fulfilment-model/diagrams/fulfilment.puml', element: 'Shipment' }),
    result({ kind: 'heading', title: 'Current checkout', snippet: 'card details are typed in again on every order', work: 'work-0001', path: 'active/0001-saved-payment-methods/plan.md', anchor: 'current-checkout' }),
    result({ kind: 'document', title: 'Payments constraints', snippet: 'tokens only, never card numbers', path: 'notes/shop/payments-constraints.md' }),
    result({ kind: 'step', title: 'Wire placeOrderWithSavedMethod into checkout', work: 'work-0001', path: 'active/0001-saved-payment-methods/plan.md' }),
    result({ kind: 'project', title: 'Harbor', projectId: harbor, projectName: 'Harbor' }),
  ];
  // The host's search, stubbed: these results for any query, the queries asked and answered noted. A
  // query with "slow" in it answers late with a plan; one starting with "saved" a little late.
  await app.evaluate(({ ipcMain }, stubbed) => {
    const noted = { asked: [] as string[], answered: [] as string[] };
    (globalThis as { noted?: typeof noted }).noted = noted;
    ipcMain.removeHandler('search:query');
    ipcMain.handle('search:query', async (_event, query: string) => {
      noted.asked.push(query);
      const late = query.includes('slow') ? 1500 : query.startsWith('saved') ? 1000 : 0;
      if (late) await new Promise(resolve => setTimeout(resolve, late));
      noted.answered.push(query);
      return { ok: true, value: query.includes('slow') ? [{ ...stubbed[0], kind: 'plan', title: 'Stale answer', work: 'work-0002', path: null, element: null }] : stubbed };
    });
  }, results);
  const noted = () => app.evaluate(() => (globalThis as { noted?: { asked: string[]; answered: string[] } }).noted!);
  const asked = async () => (await noted()).asked;
  const palette = searchPopup(window);
  const input = palette.getByRole('combobox');
  const choose = async (title: string) => {
    await window.keyboard.press('Control+P');
    await input.fill('qqq');
    await palette.getByRole('option', { name: new RegExp('^' + title) }).click();
  };

  // Typing asks once it pauses; the results come grouped by kind, each with its project, work item and snippet.
  await window.keyboard.press('Control+P');
  await input.pressSequentially('qqq');
  await expect(palette.getByRole('option')).toHaveCount(5);
  await expect.poll(asked).toEqual(['qqq']);
  for (const group of ['Elements', 'Headings', 'Documents', 'Steps', 'Projects']) await expect(palette.getByRole('group', { name: group })).toHaveCount(1);
  const heading = palette.getByRole('option', { name: /^Current checkout/ });
  await expect(heading).toContainText('Northwind · #0001-1 Saved payment methods');
  await expect(heading).toContainText('card details are typed in again on every order');
  // The keyboard moves through them.
  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
  await expect(window.locator('.prose h2', { hasText: 'Current checkout' })).toBeInViewport();

  // A diagram's element, a plan at a step (pointed out in its progress) and a project.
  await choose('Shipment');
  await expect(window.locator('.diagrams .diagram-title')).toHaveText('Fulfilment · conceptual model');
  // The element is selected.
  await expect(window.locator('.diagrams .node[data-name="Shipment"]').first()).toHaveAttribute('aria-pressed', 'true');
  await choose('Wire placeOrderWithSavedMethod into checkout');
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
  const step = window.locator('.plan-aside .ledger-step[data-found]');
  await expect(step).toHaveText('Wire placeOrderWithSavedMethod into checkout');
  await expect(step).toBeInViewport();
  await expect(step).toHaveCount(0, { timeout: 5000 });
  await choose('Harbor');
  await expectHub(window, 'Harbor');

  // The host's results come below those shown: the result highlighted meanwhile is the one Enter opens.
  await window.keyboard.press('Control+P');
  await input.fill('saved payment');
  await expect(palette.getByRole('option')).toHaveCount(2);
  await input.press('ArrowDown');
  await expect(palette.getByRole('option').nth(1)).toHaveAttribute('data-highlighted', '');
  await expect(palette.getByRole('option')).toHaveCount(7);
  await expect(palette.getByRole('option').nth(1)).toHaveAttribute('data-highlighted', '');
  await input.press('Enter');
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
  await expect(window.locator('.window-page .breadcrumb')).toContainText('Harbor');

  // An answer to an earlier query that comes after a later one's is not shown.
  await window.keyboard.press('Control+P');
  await input.fill('qqq slow');
  await expect.poll(asked).toContain('qqq slow');
  await input.fill('qqq fast');
  await expect(palette.getByRole('option')).toHaveCount(5);
  await expect.poll(async () => (await noted()).answered.slice(-2), { timeout: 5000 }).toEqual(['qqq fast', 'qqq slow']);
  await window.waitForTimeout(300);
  await expect(palette.getByRole('option', { name: /^Stale answer/ })).toHaveCount(0);
  await expect(palette.getByRole('option')).toHaveCount(5);
  await input.press('Escape');
});

test('the side column of a plan stays in view as the page scrolls: taller than the window, it scrolls with the page until its end shows, with no scrollbar of its own', async () => {
  launched = await launchProject();
  const { window, app } = launched;
  await app.evaluate(({ BrowserWindow }) => { const win = BrowserWindow.getAllWindows()[0]; win.unmaximize(); win.setContentSize(1400, 460); });
  await openPlan(window, 'Saved payment methods');
  const aside = window.locator('.plan-side');
  // A long ledger beside a longer plan: the column taller than the window, as one of many parts' steps
  // is, and the plan longer still, so the page goes on past the column's end (the statistics come after both).
  await aside.evaluate(element => {
    const add = (into: Element, rem: number) => { const block = document.createElement('div'); block.style.blockSize = rem + 'rem'; into.append(block); };
    add(element.querySelector('.plan-aside')!, 40);
    add(document.querySelector('.work-main')!, 160);
  });
  const height = () => window.evaluate(() => innerHeight);
  await expect.poll(async () => (await aside.boundingBox())!.height > await height()).toBe(true);
  // It never scrolls inside itself.
  expect(await aside.evaluate(element => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
  // Down the page it comes along until its end shows, then stays at the window's foot.
  await window.locator('.work-main').hover();
  for (let index = 0; index < 6; index++) await window.mouse.wheel(0, 400);
  await settledScroll(window);
  const end = async () => { const box = (await aside.boundingBox())!; return box.y + box.height; };
  const foot = await end();
  expect(foot).toBeLessThanOrEqual(await height() + 1);
  expect(foot).toBeGreaterThan(await height() - 80);
  await window.mouse.wheel(0, 300);
  await settledScroll(window);
  expect(Math.abs(await end() - foot)).toBeLessThan(2);
  // Back up, it comes along again, its start coming back into view.
  const before = (await aside.boundingBox())!.y;
  await window.mouse.wheel(0, -150);
  await settledScroll(window);
  expect((await aside.boundingBox())!.y).toBeGreaterThan(before + 100);
});

test('a work item of several parts is one entry on the hub, a row for the whole and its parts under it, in every project one of them is in', async () => {
  const home = projectHome();
  homes.push(home.dataDirectory);
  addProject(home.dataDirectory, 'harbor', 'Harbor');
  // Northwind's Saved payment methods gets two more parts: work that existed joins it and takes its number.
  // The second part is in Harbor alone, the third in both projects.
  await updateWork(home.folder, 'work-0002', { partOf: 'work-0001' });
  await updateWork(home.folder, 'work-0003', { partOf: 'work-0001' });
  await updateWork(home.folder, 'work-0001-2', { projects: ['harbor'] });
  await updateWork(home.folder, 'work-0001-3', { projects: ['northwind', 'harbor'] });
  // Its former ID still names the second part.
  await setState(home.folder, 'work-0002', { kind: 'your_turn', note: 'Try the picker' });
  launched = await launch({ dataDirectory: home.dataDirectory });
  const { window } = launched;
  await expectHub(window);
  // The work item once: a row for the whole, then every part in its number's order, each with its ID and, where they are not the whole's, its projects.
  const group = window.locator('.hub-entry-group');
  await expect(group.locator('.hub-row-link')).toHaveText(['Saved payment methods', 'Saved payment methods', 'Order fulfilment model', 'Customer order notifications']);
  await expect(group.locator('.hub-row-index')).toHaveText(['1', '2', '3']);
  await expect(group.locator('.hub-row-number')).toHaveText(['#0001', '#0001-1', '#0001-2', '#0001-3']);
  await expect(group.locator('.hub-row-part').nth(1).locator('.hub-row-project-name')).toHaveText('Harbor');
  // Northwind's parts are not listed on their own as well: only Harbor's own plan of that name is.
  await expect(window.locator('.hub-entry:not(.hub-entry-group)').getByRole('link', { name: 'Order fulfilment model', exact: true })).toHaveCount(1);
  // Folded, the work item says what waits in it, and stays folded as the hub is left and shown again.
  const fold = group.getByRole('button', { name: 'Saved payment methods', exact: true });
  await fold.click();
  await expect(group.locator('.hub-row-part')).toHaveCount(0);
  await expect(group.locator('.hub-row-parts')).toHaveText('3 parts · 2 your turn');
  // Its number opens its first part; back on the hub it is folded still, and a click on its row, anywhere, unfolds it.
  await group.getByRole('link', { name: '#0001', exact: true }).click();
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
  // Opened as a whole, the breadcrumb ends at the work item's number.
  await expect(trailEnd(window)).toHaveText('#0001');
  await expect(window.locator('.window-page .breadcrumb')).toHaveText(/^Plans.*Northwind.*#0001$/);
  // One page for the work item: its side column has one Progress, a bar cut into its parts, then
  // every part's ledger, folding; the plan shows the parts whose ledgers are unfolded.
  await expect(window.locator('.parts-bar-part')).toHaveCount(3);
  await expect(window.locator('.part-ledger-name')).toHaveText(['1. Saved payment methods', '2. Order fulfilment model', '3. Customer order notifications']);
  const ledger = window.locator('details.part-ledger').nth(2);
  const third = window.locator('.work-part[data-part="3"]');
  const unfolded = await ledger.evaluate(element => (element as HTMLDetailsElement).open);
  await ledger.locator('summary').click();
  if (unfolded) await expect(third).toBeHidden();
  else await expect(third.locator('.work-part-heading')).toHaveText('Part 3 · Customer order notifications');
  await goHome(window);
  await expect(group.locator('.hub-row-part')).toHaveCount(0);
  await group.locator('.hub-row').first().click({ position: { x: 700, y: 20 } });
  await expect(group.locator('.hub-row-part')).toHaveCount(3);
  // Harbor's hub has the work item whole, as one of its parts is in Harbor; the part's plan names its project.
  await filterHub(window, 'Harbor');
  await expect(group.locator('.hub-row-link')).toHaveText(['Saved payment methods', 'Saved payment methods', 'Order fulfilment model', 'Customer order notifications']);
  await group.getByRole('link', { name: 'Order fulfilment model', exact: true }).click();
  await expect(window.locator('.work-status')).toContainText('in Harbor');
  await expect(trailEnd(window)).toHaveText('Part 2');
  // A part opens the work item's page at that part, unfolded.
  await expect(window.locator('.work-page h1')).toHaveText('Saved payment methods');
  await expect(window.locator('.work-part[data-part="2"] .work-part-body')).toBeVisible();
});
