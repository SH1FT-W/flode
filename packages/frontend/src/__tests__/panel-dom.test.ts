// @vitest-environment happy-dom
/**
 * The panel as a real element in a DOM (happy-dom), without Home Assistant: a flow
 * opened as a draft, edits through the panel's own commands, the canvas it renders.
 */
import type { FlowGraph, FlowNode } from '@flode/shared';
import { SCRIPT_START_TRIGGER } from '@flode/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cachedBranchView } from '../branch-view';
import { FlodePanel } from '../flode-panel';
import { NODE_HEIGHT, NODE_WIDTH } from '../flow-model';
import { AUTOMATION_EDITOR_TAGS, type HomeAssistant } from '../ha';
import { loadStoredFlow } from '../layout-store';
import { isMac, shortcutKeys } from '../shortcuts';
import { t } from '../strings';
import type { OpenFlow } from '../tabs';
import { automation, FakeHa } from './fake-ha';

const trigger: FlowNode = {
  id: 'trigger_1',
  type: 'trigger',
  position: { x: 0, y: 0 },
  data: { trigger: 'state', entity_id: 'binary_sensor.movement', to: 'on' },
};
const action: FlowNode = {
  id: 'action_1',
  type: 'action',
  position: { x: 360, y: 0 },
  data: { action: 'light.turn_on', target: { entity_id: 'light.kitchen' } },
};

function draft(
  kind: 'automation' | 'script',
  nodes: FlowNode[],
  edges: FlowGraph['edges']
): OpenFlow {
  return {
    item: {
      kind,
      entityId: '',
      configId: 'draft',
      name: 'Draft',
      enabled: true,
      lastTriggered: null,
    },
    graph: {
      id: '00000000-0000-4000-8000-000000000002',
      version: 1,
      name: 'Draft',
      nodes,
      edges,
      metadata: { mode: 'single', ...(kind === 'script' ? { kind } : {}) },
    },
    isNew: true,
    registryEntry: null,
  };
}

async function mountPanel(flow: OpenFlow): Promise<FlodePanel> {
  const panel = new FlodePanel();
  document.body.appendChild(panel);
  await panel.updateComplete;
  // The welcome sheet of a first visit is a dialog: while it shows, shortcuts stay off.
  panel.welcome = null;
  panel['openTab'](flow);
  await panel.updateComplete;
  return panel;
}

function toasts(panel: FlodePanel): string[] {
  const messages: string[] = [];
  panel.addEventListener('hass-notification', (event) => {
    if (event instanceof CustomEvent && typeof event.detail?.message === 'string')
      messages.push(event.detail.message);
  });
  return messages;
}

function cardIds(panel: FlodePanel): string[] {
  const canvas = panel.shadowRoot?.querySelector('flode-canvas');
  return [...(canvas?.shadowRoot?.querySelectorAll('.node[data-node-id]') ?? [])].flatMap((el) =>
    el instanceof HTMLElement && el.dataset.nodeId ? [el.dataset.nodeId] : []
  );
}

/** A key as the user presses it, on the window (where HA and the panel listen). */
function pressOnWindow(key: string, mod = false): void {
  window.dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      metaKey: mod && isMac(),
      ctrlKey: mod && !isMac(),
      bubbles: true,
      cancelable: true,
    })
  );
}

function requireGraph(panel: FlodePanel): FlowGraph {
  const graph = panel.flow?.graph;
  if (!graph) throw new Error('no flow open');
  return graph;
}

afterEach(() => {
  document.body.innerHTML = '';
  window.localStorage.clear();
});

// HA's editors as far as FLODE looks for them: there from the start.
for (const tag of [...AUTOMATION_EDITOR_TAGS, 'ha-script-editor'])
  if (!customElements.get(tag)) customElements.define(tag, class extends HTMLElement {});

describe('panel in the DOM', () => {
  it('opens a draft and renders its cards on the canvas', async () => {
    const panel = await mountPanel(
      draft(
        'automation',
        [trigger, action],
        [{ id: 'e1', source: 'trigger_1', target: 'action_1' }]
      )
    );
    expect(panel.flow?.graph.nodes).toHaveLength(2);
    expect(cardIds(panel).sort()).toEqual(['action_1', 'trigger_1']);
  });

  it('gives every duplicate its own id, also two in the same millisecond, and draws them', async () => {
    const panel = await mountPanel(
      draft(
        'automation',
        [trigger, action],
        [{ id: 'e1', source: 'trigger_1', target: 'action_1' }]
      )
    );
    panel['duplicateCard'](action);
    panel['duplicateCard'](action);
    panel['duplicateCard'](action);
    await panel.updateComplete;
    const ids = panel.flow?.graph.nodes.map((node) => node.id) ?? [];
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(5);
    expect(cardIds(panel).sort()).toEqual([...ids].sort());
  });

  it('refuses a trigger pasted into a script and says why', async () => {
    const start: FlowNode = { ...trigger, id: 'start', data: { trigger: SCRIPT_START_TRIGGER } };
    const panel = await mountPanel(
      draft('script', [start, action], [{ id: 'e1', source: 'start', target: 'action_1' }])
    );
    const messages = toasts(panel);
    panel['pasteCard'](trigger);
    await panel.updateComplete;
    expect(messages).toEqual([t('en', 'pasteNoTriggerInScript')]);
    expect(panel.flow?.graph.nodes.map((node) => node.id)).toEqual(['start', 'action_1']);
    expect(cardIds(panel)).toEqual(['action_1']);
  });

  it('pastes a copied card into an automation under a new id', async () => {
    const panel = await mountPanel(
      draft(
        'automation',
        [trigger, action],
        [{ id: 'e1', source: 'trigger_1', target: 'action_1' }]
      )
    );
    panel['pasteCard'](action);
    await panel.updateComplete;
    const ids = panel.flow?.graph.nodes.map((node) => node.id) ?? [];
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
  });

  it('closes the card menu on Escape', async () => {
    const panel = await mountPanel(
      draft(
        'automation',
        [trigger, action],
        [{ id: 'e1', source: 'trigger_1', target: 'action_1' }]
      )
    );
    panel.canvasMenu = {
      nodeId: 'action_1',
      clientX: 10,
      clientY: 10,
      position: { x: 0, y: 0 },
    };
    await panel.updateComplete;
    const menu = () => panel.shadowRoot?.querySelector('.work > ha-dropdown') ?? null;
    expect(menu()).not.toBeNull();
    // The entries carry their shortcut as a hint, "delete" the Backspace key (#32, #35).
    const hints = [...(menu()?.querySelectorAll('[slot="details"]') ?? [])].map((el) =>
      el.textContent?.trim()
    );
    expect(hints).toContain(shortcutKeys('delete'));
    pressOnWindow('Escape');
    await panel.updateComplete;
    expect(panel.canvasMenu).toBeNull();
    expect(menu()).toBeNull();
  });

  it('undoes a duplicate with the undo shortcut and redraws the canvas', async () => {
    const panel = await mountPanel(
      draft(
        'automation',
        [trigger, action],
        [{ id: 'e1', source: 'trigger_1', target: 'action_1' }]
      )
    );
    panel['duplicateCard'](action);
    await panel.updateComplete;
    expect(cardIds(panel)).toHaveLength(3);
    pressOnWindow('z', true);
    await panel.updateComplete;
    expect(panel.flow?.graph.nodes).toHaveLength(2);
    expect(cardIds(panel).sort()).toEqual(['action_1', 'trigger_1']);
  });

  it('puts a step added from the toolbar beside a selected branch card on a free spot', async () => {
    const block: FlowNode = {
      id: 'block_1',
      type: 'action',
      position: { x: 360, y: 0 },
      data: {
        _raw: {
          choose: [
            {
              conditions: [{ condition: 'trigger', id: 'a' }],
              sequence: [{ delay: { seconds: 5 } }, { action: 'light.turn_off' }],
            },
          ],
        },
      },
    };
    const panel = await mountPanel(
      draft('automation', [trigger, block], [{ id: 'e1', source: 'trigger_1', target: 'block_1' }])
    );
    const before = cachedBranchView(requireGraph(panel));
    const delayCard = [...before.cards.keys()][0];
    panel.selectedId = delayCard ?? null;
    // The user looks at the expanded choose: the middle of the view is on its branch cards.
    const branchCard = before.graph.nodes.find((n) => n.id === delayCard);
    const canvas = panel.shadowRoot?.querySelector('flode-canvas');
    if (!canvas || !branchCard) throw new Error('no canvas or branch card');
    Reflect.set(canvas, 'visibleCenter', () => branchCard.position);
    panel['onStepAdded'](
      'action',
      new CustomEvent('value-changed', { detail: { value: [{ action: 'light.toggle' }] } })
    );
    const graph = panel.flow?.graph;
    expect(graph?.nodes).toHaveLength(3);
    const drawn = cachedBranchView(requireGraph(panel)).graph.nodes;
    const added = drawn.find(
      (n) => !['trigger_1', 'block_1'].includes(n.id) && !before.cards.has(n.id)
    );
    expect(added).toBeDefined();
    const overlapping = drawn.filter(
      (n) =>
        n !== added &&
        added !== undefined &&
        Math.abs(n.position.x - added.position.x) < NODE_WIDTH &&
        Math.abs(n.position.y - added.position.y) < NODE_HEIGHT
    );
    expect(overlapping.map((n) => n.id)).toEqual([]);
  });

  it('tells which toolbar switches are on, and follows a click', async () => {
    const panel = await mountPanel(draft('automation', [trigger], []));
    const toggle = (label: string) =>
      [...(panel.shadowRoot?.querySelectorAll('flode-toggle-button') ?? [])].find((button) =>
        button.label.startsWith(label)
      );
    const minimap = toggle(t('en', 'minimap'));
    if (!minimap) throw new Error('no minimap switch');
    const before = panel.minimapVisible;
    expect(minimap.pressed).toBe(before);
    minimap.click();
    await panel.updateComplete;
    expect(panel.minimapVisible).toBe(!before);
    expect(minimap.pressed).toBe(!before);
    minimap.click();
    await panel.updateComplete;
    expect(minimap.pressed).toBe(before);
    expect(toggle(t('en', 'haCardText'))?.pressed).toBe(panel.haCardText);
    expect(toggle(t('en', 'showRuns'))?.disabled).toBe(true);
  });

  it("keeps the browser's own save dialog away while a FLODE dialog is open", async () => {
    const panel = await mountPanel(draft('automation', [trigger], []));
    panel.paletteOpen = true;
    await panel.updateComplete;
    const save = new KeyboardEvent('keydown', {
      key: 's',
      metaKey: isMac(),
      ctrlKey: !isMac(),
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(save);
    expect(save.defaultPrevented).toBe(true);
  });
});

describe('⌘K in an open flow', () => {
  it('finds a card by its alias or entity and picks it', async () => {
    const named = { ...action, data: { ...action.data, alias: 'Welcome light' } };
    const panel = await mountPanel(
      draft('automation', [trigger, named], [{ id: 'e1', source: 'trigger_1', target: 'action_1' }])
    );
    const cards = panel['paletteEntries']().filter((entry) => entry.group === 'cards');
    expect(cards.map((entry) => entry.id)).toEqual(['card-trigger_1', 'card-action_1']);
    const [, light] = cards;
    expect(light?.label).toBe('Welcome light');
    expect(light?.keywords).toContain('light.kitchen');
    light?.run();
    expect(panel.selectedId).toBe('action_1');
  });
});

describe('right-click menu', () => {
  it("opens after its first render, so HA's dropdown takes the keyboard", async () => {
    const panel = await mountPanel(draft('automation', [trigger], []));
    panel.canvasMenu = {
      nodeId: 'trigger_1',
      clientX: 5,
      clientY: 5,
      position: { x: 0, y: 0 },
    };
    await panel.updateComplete;
    const dropdown = () => panel.shadowRoot?.querySelector('.menu-anchor')?.parentElement;
    expect(dropdown()).toBeTruthy();
    expect(dropdown()).not.toHaveProperty('open', true);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(dropdown()).toHaveProperty('open', true);
  });
});

describe('running the saved flow', () => {
  const runTrace = (state: string, steps: string[]) => ({
    run_id: 'r1',
    state,
    script_execution: state === 'running' ? null : 'finished',
    timestamp: {
      start: '2026-12-22T20:00:01Z',
      finish: state === 'running' ? null : '2026-12-22T20:00:09Z',
    },
    context: { id: 'c' },
    config: { triggers: [{ trigger: 'state' }], actions: [{ action: 'light.turn_on' }] },
    trace: Object.fromEntries(
      steps.map((path) => [path, [{ path, timestamp: '2026-12-22T20:00:01Z' }]])
    ),
  });

  const refused = (runId: string, at: string) => ({
    ...runTrace('stopped', []),
    run_id: runId,
    script_execution: 'failed_conditions',
    timestamp: { start: `2026-12-22T${at}Z`, finish: `2026-12-22T${at}Z` },
  });

  // What HA's connection rejects a waiting call with when it is lost.
  const cut = { type: 'result', success: false, error: { code: 3, message: 'Connection lost' } };

  it.each([
    ['', null],
    [', also over a lost connection', cut],
  ])('starts an automation past its conditions, finds its run and follows it to the end%s', async (_, lost) => {
    const flow = draft(
      'automation',
      [trigger, action],
      [{ id: 'e1', source: 'trigger_1', target: 'action_1' }]
    );
    const entityId = 'automation.hall';
    const panel = await mountPanel({ ...flow, isNew: false, item: { ...flow.item, entityId } });
    let state = 'running';
    let finish: () => void = () => undefined;
    const over = new Promise<void>((resolve, reject) => {
      finish = () => (lost ? reject(lost) : resolve());
    });
    const calls: Record<string, unknown>[] = [];
    const callWS = async <T>(message: Record<string, unknown> & { type: string }): Promise<T> => {
      calls.push(message);
      // HA answers only when the run is over.
      if (message.type === 'call_service') await over;
      const answers: Record<string, unknown> = {
        // One started later, the user's, and one from before that ended at its
        // conditions: HA lists that too, without a new `last_triggered`.
        'trace/list': calls.some((call) => call.type === 'call_service')
          ? [refused('later', '20:00:05'), runTrace(state, []), refused('earlier', '19:58:00')]
          : [refused('earlier', '19:58:00')],
        'trace/get':
          message.run_id === 'r1' ? runTrace(state, ['action/0']) : refused('x', '19:58:00'),
      };
      return (answers[message.type] ?? null) as T;
    };
    const hassAt = (last: string | null): HomeAssistant => ({
      states: {
        [entityId]: { entity_id: entityId, state: 'on', attributes: { last_triggered: last } },
      },
      language: 'en',
      themes: { darkMode: false },
      localize: (key) => key,
      callApi: () => Promise.reject(new Error('no REST')),
      callWS,
    });
    panel.hass = hassAt('2026-12-22T19:50:00Z');
    const messages = toasts(panel);
    await panel.updateComplete;
    const run = panel['runSaved']();
    await panel.updateComplete;
    expect(calls).toContainEqual(
      expect.objectContaining({
        domain: 'automation',
        service: 'trigger',
        service_data: { entity_id: entityId, skip_condition: true },
      })
    );
    // The button says what it skips.
    const debug = panel.shadowRoot?.querySelector('flode-debug');
    await debug?.updateComplete;
    const play = debug?.shadowRoot?.querySelector('ha-icon-button');
    expect(play && Reflect.get(play, 'label')).toBe(t('en', 'runAutomation'));
    // Nothing is asked for until HA says it started.
    expect(calls.some((call) => call.type === 'trace/get')).toBe(false);
    panel.hass = hassAt('2026-12-22T20:00:01Z');
    await expect.poll(() => panel.runResults?.get('action_1')?.status).toBe('running');
    finish();
    await run;
    // The run goes on without the connection: nothing failed.
    expect(messages).toEqual([]);
    state = 'stopped';
    await expect
      .poll(() => panel.runResults?.get('action_1')?.status, { timeout: 4000 })
      .toBe('done');
    const asked = calls.filter((call) => call.type === 'trace/get').length;
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(calls.filter((call) => call.type === 'trace/get')).toHaveLength(asked);
    expect(panel.runResults?.get('action_1')?.durationMs).toBe(8000);
  });

  it('says under "Runs" what the play button does not run, only while it applies', async () => {
    const condition: FlowNode = {
      id: 'condition_1',
      type: 'condition',
      position: { x: 180, y: 0 },
      data: { condition: 'state', entity_id: 'sun.sun', state: 'below_horizon' },
    };
    const open = async (nodes: FlowNode[], edges: FlowGraph['edges']) => {
      document.body.innerHTML = '';
      const flow = draft('automation', nodes, edges);
      const panel = await mountPanel({ ...flow, isNew: false, savedGraph: flow.graph });
      panel.saveState = 'saved';
      panel.debugOpen = true;
      await panel.updateComplete;
      return panel;
    };
    const hint = (panel: FlodePanel) =>
      panel.shadowRoot
        ?.querySelector('flode-debug')
        ?.shadowRoot?.querySelector('.run-hint')
        ?.textContent?.trim();
    const change = (panel: FlodePanel, nodes: FlowNode[]) => {
      const graph = requireGraph(panel);
      panel['commit']({ ...graph, nodes });
    };
    const saved = t('en', 'runHintSaved');
    const conditions = t('en', 'runHintConditions');

    const plain = await open(
      [trigger, action],
      [{ id: 'e1', source: 'trigger_1', target: 'action_1' }]
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(hint(plain)).toBeUndefined();
    // Only a value changed: the steps still fit, the hint is there all the same.
    change(plain, [{ ...trigger, data: { ...trigger.data, to: 'off' } }, action]);
    await expect.poll(() => hint(plain)).toBe(saved);
    plain['undo']();
    await expect.poll(() => hint(plain)).toBeUndefined();

    const guarded = await open(
      [trigger, condition, action],
      [
        { id: 'e1', source: 'trigger_1', target: 'condition_1' },
        { id: 'e2', source: 'condition_1', target: 'action_1', sourceHandle: 'true' },
      ]
    );
    await expect.poll(() => hint(guarded)).toBe(conditions);
    // Removed here, but the saved version that runs still has it.
    const { nodes } = requireGraph(guarded);
    change(
      guarded,
      nodes.filter((node) => node.id !== 'condition_1')
    );
    await expect.poll(() => hint(guarded)).toBe(`${saved} ${conditions}`);
  });

  it('says why HA refused to start a run, and only where it says so', async () => {
    const flow = draft('automation', [trigger, action], []);
    const panel = await mountPanel({ ...flow, isNew: false });
    panel.debugOpen = true;
    await panel.updateComplete;
    const debug = panel.shadowRoot?.querySelector('flode-debug');
    if (!debug) throw new Error('no runs');
    debug.runs = ['failed_single', 'failed_max_runs', 'something_new'].map((script_execution) => ({
      ...runTrace('stopped', []),
      run_id: script_execution,
      script_execution,
    }));
    await debug.updateComplete;
    const words = [...(debug.shadowRoot?.querySelectorAll('.run .result') ?? [])];
    expect(words.map((el) => el.textContent)).toEqual([
      t('en', 'run_failed_single'),
      t('en', 'run_failed_max_runs'),
      t('en', 'run_other'),
    ]);
  });

  it('stops waiting for a run HA refused to start', async () => {
    const flow = draft('automation', [trigger, action], []);
    const item = { ...flow.item, entityId: 'automation.hall' };
    const panel = await mountPanel({ ...flow, isNew: false, item });
    panel.hass = {
      states: {},
      language: 'en',
      themes: { darkMode: false },
      localize: (key) => key,
      callApi: () => Promise.reject(new Error('no REST')),
      callWS: () => Promise.reject(cut),
    };
    const messages = toasts(panel);
    await panel['runSaved']();
    expect(panel.expectedRun).toBeNull();
    expect(messages.join()).toContain('Connection lost');
  });

  it("stops waiting for a script's run when its fields were given up", async () => {
    // A script with fields: HA opens its info dialog.
    Object.assign(customElements.get('ha-script-editor')?.prototype ?? {}, {
      _runScript: () => window.dispatchEvent(new Event('hass-more-info')),
    });
    const flow = draft('script', [trigger, action], []);
    const item = { ...flow.item, entityId: 'script.hall' };
    const panel = await mountPanel({ ...flow, isNew: false, item });
    const hass: HomeAssistant = {
      states: {},
      language: 'en',
      themes: { darkMode: false },
      localize: (key) => key,
      callApi: () => Promise.reject(new Error('no REST')),
      callWS: () => Promise.reject(new Error('no HA')),
    };
    panel.hass = hass;
    const close = (dialog: string) =>
      // A plain Event with `detail` on it, as HA sends it.
      window.dispatchEvent(Object.assign(new Event('dialog-closed'), { detail: { dialog } }));
    vi.useFakeTimers();
    try {
      void panel['runSaved']();
      await vi.advanceTimersByTimeAsync(10_000);
      close('some-other-dialog');
      await vi.advanceTimersByTimeAsync(10_000);
      // Still filling in the fields.
      expect(panel.expectedRun?.entityId).toBe('script.hall');
      close('ha-more-info-dialog');
      await vi.advanceTimersByTimeAsync(4000);
      expect(panel.expectedRun).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('saving', () => {
  it('asks when the automation is changed in HA between comparing and writing', async () => {
    const ha = new FakeHa();
    ha.flows.automation.a = { config: automation('a') };
    const { version } = await loadStoredFlow(ha.hass, 'automation', 'a');
    const flow = draft(
      'automation',
      [trigger, action],
      [{ id: 'e1', source: 'trigger_1', target: 'action_1' }]
    );
    const panel = await mountPanel({
      ...flow,
      isNew: false,
      haVersion: version,
      item: { ...flow.item, configId: 'a', entityId: 'automation.a' },
    });
    panel.hass = ha.hass;
    // The first read finds the known version; right after it somebody else saves.
    const changed = { ...automation('a'), alias: 'Changed in HA' };
    let reads = 0;
    ha.fault = (call, when) => {
      if (call.startsWith('GET') && when === 'after' && ++reads === 1)
        ha.flows.automation.a = { config: changed };
      return undefined;
    };
    const saving = panel['writeFlow'](panel['activeTabId']);
    await expect.poll(() => panel['conflict']).not.toBeNull();
    expect(ha.yaml('automation', 'a')).toEqual(changed);
    panel['closeConflict']('cancel');
    await saving;
    expect(ha.yaml('automation', 'a')).toEqual(changed);
    expect(panel['saveState']).toBe('unsaved');

    const again = panel['writeFlow'](panel['activeTabId']);
    await expect.poll(() => panel['conflict']).not.toBeNull();
    panel['closeConflict']('overwrite');
    await again;
    expect(ha.yaml('automation', 'a')).toMatchObject({ alias: 'Draft' });
  });

  const edited = async (ha: FakeHa) => {
    ha.flows.automation.a = { config: automation('a') };
    const { version } = await loadStoredFlow(ha.hass, 'automation', 'a');
    const flow = draft(
      'automation',
      [trigger, action],
      [{ id: 'e1', source: 'trigger_1', target: 'action_1' }]
    );
    const panel = await mountPanel({
      ...flow,
      isNew: false,
      haVersion: version,
      item: { ...flow.item, configId: 'a', entityId: 'automation.a' },
    });
    panel.hass = ha.hass;
    // With a new connection the panel reads the open flow once by itself.
    await new Promise((resolve) => setTimeout(resolve, 50));
    return panel;
  };

  it('asks too when HA did not answer the comparison and the automation was changed there', async () => {
    const ha = new FakeHa();
    const panel = await edited(ha);
    const changed = { ...automation('a'), alias: 'Changed in HA' };
    ha.flows.automation.a = { config: changed };
    let reads = 0;
    ha.fault = (call, when) =>
      call.startsWith('GET') && when === 'before' && ++reads === 1
        ? new Error('Connection lost')
        : undefined;
    const saving = panel['writeFlow'](panel['activeTabId']);
    await expect.poll(() => panel['conflict']).not.toBeNull();
    expect(ha.yaml('automation', 'a')).toEqual(changed);
    panel['closeConflict']('cancel');
    await saving;
    expect(ha.yaml('automation', 'a')).toEqual(changed);
  });

  it('gives up when HA never answers the comparison', async () => {
    const ha = new FakeHa();
    const panel = await edited(ha);
    let reads = 0;
    ha.fault = (call, when) =>
      call.startsWith('GET') && when === 'before' && ++reads % 2 === 1
        ? new Error('Connection lost')
        : undefined;
    await panel['writeFlow'](panel['activeTabId']);
    expect(ha.log).toEqual([]);
    expect(panel['saveState']).toBe('unsaved');
  });

  it('creates an automation again that was deleted in HA', async () => {
    const ha = new FakeHa();
    const panel = await edited(ha);
    delete ha.flows.automation.a;
    await panel['writeFlow'](panel['activeTabId']);
    expect(ha.yaml('automation', 'a')).toMatchObject({ alias: 'Draft' });
  });
});
