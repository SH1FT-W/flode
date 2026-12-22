// Step "cards": opens every seeded automation in each browser like a user and
// checks what the canvas shows, with FLODE's card text and with HA's.
//   - no console or page errors while opening
//   - FLODE read the whole automation (no "parts not recognised" warning; a flow with a
//     step FLODE keeps verbatim warns on purpose and is listed in known.json with the reason)
//   - every card has a title, none shows a code leftover ("undefined", "[object Object]", HA's describe error)
//   - with "Card text like Home Assistant", HA's text arrives and no card is left empty
//   - the card text switch tells screen readers whether it is on (aria-pressed on HA's inner button)
import fs from 'node:fs';
import {
  closeFlow,
  ENGINES,
  gotoPanel,
  inPanel,
  label,
  openBrowser,
  openFlow,
  readCards,
  report,
  seededFlows,
} from './lib.mjs';

const BROKEN = /undefined|\[object Object\]|NaN|Error in describing/;
/** Flows that warn on purpose (a verbatim step), with the reason — noted, not failed. */
const KNOWN = JSON.parse(fs.readFileSync(new URL('./known.json', import.meta.url), 'utf8')).cards;
const flows = seededFlows();
const result = report('cards');

function checkTitles(cards, where) {
  if (cards.length === 0) result.fail(`${where}: no cards on the canvas`);
  for (const card of cards) {
    if (!card.title) result.fail(`${where}: card ${card.id} has no title`);
    if (BROKEN.test(`${card.type} ${card.title} ${card.detail}`))
      result.fail(`${where}: card ${card.id} shows "${card.title} | ${card.detail}"`);
    if (card.overflow) result.fail(`${where}: card ${card.id} text runs out of the card`);
  }
}

/** Switches the card text and checks that screen readers hear the new state (aria-pressed). */
async function toggleCardText(page, on, where) {
  const name = await label(page, 'haCardText');
  await page.getByRole('button', { name }).click();
  try {
    await page.getByRole('button', { name, pressed: on }).waitFor({ timeout: 3000 });
  } catch {
    result.fail(`${where}: the card text switch doesn't say it is ${on ? 'on' : 'off'}`);
  }
}

async function run(engine) {
  const { browser, page, errors } = await openBrowser(engine);
  try {
    await gotoPanel(page);
    for (const flow of flows) {
      const where = `${engine} · ${flow.name}`;
      await result.check(
        where,
        async () => {
          errors.length = 0;
          await openFlow(page, flow.name);
          const warnings = await inPanel(page, (panel) => panel.flow?.importWarnings ?? []);
          if (KNOWN[flow.id] && warnings.length > 0)
            result.note(`${where}: warns as expected (${KNOWN[flow.id]})`);
          else if (KNOWN[flow.id])
            result.fail(
              `${where}: listed in known.json but opens without a warning now — remove it there`
            );
          else for (const warning of warnings) result.fail(`${where}: import warning "${warning}"`);
          const own = await readCards(page);
          checkTitles(own, `${where} [FLODE]`);

          await toggleCardText(page, true, where);
          // HA's text has no eyebrow; a step with a name of its own keeps it as the title in both.
          const changed = (card, index) =>
            card.title !== own[index]?.title || card.type !== own[index]?.type;
          let ha = own;
          for (let i = 0; i < 20; i++) {
            await page.waitForTimeout(150);
            ha = await readCards(page);
            if (ha.some(changed)) break;
          }
          checkTitles(ha, `${where} [HA]`);
          if (own.length > 0 && !ha.some(changed))
            result.fail(`${where} [HA]: no card got Home Assistant's text`);
          await toggleCardText(page, false, where);
          await closeFlow(page);
          for (const error of errors) result.fail(`${where}: ${error}`);
        },
        () => gotoPanel(page, { reload: true })
      );
    }
  } finally {
    await browser.close();
  }
}

const started = Date.now();
await Promise.all(ENGINES.map(run));
result.note(
  `${flows.length} automations × ${ENGINES.join(' + ')} in ${Math.round((Date.now() - started) / 1000)} s`
);
result.finish();
