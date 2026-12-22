// @vitest-environment happy-dom
/**
 * FLODE's canvas and palette as real elements in a DOM (happy-dom): the cards and
 * lines drawn for a graph, the branch cards of nested blocks, and the keyboard.
 */
import type { FlowGraph, FlowNode } from '@flode/shared';
import { getRawStep, SCRIPT_START_TRIGGER } from '@flode/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { branchCardId, branchView } from '../branch-view';
import { FlodeCanvas } from '../flode-canvas';
import { FlodePalette, type PaletteEntry } from '../flode-palette';
import { t } from '../strings';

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

function graphOf(nodes: FlowNode[], edges: FlowGraph['edges']): FlowGraph {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    version: 1,
    name: 'Canvas test',
    nodes,
    edges,
    metadata: { mode: 'single' },
  };
}

const small = graphOf([trigger, action], [{ id: 'e1', source: 'trigger_1', target: 'action_1' }]);

/** A choose whose option holds an if block with a then step: branch cards two levels deep. */
const nestedChoose = {
  choose: [
    {
      conditions: [{ condition: 'state', entity_id: 'sun.sun', state: 'below_horizon' }],
      sequence: [
        {
          if: [{ condition: 'state', entity_id: 'light.kitchen', state: 'off' }],
          then: [{ action: 'light.turn_on', target: { entity_id: 'light.kitchen' } }],
          else: [{ action: 'light.turn_off', target: { entity_id: 'light.kitchen' } }],
        },
      ],
    },
  ],
  default: [{ action: 'notify.persistent_notification', data: { message: 'day' } }],
};
const withBlock = graphOf(
  [
    trigger,
    { id: 'block_1', type: 'action', position: { x: 360, y: 0 }, data: { _raw: nestedChoose } },
    { ...action, id: 'after_1', position: { x: 1200, y: 0 } },
  ],
  [
    { id: 'e1', source: 'trigger_1', target: 'block_1' },
    { id: 'e2', source: 'block_1', target: 'after_1' },
  ]
);

async function mountCanvas(graph: FlowGraph): Promise<FlodeCanvas> {
  const canvas = new FlodeCanvas();
  canvas.graph = graph;
  document.body.appendChild(canvas);
  await canvas.updateComplete;
  return canvas;
}

function cardIds(canvas: FlodeCanvas): string[] {
  return [...(canvas.shadowRoot?.querySelectorAll('.node[data-node-id]') ?? [])].flatMap((el) =>
    el instanceof HTMLElement && el.dataset.nodeId ? [el.dataset.nodeId] : []
  );
}

function pane(canvas: FlodeCanvas): HTMLElement {
  const el = canvas.shadowRoot?.querySelector('.pane');
  if (!(el instanceof HTMLElement)) throw new Error('canvas has no pane');
  return el;
}

/** The next graph the canvas hands to the panel, or null when it stays quiet. */
function nextGraph(canvas: FlodeCanvas, act: () => void): FlowGraph | null {
  let next: FlowGraph | null = null;
  canvas.addEventListener('graph-change', (event) => {
    if (event instanceof CustomEvent && event.detail && 'graph' in event.detail)
      next = event.detail.graph;
  });
  act();
  return next;
}

function press(target: EventTarget, key: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('canvas in the DOM', () => {
  it('draws a card for every node and a line for every connection', async () => {
    const canvas = await mountCanvas(small);
    expect(cardIds(canvas).sort()).toEqual(['action_1', 'trigger_1']);
    const edges = canvas.shadowRoot?.querySelectorAll('g.edge') ?? [];
    expect(edges.length).toBe(1);
    expect(edges[0].querySelector('path.edge-line')?.getAttribute('d')).toMatch(/^M\d/);
    // Every card shows a title (what the gate checks in the browser, here for one graph).
    for (const card of canvas.shadowRoot?.querySelectorAll('.node .title') ?? [])
      expect(card.textContent?.trim()).not.toBe('');
  });

  it('draws the steps of a block and of the block nested in it as branch cards', async () => {
    const canvas = await mountCanvas(withBlock);
    const ifBlock = branchCardId('block_1', ['choose', 0, 'sequence', 0]);
    const thenStep = branchCardId('block_1', ['choose', 0, 'sequence', 0, 'then', 0]);
    const elseStep = branchCardId('block_1', ['choose', 0, 'sequence', 0, 'else', 0]);
    const fallback = branchCardId('block_1', ['default', 0]);
    const ids = cardIds(canvas);
    expect(ids).toEqual(expect.arrayContaining([ifBlock, thenStep, elseStep, fallback]));
    // Exactly what the branch view says is drawn: one card per drawn node.
    const drawn = branchView(withBlock).graph.nodes.map((node) => node.id);
    expect([...ids].sort()).toEqual([...drawn].sort());
    for (const id of [ifBlock, thenStep, elseStep, fallback]) {
      const card = canvas.shadowRoot?.querySelector(`.node[data-node-id="${id}"]`);
      expect(card?.classList.contains('branch-step'), id).toBe(true);
    }
    // The lines into the branches and on to the step after the block are drawn too.
    expect(canvas.shadowRoot?.querySelectorAll('g.edge').length).toBeGreaterThanOrEqual(6);
  });

  it('removes the selected card on Backspace and hands the panel the new graph', async () => {
    const canvas = await mountCanvas(small);
    canvas.selectedId = 'action_1';
    await canvas.updateComplete;
    const next = nextGraph(canvas, () => press(pane(canvas), 'Backspace'));
    expect(next?.nodes.map((node) => node.id)).toEqual(['trigger_1']);
    expect(next?.edges).toEqual([]);
  });

  it('removes a branch card on Delete, out of its block', async () => {
    const canvas = await mountCanvas(withBlock);
    canvas.selectedId = branchCardId('block_1', ['default', 0]);
    await canvas.updateComplete;
    const next = nextGraph(canvas, () => press(pane(canvas), 'Delete'));
    // The only default step gone, the empty default goes with it.
    const block = next?.nodes.find((node) => node.id === 'block_1');
    expect(getRawStep(block?.data)).toEqual({ choose: nestedChoose.choose });
  });

  it('removes the selected connection on Backspace', async () => {
    const canvas = await mountCanvas(small);
    canvas.selectedEdgeId = 'e1';
    await canvas.updateComplete;
    const next = nextGraph(canvas, () => press(pane(canvas), 'Backspace'));
    expect(next?.edges).toEqual([]);
    expect(next?.nodes).toHaveLength(2);
  });

  it("never deletes a script's start card", async () => {
    const start: FlowNode = {
      ...trigger,
      id: 'start',
      data: { trigger: SCRIPT_START_TRIGGER },
    };
    const canvas = await mountCanvas(
      graphOf([start, action], [{ id: 'e1', source: 'start', target: 'action_1' }])
    );
    canvas.selectedId = 'start';
    await canvas.updateComplete;
    expect(nextGraph(canvas, () => press(pane(canvas), 'Backspace'))).toBeNull();
  });

  it('keeps editing keys away from Home Assistant (no bubbling past the canvas)', async () => {
    const canvas = await mountCanvas(small);
    canvas.selectedId = 'action_1';
    await canvas.updateComplete;
    let reachedWindow = false;
    window.addEventListener('keydown', () => {
      reachedWindow = true;
    });
    press(pane(canvas), 'Backspace');
    expect(reachedWindow).toBe(false);
  });

  it('lets the keyboard reach every card: named, current one marked, Enter or Space picks it', async () => {
    const canvas = await mountCanvas(small);
    canvas.selectedId = 'trigger_1';
    await canvas.updateComplete;
    const card = (id: string) => canvas.shadowRoot?.querySelector(`.node[data-node-id="${id}"]`);
    for (const id of ['trigger_1', 'action_1']) {
      const el = card(id);
      expect(el?.getAttribute('tabindex'), id).toBe('0');
      expect(el?.getAttribute('role'), id).toBe('group');
      // Named like its tooltip: what the card says, so a screen reader reads it out.
      const title = el?.querySelector('.title')?.textContent?.trim() ?? '';
      expect(title).not.toBe('');
      expect(el?.getAttribute('aria-label'), id).toContain(title);
    }
    expect(card('trigger_1')?.getAttribute('aria-current')).toBe('true');
    expect(card('action_1')?.hasAttribute('aria-current')).toBe(false);
    const picked: (string | null)[] = [];
    canvas.addEventListener('select', (e) => {
      if (e instanceof CustomEvent) picked.push(e.detail.id);
    });
    const action = card('action_1');
    if (!action) throw new Error('no card');
    press(action, 'Enter');
    press(action, ' ');
    expect(picked).toEqual(['action_1', 'action_1']);
  });

  it('Enter goes on into the editor, Space only picks; the arrow keys lead to the next card', async () => {
    const canvas = await mountCanvas(small);
    const edits: string[] = [];
    canvas.addEventListener('edit-card', () => edits.push('edit'));
    const card = (id: string) => {
      const el = canvas.shadowRoot?.querySelector(`.node[data-node-id="${id}"]`);
      if (!(el instanceof HTMLElement)) throw new Error('no card');
      return el;
    };
    press(card('action_1'), ' ');
    expect(edits).toEqual([]);
    press(card('action_1'), 'Enter');
    expect(edits).toEqual(['edit']);
    card('trigger_1').focus();
    press(card('trigger_1'), 'ArrowRight');
    expect(canvas.shadowRoot?.activeElement).toBe(card('action_1'));
    press(card('action_1'), 'ArrowLeft');
    expect(canvas.shadowRoot?.activeElement).toBe(card('trigger_1'));
  });

  it("shows a step's own name (alias) as the card's title, what it does below, in the same size", async () => {
    const named = { ...action, data: { ...action.data, alias: 'Welcome light' } };
    const canvas = await mountCanvas(graphOf([trigger, named], small.edges));
    const cardIn = (el: FlodeCanvas) => {
      const card = el.shadowRoot?.querySelector('.node[data-node-id="action_1"]');
      if (!(card instanceof HTMLElement)) throw new Error('no card');
      return card;
    };
    const card = cardIn(canvas);
    const plain = cardIn(await mountCanvas(small));
    const text = (el: Element, part: string) => el.querySelector(part)?.textContent ?? '';
    expect(text(card, '.title')).toBe('Welcome light');
    expect(text(card, '.detail')).toContain(text(plain, '.title'));
    expect(card.style.height).toBe(plain.style.height);
    expect(card.getAttribute('aria-label')).toContain('Welcome light');
    expect(card.getAttribute('title')).toContain(text(plain, '.title'));
  });

  it('shows the result of a run on its cards and beside the pointed one, without moving anything', async () => {
    const canvas = await mountCanvas(small);
    const card = (id: string) => {
      const el = canvas.shadowRoot?.querySelector(`.node[data-node-id="${id}"]`);
      if (!(el instanceof HTMLElement)) throw new Error('no card');
      return el;
    };
    const box = () => canvas.shadowRoot?.querySelector('flode-run-result');
    const before = card('action_1').getAttribute('style');
    canvas.runMarks = new Map([
      ['trigger_1', 'done'],
      ['action_1', 'error'],
    ]);
    canvas.runResults = new Map([
      ['trigger_1', { status: 'done', times: 1, more: false, facts: [] }],
      [
        'action_1',
        {
          status: 'error',
          times: 1,
          more: false,
          durationMs: 2000,
          error: 'No such light',
          facts: [],
        },
      ],
    ]);
    await canvas.updateComplete;
    expect(card('action_1').getAttribute('style')).toBe(before);
    expect(card('action_1').querySelector('.run-badge')?.textContent).toContain('2');
    // A screen reader hears it with the card.
    expect(card('action_1').getAttribute('aria-label')).toContain('No such light');
    expect(canvas.shadowRoot?.querySelector('g.edge')?.classList.contains('ran')).toBe(true);
    expect(box()).toBeNull();
    card('action_1').dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    await canvas.updateComplete;
    expect(box()?.run?.error).toBe('No such light');
    card('action_1').dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    // Touch: the tap picks the card.
    canvas.selectedId = 'trigger_1';
    await canvas.updateComplete;
    expect(box()?.run?.status).toBe('done');
  });

  it('colours the line of an empty branch only when the run took it', async () => {
    const block: FlowNode = {
      ...action,
      id: 'block_1',
      data: {
        _raw: {
          if: [{ condition: 'sun', after: 'sunset' }],
          then: [{ action: 'light.turn_on' }],
        },
      },
    };
    const after: FlowNode = { ...action, id: 'after_1', position: { x: 900, y: 0 } };
    const canvas = await mountCanvas(
      graphOf([block, after], [{ id: 'e1', source: 'block_1', target: 'after_1' }])
    );
    const thenStep = branchCardId('block_1', ['then', 0]);
    const ranLines = async (ways: string[], reached: string[]) => {
      canvas.runMarks = new Map(reached.map((id) => [id, 'done']));
      canvas.runResults = new Map(
        reached.map((id) => [
          id,
          {
            status: 'done',
            times: 1,
            more: false,
            facts: [],
            ...(id === 'block_1' ? { ways } : {}),
          },
        ])
      );
      await canvas.updateComplete;
      return canvas.shadowRoot?.querySelectorAll('g.edge.ran').length;
    };
    expect(canvas.shadowRoot?.querySelectorAll('g.edge')).toHaveLength(3);
    // Into the branch and out of it; the "else" line stays grey.
    expect(await ranLines(['then'], ['block_1', thenStep, 'after_1'])).toBe(2);
    expect(await ranLines(['none'], ['block_1', 'after_1'])).toBe(1);
  });

  it('says while a line is dragged which cards take it, and why one does not', async () => {
    const loose: FlowNode = { ...action, id: 'action_2', position: { x: 720, y: 0 } };
    const canvas = await mountCanvas(graphOf([trigger, action, loose], small.edges));
    const card = (id: string) =>
      canvas.shadowRoot?.querySelector(`.node[data-node-id="${id}"]`)?.classList;
    const reason = () => canvas.shadowRoot?.querySelector('.drop-reason')?.textContent?.trim();
    const dragTo = async (x: number, y: number) => {
      canvas.connecting = {
        pointerId: 1,
        source: 'action_1',
        sourceHandle: null,
        start: { x: 620, y: 46 },
        cursor: { x, y },
      };
      await canvas.updateComplete;
    };
    expect(card('action_2')?.contains('takes')).toBe(false);
    await dragTo(800, 40);
    expect(card('action_2')?.contains('takes')).toBe(true);
    expect(card('action_2')?.contains('over')).toBe(true);
    expect(card('trigger_1')?.contains('refuses')).toBe(true);
    expect(reason()).toBeUndefined();
    await dragTo(50, 40);
    expect(reason()).toBe(t('en', 'connTrigger'));
    canvas.connecting = null;
    await canvas.updateComplete;
    expect(card('trigger_1')?.contains('refuses')).toBe(false);
    expect(reason()).toBeUndefined();
  });

  it('refuses the steps of a branch, and into a branch a card tied in elsewhere', async () => {
    const canvas = await mountCanvas(withBlock);
    const inBranch = branchCardId('block_1', ['default', 0]);
    const dropped = (source: string, sourceHandle: string | null, target: string) =>
      canvas['dropError'](
        { pointerId: 1, source, sourceHandle, start: { x: 0, y: 0 }, cursor: { x: 0, y: 0 } },
        target
      );
    expect(dropped('trigger_1', null, inBranch)).toBe('in-branch');
    expect(dropped(inBranch, null, 'after_1')).toBe('not-into-branch');
    expect(dropped(inBranch, null, 'trigger_1')).toBe('trigger-target');
    expect(dropped('trigger_1', null, 'block_1')).toBe('duplicate');
  });

  it('never deletes the picked card from another focused card', async () => {
    const canvas = await mountCanvas(small);
    canvas.selectedId = 'trigger_1';
    await canvas.updateComplete;
    const other = canvas.shadowRoot?.querySelector('.node[data-node-id="action_1"]');
    if (!other) throw new Error('no card');
    expect(nextGraph(canvas, () => press(other, 'Delete'))).toBeNull();
    // On the picked card itself Delete works as on the canvas.
    const own = canvas.shadowRoot?.querySelector('.node[data-node-id="trigger_1"]');
    if (!own) throw new Error('no card');
    expect(nextGraph(canvas, () => press(own, 'Delete'))?.nodes.map((n) => n.id)).toEqual([
      'action_1',
    ]);
  });

  it('pans a card reached by the keyboard into sight, but not one being dragged', async () => {
    const canvas = await mountCanvas(small);
    const revealed: string[] = [];
    canvas.bringIntoView = (id: string) => {
      revealed.push(id);
    };
    const card = canvas.shadowRoot?.querySelector('.node[data-node-id="action_1"]');
    if (!(card instanceof HTMLElement)) throw new Error('no card');
    card.dispatchEvent(new FocusEvent('focus'));
    expect(revealed).toEqual(['action_1']);
    // A click or drag focuses the card too; the canvas must not move under the pointer.
    card.dispatchEvent(
      new PointerEvent('pointerdown', { button: 0, pointerId: 7, bubbles: true, composed: true })
    );
    card.dispatchEvent(new FocusEvent('focus'));
    expect(revealed).toEqual(['action_1']);
  });
});

describe('palette in the DOM', () => {
  const entry = (id: string, group: PaletteEntry['group'], keywords = ''): PaletteEntry => ({
    id,
    group,
    icon: 'mdi:broom',
    label: id,
    keywords,
    run: () => undefined,
  });

  async function mountPalette(entries: PaletteEntry[]): Promise<FlodePalette> {
    const palette = new FlodePalette();
    palette.entries = entries;
    palette.open = true;
    document.body.appendChild(palette);
    await palette.updateComplete;
    return palette;
  }

  it('keeps the marked row in sight and names it to screen readers', async () => {
    const palette = await mountPalette(
      Array.from({ length: 30 }, (_, i) => entry(`c${i}`, 'commands'))
    );
    const shown: string[] = [];
    for (const row of palette.shadowRoot?.querySelectorAll('.row') ?? [])
      row.scrollIntoView = () => {
        shown.push(row.id);
      };
    const body = palette.shadowRoot?.querySelector('.body');
    if (!body) throw new Error('palette has no body');
    press(body, 'ArrowDown');
    await palette.updateComplete;
    expect(shown).toEqual(['row-1']);
    const input = palette.shadowRoot?.querySelector('input');
    expect(input?.getAttribute('aria-activedescendant')).toBe('row-1');
  });

  it("lists the flow's cards only for a search", async () => {
    const palette = await mountPalette([
      entry('Kitchen', 'cards', 'Welcome light light.kitchen'),
      entry('Tidy', 'commands'),
    ]);
    const rows = () =>
      [...(palette.shadowRoot?.querySelectorAll('.row .label') ?? [])].map((el) => el.textContent);
    expect(rows()).toEqual(['Tidy']);
    palette.query = 'welcome';
    await palette.updateComplete;
    expect(rows()).toEqual(['Kitchen']);
  });

  it('closes on Escape and tells the panel', async () => {
    const palette = new FlodePalette();
    palette.entries = [
      {
        id: 'tidy',
        group: 'commands',
        icon: 'mdi:broom',
        label: t('en', 'tidy'),
        run: () => undefined,
      },
    ];
    palette.open = true;
    document.body.appendChild(palette);
    await palette.updateComplete;
    let closed = 0;
    palette.addEventListener('closed', () => {
      closed += 1;
    });
    const body = palette.shadowRoot?.querySelector('.body');
    if (!body) throw new Error('palette has no body');
    press(body, 'Escape');
    expect(closed).toBe(1);
  });
});
