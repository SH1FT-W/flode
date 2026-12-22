import type { FlowGraph } from '@flode/shared';
import { flowAxis } from '@flode/shared';
import { describe, expect, it } from 'vitest';
import {
  adoptIntoBranch,
  branchCardId,
  branchInsertAt,
  branchView,
  cardShape,
  detachBranchStep,
  endsRun,
  insertBranchStep,
  loopFrames,
  moveBranchCard,
  removeBranchStep,
  setBranchStep,
  storedPosition,
  tintCards,
  withoutStaleOffsets,
} from '../branch-view';
import { NODE_WIDTH, runsBack, withEnabledToggled } from '../flow-model';
import { flowYaml } from '../flow-yaml';
import { nodeToStep } from '../ha-step';
import { runMarks } from '../run-results';
import { type HaTrace, nodeForPath } from '../trace';

/** The automation from #27, plus a step after the choose. */
const choose = {
  choose: [
    {
      conditions: [{ condition: 'trigger', id: 'armed_home' }],
      sequence: [{ action: 'script.turn_on', target: { entity_id: 'script.test' } }],
    },
  ],
  default: [
    {
      action: 'alarm_control_panel.alarm_arm_home',
      target: { entity_id: 'alarm_control_panel.ha_alarm' },
    },
  ],
};

function flow(block: Record<string, unknown> = choose): FlowGraph {
  return {
    id: '00000000-0000-4000-8000-000000000027',
    name: 'Issue 27',
    version: 1,
    nodes: [
      {
        id: 't',
        type: 'trigger',
        position: { x: 0, y: 0 },
        data: { trigger: 'state', entity_id: 'alarm_control_panel.master' },
      },
      { id: 'b', type: 'action', position: { x: 400, y: 0 }, data: { _raw: block } },
      { id: 'n', type: 'action', position: { x: 800, y: 0 }, data: { service: 'notify.notify' } },
    ],
    edges: [
      { id: 'e1', source: 't', target: 'b' },
      { id: 'e2', source: 'b', target: 'n' },
    ],
  };
}

const option = branchCardId('b', ['choose', 0, 'sequence', 0]);
const fallback = branchCardId('b', ['default', 0]);

describe('branch view (#27)', () => {
  it('draws each option and the default as their own branch, meeting again after the block', () => {
    const view = branchView(flow());
    expect(view.branches.get('b')?.map((b) => b.label)).toEqual([
      { kind: 'option', number: 1 },
      { kind: 'default' },
    ]);
    const nodes = new Map(view.graph.nodes.map((n) => [n.id, n]));
    expect(nodes.get(option)?.data).toMatchObject({ service: 'script.turn_on' });
    expect(nodes.get(fallback)?.data).toMatchObject({
      service: 'alarm_control_panel.alarm_arm_home',
    });
    // Branch steps right of the block, the option above the default …
    const optionY = nodes.get(option)?.position.y ?? 0;
    expect(nodes.get(option)?.position.x).toBeGreaterThan(400 + NODE_WIDTH);
    expect(optionY).toBeLessThan(nodes.get(fallback)?.position.y ?? 0);
    // … and the next step moved right past them.
    expect(nodes.get('n')?.position.x).toBeGreaterThan(nodes.get(option)?.position.x ?? 0);
    const lines = view.graph.edges.map((e) => [e.source, e.sourceHandle ?? null, e.target]);
    expect(lines).toHaveLength(5);
    expect(lines).toEqual(
      expect.arrayContaining([
        ['t', null, 'b'],
        ['b', 'b0', option],
        [option, null, 'n'],
        ['b', 'b1', fallback],
        [fallback, null, 'n'],
      ])
    );
    // Both lines into `n` stand for the stored block → n connection.
    expect([...view.edgeOrigin.values()]).toEqual(['e2', 'e2']);
  });

  it('shows an empty else as its own output straight to what follows', () => {
    const view = branchView(flow({ if: [{ condition: 'state' }], then: [{ delay: 1 }] }));
    expect(view.branches.get('b')?.map((b) => b.label.kind)).toEqual(['then', 'else']);
    expect(
      view.graph.edges.filter((e) => e.target === 'n').map((e) => [e.source, e.sourceHandle])
    ).toEqual([
      [branchCardId('b', ['then', 0]), undefined],
      ['b', 'b1'],
    ]);
  });

  it('leaves flows without choose / if as they are', () => {
    const graph = flow({ delay: 1 });
    expect(branchView(graph).graph).toBe(graph);
  });

  it('writes an edited branch step back into the block and saves a plain choose', async () => {
    const graph = flow();
    const ref = branchView(graph).cards.get(option);
    if (!ref) throw new Error('no card');
    const edited = setBranchStep(graph, ref, { action: 'light.turn_on' });
    expect(edited.error).toBeNull();
    const yaml = await flowYaml(edited.graph, 'automation');
    expect(yaml).toContain('choose:');
    expect(yaml).toContain('- action: light.turn_on');
    expect(yaml).toContain('default:');
    expect(yaml).not.toContain('script.turn_on');
  });

  it('disables and re-enables a branch step from its menu (#30)', async () => {
    const graph = flow();
    const view = branchView(graph);
    const ref = view.cards.get(option);
    const card = view.graph.nodes.find((n) => n.id === option);
    if (!ref || !card) throw new Error('no card');
    const off = setBranchStep(graph, ref, withEnabledToggled(nodeToStep(card)));
    expect(off.error).toBeNull();
    const offView = branchView(off.graph);
    expect(offView.graph.nodes.find((n) => n.id === option)?.data).toMatchObject({
      enabled: false,
    });
    expect(await flowYaml(off.graph, 'automation')).toContain('enabled: false');
    const offRef = offView.cards.get(option);
    const offCard = offView.graph.nodes.find((n) => n.id === option);
    if (!offRef || !offCard) throw new Error('no card');
    const on = setBranchStep(off.graph, offRef, withEnabledToggled(nodeToStep(offCard)));
    expect(await flowYaml(on.graph, 'automation')).not.toContain('enabled');
  });

  it('takes a branch step out of its branch as a card of its own (#35)', () => {
    const graph = flow();
    const view = branchView(graph);
    const ref = view.cards.get(fallback);
    const card = view.graph.nodes.find((n) => n.id === fallback);
    if (!ref || !card) throw new Error('no card');
    const detached = detachBranchStep(graph, ref, card);
    // The block lost its default; the step is a free card where it was drawn (to be connected again).
    expect(JSON.stringify(detached.nodes.find((n) => n.id === 'b')?.data)).not.toContain('default');
    const free = detached.nodes.find((n) => n.type === 'action' && n.id !== 'b' && n.id !== 'n');
    expect(free?.data).toMatchObject({ service: 'alarm_control_panel.alarm_arm_home' });
    expect(free?.position).toEqual(card.position);
    expect(detached.edges.some((e) => e.source === free?.id || e.target === free?.id)).toBe(false);
    expect(branchView(detached).cards.has(fallback)).toBe(false);
  });

  it('adds steps with a branch’s "+" and drops an emptied default', () => {
    const graph = flow();
    const view = branchView(graph);
    // "+" on the option's card adds after it; on the default output before the first step.
    const after = branchInsertAt(view, option, null);
    expect(after?.index).toBe(1);
    const added = after && insertBranchStep(graph, after, { delay: 2 });
    expect(added?.id).toBe(branchCardId('b', ['choose', 0, 'sequence', 1]));
    expect(added?.graph.nodes[1]?.data).toMatchObject({
      _raw: { choose: [{ sequence: [{ action: 'script.turn_on' }, { delay: 2 }] }] },
    });
    const ref = view.cards.get(fallback);
    if (!ref) throw new Error('no card');
    const removed = removeBranchStep(graph, ref);
    expect(removed.nodes[1]?.data).toEqual({ _raw: { choose: choose.choose } });
    // The empty default still has its output; "+" there brings `default:` back.
    const empty = branchView(removed);
    const insert = branchInsertAt(empty, 'b', 'b1');
    const back = insert && insertBranchStep(removed, insert, { delay: 3 });
    expect(back?.graph.nodes[1]?.data).toEqual({
      _raw: { choose: choose.choose, default: [{ delay: 3 }] },
    });
  });

  it('pulls a free card into the branch a connection was dragged from (#36)', () => {
    const graph = flow();
    // A free card and a plain chain after it.
    const free: FlowGraph = {
      ...graph,
      nodes: [
        ...graph.nodes,
        { id: 'f', type: 'action', position: { x: 400, y: 300 }, data: { delay: 5 } },
        { id: 'g', type: 'action', position: { x: 800, y: 300 }, data: { delay: 6 } },
      ],
      edges: [...graph.edges, { id: 'e3', source: 'f', target: 'g' }],
    };
    const view = branchView(free);
    // From the default output (its "+" adds before the first step): the chain goes in there, the cards are gone.
    const at = branchInsertAt(view, 'b', 'b1');
    const adopted = at && adoptIntoBranch(free, at, 'f');
    expect(adopted?.nodes.map((n) => n.id)).toEqual(['t', 'b', 'n']);
    expect(adopted?.edges.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(adopted?.nodes[1]?.data).toMatchObject({
      _raw: {
        default: [{ delay: 5 }, { delay: 6 }, { action: 'alarm_control_panel.alarm_arm_home' }],
      },
    });
    // From the option's card: after it.
    const after = branchInsertAt(view, option, null);
    const appended = after && adoptIntoBranch(free, after, 'f');
    expect(appended?.nodes[1]?.data).toMatchObject({
      _raw: { choose: [{ sequence: [{ action: 'script.turn_on' }, { delay: 5 }, { delay: 6 }] }] },
    });
    // A card in the middle of a chain is tied to what leads to it.
    expect(after && adoptIntoBranch(free, after, 'g')).toBeNull();
    // Not adoptable: the block itself, a trigger, a card something leads to, a chain that forks.
    expect(at && adoptIntoBranch(free, at, 'b')).toBeNull();
    expect(at && adoptIntoBranch(free, at, 't')).toBeNull();
    expect(at && adoptIntoBranch(free, at, 'n')).toBeNull();
    const forked: FlowGraph = {
      ...free,
      edges: [...free.edges, { id: 'e4', source: 'f', target: 'n' }],
    };
    expect(at && adoptIntoBranch(forked, at, 'f')).toBeNull();
  });

  it('stores drawn positions unshifted', () => {
    const view = branchView(flow());
    const drawn = view.graph.nodes.find((n) => n.id === 'n')?.position ?? { x: 0, y: 0 };
    expect(storedPosition(view, 'n', drawn)).toEqual({ x: 800, y: 0 });
  });

  it('marks the branch a run took, and only that one', () => {
    const trace: HaTrace = {
      run_id: '1',
      state: 'stopped',
      timestamp: { start: '' },
      context: { id: 'c' },
      config: {},
      trace: {
        'trigger/0': [{ path: 'trigger/0', timestamp: '' }],
        'action/0': [{ path: 'action/0', timestamp: '' }],
        'action/0/choose/0': [
          { path: 'action/0/choose/0', timestamp: '', result: { result: true } },
        ],
        'action/0/choose/0/sequence/0': [{ path: 'action/0/choose/0/sequence/0', timestamp: '' }],
        'action/1': [{ path: 'action/1', timestamp: '' }],
      },
    };
    const marks = runMarks(flow(), 'automation', trace);
    expect(marks.get(option)).toBe('done');
    expect(marks.has(fallback)).toBe(false);
    expect(marks.get('b')).toBe('done');
    expect(nodeForPath(flow(), 'automation', 'action/0/choose/0/sequence/0')).toBe(option);
    expect(nodeForPath(flow(), 'automation', 'action/0/choose/0')).toBe('b');
  });

  /** The automation from the follow-up on #27: a choose in the else of an if. */
  const nested = {
    if: [{ condition: 'state', entity_id: 'switch.x', state: 'on' }],
    then: [{ action: 'climate.set_fan_mode' }],
    else: [
      { action: 'climate.set_fan_mode' },
      {
        choose: [
          { conditions: [{ condition: 'state' }], sequence: [{ delay: 1 }] },
          { conditions: [{ condition: 'state' }], sequence: [{ delay: 2 }, { delay: 3 }] },
        ],
      },
    ],
  };
  const inner = branchCardId('b', ['else', 1]);
  const innerFirst = branchCardId('b', ['else', 1, 'choose', 0, 'sequence', 0]);
  const innerSecond = branchCardId('b', ['else', 1, 'choose', 1, 'sequence', 0]);

  it('expands a choose nested in a branch into its own outputs', () => {
    const view = branchView(flow(nested));
    expect(view.branches.get(inner)?.map((b) => b.label.kind)).toEqual([
      'option',
      'option',
      'default',
    ]);
    expect(view.cards.get(innerFirst)).toMatchObject({ blockId: 'b', parentId: inner });
    const nodes = new Map(view.graph.nodes.map((n) => [n.id, n]));
    expect(nodes.get(innerFirst)?.position.x).toBeGreaterThan(nodes.get(inner)?.position.x ?? 0);
    expect(nodes.get(innerFirst)?.position.y).toBeLessThan(nodes.get(innerSecond)?.position.y ?? 0);
    // The step after the if sits right of the widest branch (else → choose → two steps).
    expect(nodes.get('n')?.position.x).toBeGreaterThan(
      nodes.get(branchCardId('b', ['else', 1, 'choose', 1, 'sequence', 1]))?.position.x ?? 0
    );
    // The inner branches meet at the inner block's "+" (the empty default straight
    // from its output); from there one line goes on to `n`.
    const innerTail = view.tails.get(inner);
    expect(innerTail?.through).toBe(true);
    expect(innerTail?.exits.map((e) => [e.source, e.sourceHandle])).toEqual(
      expect.arrayContaining([
        [innerFirst, undefined],
        [branchCardId('b', ['else', 1, 'choose', 1, 'sequence', 1]), undefined],
        [inner, 'b2'],
      ])
    );
    const intoN = view.graph.edges.filter((e) => e.target === 'n');
    expect(intoN.map((e) => [e.source, e.sourceHandle])).toEqual([
      [branchCardId('b', ['then', 0]), undefined],
      [inner, undefined],
    ]);
    expect(view.start.get(intoN[1]?.id ?? '')).toEqual(innerTail?.at);
    expect(new Set(view.edgeOrigin.values())).toEqual(new Set(['e2']));
  });

  it('adds into and removes from a nested branch', () => {
    const graph = flow(nested);
    const view = branchView(graph);
    const at = branchInsertAt(view, inner, 'b2');
    expect(at).toMatchObject({ blockId: 'b', index: 0 });
    const added = at && insertBranchStep(graph, at, { delay: 9 });
    expect(added?.id).toBe(branchCardId('b', ['else', 1, 'default', 0]));
    const ref = view.cards.get(innerFirst);
    if (!ref) throw new Error('no card');
    expect(removeBranchStep(graph, ref).nodes[1]?.data).toMatchObject({
      _raw: {
        else: [{}, { choose: [{ sequence: [] }, { sequence: [{ delay: 2 }, { delay: 3 }] }] }],
      },
    });
  });

  it('marks steps of a nested branch in a run', () => {
    expect(nodeForPath(flow(nested), 'automation', 'action/0/else/1/choose/1/sequence/0')).toBe(
      innerSecond
    );
    expect(nodeForPath(flow(nested), 'automation', 'action/0/else/1/choose/1')).toBe(inner);
  });

  it('moves a branch card on its own and keeps the move when steps are added before it', () => {
    const graph = flow(nested);
    const view = branchView(graph);
    const drawn = (v: typeof view, id: string) =>
      v.graph.nodes.find((n) => n.id === id)?.position ?? { x: 0, y: 0 };
    const before = drawn(view, inner);
    const moved = moveBranchCard(graph, view, inner, { x: before.x + 40, y: before.y + 200 });
    expect(moved.branchOffsets).toEqual({ [inner]: { x: 40, y: 200 } });
    const after = branchView(moved);
    expect(drawn(after, inner)).toEqual({ x: before.x + 40, y: before.y + 200 });
    // Its branch steps follow it; other cards and the block stay put.
    expect(drawn(after, innerFirst).y).toBe(drawn(view, innerFirst).y + 200);
    expect(drawn(after, branchCardId('b', ['else', 0]))).toEqual(
      drawn(view, branchCardId('b', ['else', 0]))
    );
    // A step added in front renumbers the card — its offset goes along.
    const at = branchInsertAt(after, 'b', 'b1');
    const added = at && insertBranchStep(moved, at, { delay: 0 });
    expect(added?.graph.branchOffsets).toEqual({
      [branchCardId('b', ['else', 2])]: { x: 40, y: 200 },
    });
    // Removing it drops the offset; moving back home stores nothing.
    const ref = after.cards.get(inner);
    if (!ref) throw new Error('no card');
    expect(removeBranchStep(moved, ref).branchOffsets).toBeUndefined();
    expect(moveBranchCard(moved, after, inner, before).branchOffsets).toBeUndefined();
    expect(
      withoutStaleOffsets({ ...moved, branchOffsets: { 'b::else.7': { x: 1, y: 1 } } })
    ).not.toHaveProperty('branchOffsets');
  });

  it('saves moved branch cards in the layout metadata, not in the steps', async () => {
    const graph = { ...flow(nested), branchOffsets: { [inner]: { x: 40, y: 200 } } };
    const yaml = await flowYaml(graph, 'automation');
    expect(yaml).not.toContain('branch_offsets');
    const { FlowTranspiler, buildAutomationSaveConfig } = await import('@flode/transpiler');
    const saved = buildAutomationSaveConfig(new FlowTranspiler(), graph, {
      alias: 'x',
      description: '',
    });
    expect(saved.config?.variables).toMatchObject({
      _flode_metadata: { branch_offsets: { [inner]: { x: 40, y: 200 } } },
    });
  });
});

describe('stop in a branch (#38)', () => {
  /** The automation from #38: option 1 stops the run, the default goes on to what follows. */
  const stopping = (stop: Record<string, unknown>) => ({
    choose: [
      {
        conditions: [{ condition: 'state', entity_id: 'switch.pump', state: 'on' }],
        sequence: [{ action: 'notify.notify' }, stop],
      },
    ],
  });
  const stopCard = branchCardId('b', ['choose', 0, 'sequence', 1]);
  const lines = (graph: FlowGraph) =>
    graph.edges.map((e) => [e.source, e.sourceHandle ?? null, e.target]);
  const cardIn = (graph: FlowGraph, id: string) => {
    const card = graph.nodes.find((n) => n.id === id);
    if (!card) throw new Error(`no card ${id}`);
    return card;
  };
  /** The flow with the node `id` replaced by an action with `data`. */
  const withData = (block: Record<string, unknown>, id: string, data: Record<string, unknown>) => {
    const graph = flow(block);
    return {
      ...graph,
      nodes: graph.nodes.map((n) =>
        n.id === id ? { id, type: 'action' as const, position: n.position, data } : n
      ),
    };
  };

  it('draws no line from a stop last in its branch, the other branch still meets what follows', () => {
    const view = branchView(flow(stopping({ stop: 'Pump already on' })));
    expect(lines(view.graph).filter(([source]) => source === stopCard)).toEqual([]);
    expect(lines(view.graph)).toEqual(expect.arrayContaining([['b', 'b1', 'n']]));
    const card = cardIn(view.graph, stopCard);
    expect(endsRun(view, card)).toBe('done');
    expect(cardShape(view, card).handles).toEqual([]);
  });

  it('tells a stop with error: true apart', () => {
    const view = branchView(flow(stopping({ stop: 'Failed', error: true })));
    expect(endsRun(view, cardIn(view.graph, stopCard))).toBe('error');
  });

  it('keeps the line from a disabled stop: the run goes on', () => {
    const view = branchView(flow(stopping({ stop: 'Pump already on', enabled: false })));
    expect(lines(view.graph)).toEqual(expect.arrayContaining([[stopCard, null, 'n']]));
    expect(endsRun(view, cardIn(view.graph, stopCard))).toBeNull();
  });

  it('keeps the lines of a stop inside a disabled block', () => {
    const view = branchView(
      withData(choose, 'b', { _raw: stopping({ stop: 'x' }), enabled: false })
    );
    expect(lines(view.graph)).toEqual(expect.arrayContaining([[stopCard, null, 'n']]));
  });

  it('keeps the line from a stop with steps after it in its branch', () => {
    const block = stopping({ stop: 'early' });
    block.choose[0]?.sequence.push({ action: 'notify.notify' });
    const view = branchView(flow(block));
    expect(lines(view.graph)).toEqual(
      expect.arrayContaining([[stopCard, null, branchCardId('b', ['choose', 0, 'sequence', 2])]])
    );
  });

  it('ends an outer branch whose last block stops in every branch, without a "+" after it', () => {
    const block = stopping({ if: [], then: [{ stop: 'a' }], else: [{ stop: 'b' }] });
    const view = branchView(flow(block));
    const nested = stopCard;
    // Only the lines into its own branches leave it, none on to what follows.
    expect(lines(view.graph).filter(([source, handle]) => source === nested && !handle)).toEqual(
      []
    );
    expect(view.tails.has(nested)).toBe(false);
    expect(lines(view.graph)).toEqual(expect.arrayContaining([['b', 'b1', 'n']]));
    for (const tail of view.tails.values()) expect(Number.isFinite(tail.at.x)).toBe(true);
  });

  it('keeps the lines when every branch stops but a step still follows the block', () => {
    const block = {
      if: [{ condition: 'state', entity_id: 'switch.pump', state: 'on' }],
      then: [{ stop: 'a' }],
      else: [{ stop: 'b' }],
    };
    const view = branchView(flow(block));
    expect(lines(view.graph)).toEqual(
      expect.arrayContaining([
        [branchCardId('b', ['then', 0]), null, 'n'],
        [branchCardId('b', ['else', 0]), null, 'n'],
      ])
    );
    expect(view.ends.size).toBe(0);
  });

  it('reads a pass-through stop switched back on as ending the run', () => {
    const graph = withData(choose, 'n', { _raw: { stop: 'done', enabled: false } });
    const view = branchView(graph);
    expect(endsRun(view, cardIn(view.graph, 'n'))).toBe('done');
    const off = branchView(withData(choose, 'n', { _raw: { stop: 'done' }, enabled: false }));
    expect(endsRun(off, cardIn(off.graph, 'n'))).toBeNull();
  });

  it('saves the block unchanged', async () => {
    const block = stopping({ stop: 'Pump already on', error: true });
    const yaml = await flowYaml(flow(block), 'automation');
    expect(yaml).toContain('stop: Pump already on');
    expect(yaml).toContain('error: true');
  });

  it('ends a flow card stop nothing follows, not one with a line out', () => {
    const view = branchView(withData(choose, 'n', { stop: 'done' }));
    expect(endsRun(view, cardIn(view.graph, 'n'))).toBe('done');
    const early = branchView(withData(choose, 'b', { stop: 'early' }));
    expect(endsRun(early, cardIn(early.graph, 'b'))).toBeNull();
  });
});

describe('parallel block (#39)', () => {
  /** The automation from #39: one step of its own, a sequence, another step. */
  const parallel = {
    parallel: [
      { action: 'light.turn_on', target: { entity_id: 'light.bed_light' } },
      { sequence: [{ delay: { seconds: 2 } }, { action: 'light.turn_on' }], alias: 'Küche' },
      { action: 'notify.notify' },
    ],
  };
  const single = branchCardId('b', ['parallel', 0]);
  const sequenceFirst = branchCardId('b', ['parallel', 1, 'sequence', 0]);
  const sequenceSecond = branchCardId('b', ['parallel', 1, 'sequence', 1]);
  const third = branchCardId('b', ['parallel', 2]);

  it('draws each parallel item as its own branch, meeting again after the block', () => {
    const view = branchView(flow(parallel));
    expect(view.branches.get('b')?.map((b) => b.label)).toEqual([
      { kind: 'parallel', number: 1 },
      { kind: 'parallel', number: 2, alias: 'Küche' },
      { kind: 'parallel', number: 3 },
    ]);
    expect(view.branches.get('b')?.map((b) => b.cards)).toEqual([
      [single],
      [sequenceFirst, sequenceSecond],
      [third],
    ]);
    expect(view.graph.nodes.find((n) => n.id === single)?.data).toMatchObject({
      service: 'light.turn_on',
    });
    // Every branch leads on to the step after the block.
    const intoNext = view.graph.edges.filter((e) => e.target === 'n').map((e) => e.source);
    expect(intoNext.sort()).toEqual([sequenceSecond, single, third].sort());
    const block = view.graph.nodes.find((n) => n.id === 'b');
    if (!block) throw new Error('no block');
    expect(cardShape(view, block).handles).toEqual(['b0', 'b1', 'b2']);
  });

  it('leaves a parallel without a list as one card', () => {
    const graph = flow({ parallel: { action: 'light.turn_on' } });
    expect(branchView(graph).graph).toBe(graph);
  });

  it('writes an edited step back and saves the parallel block unchanged otherwise', async () => {
    const graph = flow(parallel);
    const ref = branchView(graph).cards.get(single);
    if (!ref) throw new Error('no card');
    const edited = setBranchStep(graph, ref, { action: 'light.turn_off' });
    expect(edited.error).toBeNull();
    expect(edited.graph.nodes[1]?.data).toMatchObject({
      _raw: {
        parallel: [{ action: 'light.turn_off' }, parallel.parallel[1], parallel.parallel[2]],
      },
    });
    const yaml = await flowYaml(flow(parallel), 'automation');
    expect(yaml).toContain('parallel:');
    expect(yaml).toContain('sequence:');
  });

  it('turns a single step into a sequence when a step is added after it', () => {
    const graph = flow(parallel);
    const view = branchView(graph);
    const at = branchInsertAt(view, single, null);
    const added = at && insertBranchStep(graph, at, { delay: 1 });
    expect(added?.id).toBe(branchCardId('b', ['parallel', 0, 'sequence', 1]));
    expect(added?.graph.nodes[1]?.data).toMatchObject({
      _raw: {
        parallel: [{ sequence: [parallel.parallel[0], { delay: 1 }] }, {}, {}],
      },
    });
  });

  it('drops a branch whose last step is removed, the ones after move up', () => {
    const view = branchView(flow(parallel));
    const graph = {
      ...flow(parallel),
      branchOffsets: { [single]: { x: 0, y: 50 }, [third]: { x: 10, y: 0 } },
    };
    const ref = view.cards.get(single);
    if (!ref) throw new Error('no card');
    const removed = removeBranchStep(graph, ref);
    expect(removed.nodes[1]?.data).toMatchObject({
      _raw: {
        parallel: [parallel.parallel[1], parallel.parallel[2]],
      },
    });
    expect(removed.branchOffsets).toEqual({
      [branchCardId('b', ['parallel', 1])]: { x: 10, y: 0 },
    });
  });

  it('keeps a moved single step where it was when it becomes a sequence', () => {
    const graph = { ...flow(parallel), branchOffsets: { [single]: { x: 0, y: 50 } } };
    const at = branchInsertAt(branchView(graph), 'b', 'b0');
    const added = at && insertBranchStep(graph, at, { delay: 1 });
    expect(added?.graph.branchOffsets).toEqual({
      [branchCardId('b', ['parallel', 0, 'sequence', 1])]: { x: 0, y: 50 },
    });
  });

  it('pulls a chain of free cards into a single step as one sequence', () => {
    const graph = flow(parallel);
    const free: FlowGraph = {
      ...graph,
      nodes: [
        ...graph.nodes,
        { id: 'f', type: 'action', position: { x: 0, y: 400 }, data: { service: 'a.one' } },
        { id: 'g', type: 'action', position: { x: 400, y: 400 }, data: { service: 'a.two' } },
      ],
      edges: [...graph.edges, { id: 'fg', source: 'f', target: 'g' }],
    };
    const at = branchInsertAt(branchView(free), single, null);
    const adopted = at && adoptIntoBranch(free, at, 'f');
    expect(adopted?.nodes.find((n) => n.id === 'b')?.data).toMatchObject({
      _raw: {
        parallel: [
          {
            sequence: [parallel.parallel[0], { action: 'a.one' }, { action: 'a.two' }],
          },
          {},
          {},
        ],
      },
    });
  });

  it('marks the parallel steps a run went through', () => {
    const trace: HaTrace = {
      run_id: '1',
      state: 'stopped',
      timestamp: { start: '' },
      context: { id: 'c' },
      config: {},
      trace: {
        'trigger/0': [{ path: 'trigger/0', timestamp: '' }],
        'action/0': [{ path: 'action/0', timestamp: '' }],
        'action/0/parallel/0': [{ path: 'action/0/parallel/0', timestamp: '' }],
        'action/0/parallel/1/sequence/0': [
          { path: 'action/0/parallel/1/sequence/0', timestamp: '' },
        ],
      },
    };
    const marks = runMarks(flow(parallel), 'automation', trace);
    expect(marks.get(single)).toBe('done');
    expect(marks.get(sequenceFirst)).toBe('done');
    expect(marks.has(sequenceSecond)).toBe(false);
    expect(marks.get('b')).toBe('done');
  });
});

describe('blocks nested at the end of a branch (#28)', () => {
  /** From "Bug Report FLODE Parsing Test Ultimate Complex": choose → if → choose, each last in its branch. */
  const deep = {
    choose: [
      { conditions: [], sequence: [{ action: 'script.turn_on' }] },
      {
        conditions: [],
        sequence: [
          {
            if: [],
            then: [{ choose: [{ conditions: [], sequence: [{ action: 'script.deep' }] }] }],
            else: [{ action: 'light.turn_off' }],
          },
        ],
      },
    ],
  };

  it('keeps every line into the next card a plain curve, however deep', () => {
    for (const block of [
      deep,
      { if: [], then: [deep] },
      { if: [], then: [{ if: [], then: [deep] }] },
    ]) {
      const view = branchView(flow(block));
      const next = view.graph.nodes.find((n) => n.id === 'n');
      if (!next) throw new Error('no card');
      const starts = view.graph.edges
        .filter((e) => e.target === 'n')
        .map((e) => view.start.get(e.id))
        .filter((p) => p !== undefined);
      expect(starts.length).toBeGreaterThan(0);
      for (const start of starts)
        expect(runsBack(flowAxis(view.graph), start, next.position)).toBe(false);
    }
  });

  it('puts the "+" of each nested block after the one inside it', () => {
    const view = branchView(flow(deep));
    const inner = view.tails.get(branchCardId('b', ['choose', 1, 'sequence', 0, 'then', 0]));
    const outer = view.tails.get(branchCardId('b', ['choose', 1, 'sequence', 0]));
    expect(inner && outer && outer.at.x > inner.at.x).toBe(true);
  });
});

describe('tinted cards (#28)', () => {
  it('tints flow and branch cards, and takes the colour off again', () => {
    const tinted = tintCards(flow(), ['n', option], 'purple');
    expect(tinted.cardColors).toEqual({ n: 'purple', [option]: 'purple' });
    expect(tintCards(tinted, ['n', option], null).cardColors).toBeUndefined();
  });

  it('moves a branch card’s colour along when a step is added before it, and drops it with the step', () => {
    const graph = tintCards(flow(), [option], 'red');
    const at = branchInsertAt(branchView(graph), 'b', 'b0');
    const added = at && insertBranchStep(graph, at, { delay: 1 });
    expect(added?.graph.cardColors).toEqual({
      [branchCardId('b', ['choose', 0, 'sequence', 1])]: 'red',
    });
    const ref = branchView(graph).cards.get(option);
    if (!ref) throw new Error('no card');
    expect(removeBranchStep(graph, ref).cardColors).toBeUndefined();
  });

  it('forgets colours of cards that are gone when saving', () => {
    const graph = tintCards(flow(), ['n', 'gone'], 'blue');
    expect(withoutStaleOffsets(graph).cardColors).toEqual({ n: 'blue' });
  });
});

describe('repeat block (#42)', () => {
  const repeat = {
    repeat: {
      for_each: '{{ all_devices }}',
      sequence: [
        { action: 'notify.{{ repeat.item }}', data: { message: '{{ message }}' } },
        { delay: 1 },
      ],
    },
  };
  const first = branchCardId('b', ['repeat', 'sequence', 0]);
  const second = branchCardId('b', ['repeat', 'sequence', 1]);

  it('draws the steps of the loop, the flow going on after them', () => {
    const view = branchView(flow(repeat));
    expect(view.branches.get('b')?.map((b) => b.label)).toEqual([{ kind: 'repeat' }]);
    const nodes = new Map(view.graph.nodes.map((n) => [n.id, n]));
    expect(nodes.get(first)?.data).toMatchObject({ service: 'notify.{{ repeat.item }}' });
    expect(nodes.get(second)).toBeDefined();
    expect(nodes.get('n')?.position.x).toBeGreaterThan(nodes.get(second)?.position.x ?? 0);
    const lines = view.graph.edges.map((e) => [e.source, e.sourceHandle ?? null, e.target]);
    expect(lines).toEqual(
      expect.arrayContaining([
        ['b', 'b0', first],
        [first, null, second],
        [second, null, 'n'],
      ])
    );
  });

  it.each([
    ['count', { count: 3 }],
    ['while', { while: [{ condition: 'state', entity_id: 'a.b', state: 'on' }] }],
    ['until', { until: [{ condition: 'state', entity_id: 'a.b', state: 'on' }] }],
  ])('expands a %s loop too', (_name, loop) => {
    const view = branchView(flow({ repeat: { ...loop, sequence: [{ delay: 1 }] } }));
    expect(view.cards.has(branchCardId('b', ['repeat', 'sequence', 0]))).toBe(true);
  });

  it('expands a repeat nested in a branch', () => {
    const view = branchView(flow({ if: [], then: [repeat] }));
    expect(view.cards.has(branchCardId('b', ['then', 0, 'repeat', 'sequence', 0]))).toBe(true);
  });

  it('leaves a repeat without a list of steps as one card', () => {
    expect(branchView(flow({ repeat: { count: 2 } })).branches.size).toBe(0);
  });

  it('writes an edited step back and saves the block unchanged otherwise', async () => {
    const graph = flow(repeat);
    const ref = branchView(graph).cards.get(second);
    if (!ref) throw new Error('no card');
    const { graph: next } = setBranchStep(graph, ref, { delay: 9 });
    expect(next.nodes.find((n) => n.id === 'b')?.data).toEqual({
      _raw: { repeat: { ...repeat.repeat, sequence: [repeat.repeat.sequence[0], { delay: 9 }] } },
    });
    const yaml = await flowYaml(graph, 'automation');
    expect(yaml).toContain('for_each:');
  });

  it('adds a step inside the loop', () => {
    const graph = flow(repeat);
    const at = branchInsertAt(branchView(graph), 'b', 'b0');
    if (!at) throw new Error('no place');
    const { id, graph: next } = insertBranchStep(graph, at, { delay: 5 });
    expect(id).toBe(first);
    const step = nodeToStep(next.nodes.find((n) => n.id === 'b') ?? graph.nodes[0]);
    expect(step).toMatchObject({ repeat: { sequence: [{ delay: 5 }, {}, {}] } });
  });

  it('keeps what follows connected when the loop ends in a stop: it may run zero times', () => {
    const view = branchView(flow({ repeat: { count: 2, sequence: [{ stop: 'done' }] } }));
    const stop = branchCardId('b', ['repeat', 'sequence', 0]);
    expect(view.ends.size).toBe(0);
    expect(view.graph.edges.some((e) => e.source === stop && e.target === 'n')).toBe(true);
  });

  describe('frame around the steps of the loop (#44)', () => {
    type Box = { x: number; y: number; width: number; height: number };
    const boxOf = (view: ReturnType<typeof branchView>, id: string): Box => {
      const node = view.graph.nodes.find((n) => n.id === id);
      if (!node) throw new Error(`no card ${id}`);
      return { ...node.position, width: NODE_WIDTH, height: cardShape(view, node).height };
    };
    const inside = (inner: Box, outer: Box) =>
      inner.x > outer.x &&
      inner.y > outer.y &&
      inner.x + inner.width < outer.x + outer.width &&
      inner.y + inner.height < outer.y + outer.height;
    const overlaps = (a: Box, b: Box) =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

    it.each([
      'right',
      'down',
    ] as const)('holds the loop steps and not the block or what follows (%s)', (direction) => {
      const view = branchView({ ...flow(repeat), direction });
      const frames = loopFrames(view);
      expect(frames.map((f) => f.blockId)).toEqual(['b']);
      const [frame] = frames;
      if (!frame) throw new Error('no frame');
      expect(inside(boxOf(view, first), frame)).toBe(true);
      expect(inside(boxOf(view, second), frame)).toBe(true);
      expect(overlaps(boxOf(view, 'b'), frame)).toBe(false);
      expect(overlaps(boxOf(view, 'n'), frame)).toBe(false);
    });

    it('puts a loop nested in a loop in a frame of its own, inside the outer one', () => {
      const nested = { repeat: { count: 2, sequence: [{ delay: 1 }, repeat] } };
      const view = branchView({ ...flow(nested), direction: 'down' });
      const frames = loopFrames(view);
      const inner = branchCardId('b', ['repeat', 'sequence', 1]);
      expect(frames.map((f) => f.blockId)).toEqual(['b', inner]);
      const [outer, own] = frames;
      if (!outer || !own) throw new Error('no frames');
      expect(inside(own, outer)).toBe(true);
      expect(inside(boxOf(view, inner), outer)).toBe(true);
      expect(overlaps(boxOf(view, inner), own)).toBe(false);
    });

    it('draws none for other blocks or an empty loop', () => {
      expect(loopFrames(branchView(flow()))).toEqual([]);
      expect(loopFrames(branchView(flow({ if: [], then: [{ delay: 1 }] })))).toEqual([]);
      expect(loopFrames(branchView(flow({ repeat: { count: 2, sequence: [] } })))).toEqual([]);
    });

    it('frames a loop nested in the branch of an if', () => {
      const view = branchView(flow({ if: [], then: [repeat] }));
      const loop = branchCardId('b', ['then', 0]);
      expect(loopFrames(view).map((f) => f.blockId)).toEqual([loop]);
    });
  });

  it('marks the steps of the loop a run went through', () => {
    const trace: HaTrace = {
      run_id: '1',
      state: 'stopped',
      timestamp: { start: '' },
      context: { id: 'c' },
      config: {},
      trace: {
        'trigger/0': [{ path: 'trigger/0', timestamp: '' }],
        'action/0': [{ path: 'action/0', timestamp: '' }],
        'action/0/repeat/sequence/0': [{ path: 'action/0/repeat/sequence/0', timestamp: '' }],
      },
    };
    const marks = runMarks(flow(repeat), 'automation', trace);
    expect(marks.get(first)).toBe('done');
    expect(marks.has(second)).toBe(false);
  });
});
