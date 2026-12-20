// @vitest-environment happy-dom
/** `/flode?entity_id=…` opens that flow in the panel (Refs #47). */
import { afterEach, describe, expect, it } from 'vitest';
import { FlodePanel } from '../flode-panel';
import type { AutomationListItem, HassEntityState, HomeAssistant } from '../ha';
import { t } from '../strings';

function state(entity_id: string, attributes: Record<string, unknown>): HassEntityState {
  return { entity_id, state: 'on', attributes };
}

function never<T>(): Promise<T> {
  return new Promise<T>(() => undefined);
}

function fakeHass(): HomeAssistant {
  return {
    language: 'en',
    states: {
      'automation.air_quality_bedroom_co2': state('automation.air_quality_bedroom_co2', {
        id: '1700000000001',
        friendly_name: 'CO2 bedroom',
      }),
      'script.set_mode_goodmorning': state('script.set_mode_goodmorning', {
        friendly_name: 'Good morning',
      }),
    },
    themes: { darkMode: false },
    localize: (key) => key,
    callApi: never,
    callWS: never,
    config: { components: [] },
  };
}

async function mountWithLink(
  search: string
): Promise<{ panel: FlodePanel; opened: AutomationListItem[] }> {
  window.history.replaceState(null, '', `/flode${search}`);
  const panel = new FlodePanel();
  const opened: AutomationListItem[] = [];
  Reflect.set(panel, 'open', async (item: AutomationListItem) => {
    opened.push(item);
  });
  // No registry lookups in a test: script config ids stay their object ids.
  Reflect.set(panel, 'syncScripts', async () => undefined);
  document.body.appendChild(panel);
  panel.welcome = null;
  panel.hass = fakeHass();
  await panel.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { panel, opened };
}

afterEach(() => {
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
});

describe('direct link into a flow', () => {
  it('opens the automation the link names and drops the parameter', async () => {
    const { panel, opened } = await mountWithLink('?entity_id=automation.air_quality_bedroom_co2');
    expect(opened.map((item) => item.entityId)).toEqual(['automation.air_quality_bedroom_co2']);
    expect(panel.homeKind).toBe('automation');
    expect(window.location.search).toBe('');
  });

  it('switches to the scripts list for a script', async () => {
    const { panel, opened } = await mountWithLink(
      '?entity_id=script.set_mode_goodmorning&search=x'
    );
    expect(opened.map((item) => item.entityId)).toEqual(['script.set_mode_goodmorning']);
    expect(panel.homeKind).toBe('script');
    expect(window.location.search).toBe('?search=x');
  });

  it('follows a link while FLODE is already open', async () => {
    const { opened } = await mountWithLink('');
    expect(opened).toEqual([]);
    window.history.pushState(null, '', '/flode?entity_id=script.set_mode_goodmorning');
    window.dispatchEvent(new CustomEvent('location-changed'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(opened.map((item) => item.entityId)).toEqual(['script.set_mode_goodmorning']);
  });

  it('says so when the entity is no flow FLODE can open', async () => {
    const { panel, opened } = await mountWithLink('?entity_id=automation.gone');
    expect(opened).toEqual([]);
    expect(panel.message).toBe(t('en', 'linkNotFound').replace('{entity}', 'automation.gone'));
  });
});
