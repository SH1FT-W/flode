// Step "actions": uses the editor like a user, on the gate's scratch flow, in each browser:
// select a card (HA's editor opens), duplicate, undo, redo, disable, tidy, minimap,
// find a card with ⌘K, move on by keyboard, the right-click menu, open a branch card, add a step through HA's own dialog, save (HA must store the
// added step), the runs view, the phone layout and the "What's new" sheet.
// The scratch flow is put back afterwards.

import fs from 'node:fs';
import path from 'node:path';
import {
  awaitEntities,
  ENGINES,
  gotoPanel,
  haLabel,
  inPanel,
  label,
  OUT_DIR,
  openBrowser,
  openFlow,
  REPO,
  readCards,
  report,
  rest,
  seededFlows,
  waitForPanel,
} from './lib.mjs';

const result = report('actions');
const template = seededFlows().find((flow) => flow.id.endsWith('scratch'));
if (!template) throw new Error('scratch flow not seeded');

/** Each browser edits its own copy, so the two never see each other's saves. */
async function scratchFor(engine) {
  const id = `${template.id}_${engine}`;
  const name = `${template.name} ${engine}`;
  const config = { ...template.config, id, alias: name };
  await rest('POST', `config/automation/config/${id}`, config);
  const flow = { id, name, config };
  if ((await awaitEntities([flow])).length > 0) throw new Error(`HA has no entity for ${name}`);
  return flow;
}

const slug = (text) => text.replace(/[^a-z0-9]+/gi, '-');

/**
 * Runs one check as one test of the step; a thrown error is its failure (with a
 * screenshot in .gate/shots). No second try: the checks build on each other.
 */
function step(where, name, fn, page) {
  return result.check(`${where}: ${name}`, async () => {
    try {
      await fn();
    } catch (error) {
      const shot = path.join(OUT_DIR, 'shots', `${slug(`${where}-${name}`)}.png`);
      fs.mkdirSync(path.dirname(shot), { recursive: true });
      await page?.screenshot({ path: shot }).catch(() => undefined);
      throw new Error(
        `${error.message.split('\n')[0]}${page ? ` (${path.relative(REPO, shot)})` : ''}`
      );
    }
  });
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const cardCount = async (page) => (await readCards(page)).length;

async function palette(page, key) {
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  const input = page.locator('flode-palette input');
  await input.waitFor({ timeout: 5000 });
  await input.fill(await label(page, key));
  await page.waitForTimeout(150);
  await input.press('Enter');
  await page.waitForTimeout(300);
}

/** Waits until the canvas stopped moving (fit/tidy animate the view). */
async function settled(page) {
  let last = '';
  for (let i = 0; i < 20; i++) {
    const now = JSON.stringify((await readCards(page)).map((card) => card.box));
    if (now === last) return;
    last = now;
    await page.waitForTimeout(150);
  }
}

/** Selects a card (a click on the selected card would unselect it). */
async function clickCard(page, card) {
  if ((await inPanel(page, (panel) => panel.selectedId)) === card.id) return;
  await settled(page);
  const box = (await readCards(page)).find((c) => c.id === card.id)?.box ?? card.box;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(400);
  const selected = await inPanel(page, (panel) => panel.selectedId);
  if (selected !== card.id) throw new Error(`clicking card ${card.id} selected ${selected}`);
}

async function run(engine) {
  const where = `${engine}`;
  const scratch = await scratchFor(engine);
  // HA creates the automation's entity a moment after saving it.
  await new Promise((resolve) => setTimeout(resolve, 2500));
  const { browser, page, errors } = await openBrowser(engine);
  try {
    await gotoPanel(page);
    await openFlow(page, scratch.name);
    const start = await readCards(page);
    const n = start.length;

    await step(
      where,
      'branch cards of "Choose"',
      async () => {
        expect(
          start.filter((card) => card.id.includes('::')).length >= 2,
          'the choose block shows no branch cards'
        );
      },
      page
    );

    await step(
      where,
      'select a card → HA editor in the sidebar',
      async () => {
        await clickCard(page, start[1]);
        const selected = await inPanel(page, (panel) => panel.selectedId);
        expect(selected === start[1].id, `selected ${selected}`);
        await page
          .locator('flode-inspector ha-automation-action-editor')
          .first()
          .waitFor({ timeout: 8000 });
      },
      page
    );

    await step(
      where,
      'duplicate / undo / redo / undo',
      async () => {
        await palette(page, 'duplicateCard');
        expect((await cardCount(page)) === n + 1, 'duplicate did not add a card');
        await page
          .getByRole('button', { name: await label(page, 'undo') })
          .first()
          .click();
        expect((await cardCount(page)) === n, 'undo did not remove the copy');
        await page
          .getByRole('button', { name: await label(page, 'redo') })
          .first()
          .click();
        expect((await cardCount(page)) === n + 1, 'redo did not bring the copy back');
        await page
          .getByRole('button', { name: await label(page, 'undo') })
          .first()
          .click();
        expect((await cardCount(page)) === n, 'second undo failed');
      },
      page
    );

    await step(
      where,
      'disable a card and undo',
      async () => {
        const card = (await readCards(page)).find((c) => c.id === start[1].id);
        await clickCard(page, card);
        expect((await inPanel(page, (panel) => panel.selectedId)) === card.id, 'card not selected');
        // Its shortcut (⌘E / Ctrl+E), with the focus on the canvas like after a click.
        await page.keyboard.press(process.platform === 'darwin' ? 'Meta+e' : 'Control+e');
        await page
          .locator(`[data-node-id="${card.id}"].off`)
          .waitFor({ timeout: 2000 })
          .catch(() => {
            throw new Error('card not shown as disabled');
          });
        await page
          .getByRole('button', { name: await label(page, 'undo') })
          .first()
          .click();
        await page.waitForTimeout(300);
        expect(
          (await page.locator(`[data-node-id="${start[1].id}"].off`).count()) === 0,
          'undo did not enable the card again'
        );
      },
      page
    );

    await step(
      where,
      'tidy up and minimap',
      async () => {
        await page
          .getByRole('button', { name: await label(page, 'tidy') })
          .first()
          .click();
        await page.waitForTimeout(500);
        const after = await readCards(page);
        expect(
          after.length === n,
          `tidy changed the cards: ${start.map((c) => c.title).join(', ')} → ${after.map((c) => c.title).join(', ')}`
        );
        await page
          .getByRole('button', { name: await label(page, 'minimap') })
          .first()
          .click();
        await page.locator('flode-canvas .minimap').first().waitFor({ timeout: 3000 });
        await page
          .getByRole('button', { name: await label(page, 'minimap') })
          .first()
          .click();
      },
      page
    );

    await step(
      where,
      '⌘K finds a card in a branch, arrow keys and Enter go on from it',
      async () => {
        await page.keyboard.press('Meta+k');
        await page.locator('flode-palette input').fill('ceiling');
        await page.locator('flode-palette .row').first().waitFor({ timeout: 5000 });
        await page.keyboard.press('Enter');
        const onCard = () =>
          inPanel(page, (panel) => panel.canvas.renderRoot.activeElement?.dataset.nodeId ?? null);
        await waitForPanel(page, (panel) =>
          panel.canvas.renderRoot.activeElement?.dataset.nodeId?.includes('::')
        );
        const found = await onCard();
        expect(found?.includes('::'), `the focus is on ${found}`);
        await page.keyboard.press('ArrowLeft');
        const left = await onCard();
        expect(left && left !== found, 'ArrowLeft stayed on the card');
        await page.keyboard.press('Enter');
        await waitForPanel(page, (panel) =>
          Boolean(panel.renderRoot.querySelector('flode-inspector')?.renderRoot.activeElement)
        );
        await page.keyboard.press('Escape');
        expect((await onCard()) === left, 'Esc did not go back to the card');
      },
      page
    );

    await step(
      where,
      'right-click menu by keyboard',
      async () => {
        await page.locator('flode-canvas .node').nth(1).click({ button: 'right' });
        const entry = () =>
          inPanel(page, (panel) => {
            const items = [...panel.renderRoot.querySelectorAll('ha-dropdown-item')];
            return items.indexOf(panel.renderRoot.activeElement);
          });
        await waitForPanel(
          page,
          (panel) => panel.renderRoot.activeElement?.localName === 'ha-dropdown-item'
        );
        const first = await entry();
        await page.keyboard.press('ArrowDown');
        expect((await entry()) === first + 1, 'ArrowDown did not reach the next entry');
        await page.keyboard.press('Escape');
        await waitForPanel(page, (panel) => panel.canvasMenu === null);
      },
      page
    );

    await step(
      where,
      'open a branch card → HA editor with its place',
      async () => {
        const branch = (await readCards(page)).find((card) => card.id.includes('::'));
        expect(branch, 'no branch card');
        await clickCard(page, branch);
        await page
          .locator('flode-inspector ha-automation-action-editor')
          .first()
          .waitFor({ timeout: 8000 });
      },
      page
    );

    await step(
      where,
      "add a step through HA's dialog and save",
      async () => {
        // The flow's last card: "+" there appends (on a card with a next step it would start a parallel branch).
        const lastId = await inPanel(page, (panel) => {
          const { nodes, edges } = panel.flow.graph;
          return nodes.find(
            (node) => node.type !== 'trigger' && !edges.some((edge) => edge.source === node.id)
          )?.id;
        });
        const last = (await readCards(page)).find((card) => card.id === lastId);
        expect(last, 'no last card');
        await page.mouse.move(last.box.x + 40, last.box.y + 40);
        await page.locator(`[data-node-id="${last.id}"] .add-next`).first().click();
        const dialog = page.locator('add-automation-element-dialog');
        // "Stop" is valid without any input (a new delay is empty until a time is set, like in HA).
        const stop = await haLabel(
          page,
          'ui.panel.config.automation.editor.actions.type.stop.label'
        );
        await dialog.locator('input').first().fill(stop);
        await dialog.getByText(stop, { exact: true }).first().click();
        await page.waitForTimeout(800);
        expect((await cardCount(page)) === n + 1, 'no card added');
        await page.getByRole('button', { name: await label(page, 'save'), exact: true }).click();
        await page.waitForTimeout(1500);
        const saved = await rest('GET', `config/automation/config/${scratch.id}`);
        expect(
          saved.actions?.at(-1) && 'stop' in saved.actions.at(-1),
          'HA did not store the added step at the end'
        );
      },
      page
    );

    await step(
      where,
      'runs view',
      async () => {
        await rest('POST', 'services/automation/trigger', {
          entity_id: (await inPanel(page, (panel) => panel.flow?.item?.entityId)) ?? '',
          skip_condition: true,
        });
        await page.waitForTimeout(1500);
        await palette(page, 'showRuns');
        await page.locator('flode-debug').first().waitFor({ timeout: 8000 });
      },
      page
    );

    for (const error of errors) result.fail(`${where}: ${error}`);
  } finally {
    await browser.close();
    await rest('DELETE', `config/automation/config/${scratch.id}`);
  }
}

async function phone(engine) {
  const where = `${engine} phone`;
  const { browser, page, errors } = await openBrowser(engine, {
    width: 390,
    height: 844,
    scale: 2,
  });
  try {
    await gotoPanel(page);
    await step(
      where,
      'open a flow on a phone',
      async () => {
        await openFlow(page, template.name);
        const cards = await readCards(page);
        expect(cards.length > 0, 'no cards');
        expect(
          cards.some((card) => card.box.x >= 0 && card.box.x < 390),
          'no card in view'
        );
      },
      page
    );
    for (const error of errors) result.fail(`${where}: ${error}`);
  } finally {
    await browser.close();
  }
}

/** #43: selecting an if block opens its "If" conditions in the sidebar (HA keeps them collapsed). */
async function ifConditions(engine) {
  const where = `${engine} if block`;
  const flow = seededFlows().find((f) => f.id.endsWith('if_blocks_with_templates'));
  if (!flow) throw new Error('if_blocks_with_templates not seeded');
  const { browser, page, errors } = await openBrowser(engine);
  try {
    await gotoPanel(page);
    await openFlow(page, flow.name);
    const ids = await inPanel(page, (panel) =>
      panel.flow.graph.nodes
        .filter((node) => 'if' in (node.data?._raw ?? node.data ?? {}))
        .map((node) => node.id)
    );
    for (const [index, id] of ids.entries()) {
      await step(
        where,
        `if block ${index + 1}: its "If" condition is open in the sidebar (#43)`,
        async () => {
          const card = (await readCards(page)).find((c) => c.id === id);
          expect(card, 'card not on the canvas');
          await clickCard(page, card);
          let open = [];
          for (const end = Date.now() + 8000; Date.now() < end; ) {
            open = await conditionRowsOpen(page, id);
            if (open.length > 0 && open.every(Boolean)) break;
            await page.waitForTimeout(200);
          }
          expect(open.length === 1, `${open.length} condition rows in the sidebar`);
          expect(open[0], 'the "If" condition is collapsed');
        },
        page
      );
    }
    if (ids.length !== 2) result.fail(`${where}: found ${ids.length} if blocks, expected 2`);
    for (const error of errors) result.fail(`${where}: ${error}`);
  } finally {
    await browser.close();
  }
}

/** #44: the steps of a loop stand in a frame named after the loop, apart from what follows it. */
async function loopFrames(engine) {
  const where = `${engine} loop frame`;
  const flow = seededFlows().find((f) => f.id.endsWith('repeat_for_each'));
  if (!flow) throw new Error('repeat_for_each not seeded');
  const { browser, page, errors } = await openBrowser(engine);
  try {
    await gotoPanel(page);
    await openFlow(page, flow.name);
    await step(
      where,
      'each loop has a frame, the for_each one names its list (#44)',
      async () => {
        const labels = await page.evaluate(() => {
          const find = (root, cls, found = []) => {
            for (const el of root.querySelectorAll('*')) {
              if (el.classList.contains(cls)) found.push(el);
              if (el.shadowRoot) find(el.shadowRoot, cls, found);
            }
            return found;
          };
          return {
            frames: find(document, 'loop-frame').length,
            labels: find(document, 'loop-label').map((el) => el.textContent.trim()),
          };
        });
        expect(labels.frames === 2, `${labels.frames} loop frames, expected 2`);
        expect(
          labels.labels.some((text) => text.includes("{{ ['kitchen', 'hall'] }}")),
          `no label names the list: ${JSON.stringify(labels.labels)}`
        );
      },
      page
    );
    for (const error of errors) result.fail(`${where}: ${error}`);
  } finally {
    await browser.close();
  }
}

/** For the inspector showing node `id`: whether each of HA's condition rows in it is expanded. */
function conditionRowsOpen(page, id) {
  return page.evaluate((nodeId) => {
    const find = (root, tag, found = []) => {
      for (const el of root.querySelectorAll('*')) {
        if (el.tagName === tag) found.push(el);
        if (el.shadowRoot) find(el.shadowRoot, tag, found);
      }
      return found;
    };
    const inspector = find(document, 'FLODE-INSPECTOR').find((el) => el.node?.id === nodeId);
    const rows = inspector?.shadowRoot
      ? find(inspector.shadowRoot, 'HA-AUTOMATION-CONDITION-ROW')
      : [];
    return rows.map(
      (row) => row.shadowRoot?.querySelector('ha-expansion-panel')?.expanded === true
    );
  }, id);
}

async function whatsNew(engine) {
  const where = `${engine} what's new`;
  // Someone who last saw an older version.
  const { browser, page, errors, version } = await openBrowser(engine, { seen: '0.0.1' });
  try {
    await gotoPanel(page);
    await step(
      where,
      `sheet shows ${version}`,
      async () => {
        await page.locator('flode-welcome').getByText(version).first().waitFor({ timeout: 8000 });
      },
      page
    );
    for (const error of errors) result.fail(`${where}: ${error}`);
  } finally {
    await browser.close();
  }
}

await Promise.all(
  ENGINES.flatMap((engine) => [
    run(engine),
    phone(engine),
    ifConditions(engine),
    loopFrames(engine),
    whatsNew(engine),
  ])
);
result.finish();
