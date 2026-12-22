/**
 * The layout is kept outside the YAML. Whatever layout meets an automation
 * (none, its own, one of another version of it or of another automation), the
 * steps must come back unchanged: a layout only decides where the cards are.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isPlainObject, splitLayout } from '@flode/shared';
import { describe, expect, it } from 'vitest';
import { FlowTranspiler } from '../FlowTranspiler';
import { firstDifference, internalKeysIn, normalizeHaConfig } from '../ha-equal';
import { buildAutomationSaveConfig } from '../save-config';
import { parseScript, transpileScript } from '../script';
import { dumpHaYaml, loadHaYaml } from '../yaml';

const REPO = join(__dirname, '../../../..');
const transpiler = new FlowTranspiler();

interface Flow {
  name: string;
  config: Record<string, unknown>;
  kind: 'automation' | 'script';
}

const FLOWS: Flow[] = ['__tests__/yaml-automation-fixtures', 'dev/gate/flows'].flatMap((dir) =>
  readdirSync(join(REPO, dir))
    .filter((name) => name.endsWith('.yaml'))
    .sort()
    .map((name) => {
      const loaded = loadHaYaml(readFileSync(join(REPO, dir, name), 'utf8'));
      const config = Array.isArray(loaded) ? loaded[0] : loaded;
      if (!isPlainObject(config)) throw new Error(`${name}: not a mapping`);
      return { name, config, kind: 'sequence' in config ? 'script' : 'automation' };
    })
);

async function open(flow: Pick<Flow, 'config' | 'kind'>, layout?: unknown) {
  // Placeholder positions instead of the slow import layout: this is about the steps.
  const options = { keepBlocks: true, deferLayout: true, layout };
  const parsed =
    flow.kind === 'script'
      ? await parseScript(transpiler, flow.config, options)
      : await transpiler.fromYaml(dumpHaYaml(flow.config), options);
  expect(parsed.errors ?? []).toEqual([]);
  if (!parsed.graph) throw new Error('no graph');
  return parsed.graph;
}

function save(graph: Awaited<ReturnType<typeof open>>, kind: Flow['kind']) {
  const saved =
    kind === 'script'
      ? transpileScript(transpiler, graph)
      : buildAutomationSaveConfig(transpiler, graph, {
          alias: graph.name,
          description: graph.description ?? '',
        });
  expect(saved.errors ?? []).toEqual([]);
  if (!saved.config) throw new Error('no config');
  const split = splitLayout(saved.config);
  expect(split.hadBlock).toBe(true);
  return split;
}

/** Steps and connections of a flow, whatever its cards are called and wherever they are. */
function shapeOf(graph: Awaited<ReturnType<typeof open>>) {
  const index = new Map(graph.nodes.map((node, i) => [node.id, i]));
  return {
    nodes: graph.nodes.map(({ type, data }) => ({ type, data })),
    edges: graph.edges
      .map((e) => `${index.get(e.source)}>${index.get(e.target)}:${e.sourceHandle ?? ''}`)
      .sort(),
  };
}

const positions = (graph: Awaited<ReturnType<typeof open>>) =>
  Object.fromEntries(graph.nodes.map((node) => [node.id, node.position]));

describe('a saved flow has no trace of FLODE and opens again without a layout', () => {
  for (const flow of FLOWS) {
    it(flow.name, async () => {
      const first = await open(flow);
      const { config, layout } = save(first, flow.kind);
      expect(JSON.stringify(config)).not.toMatch(/_flode|_cafe/);
      expect(config).not.toHaveProperty('variables._flode_metadata');
      if (isPlainObject(config.variables)) expect(config.variables).not.toEqual({});
      expect(internalKeysIn(config)).toEqual([]);

      // Its own layout from outside: every card where it was.
      const again = await open({ ...flow, config }, layout);
      const reread = splitLayout(save(again, flow.kind).config).config;
      expect(normalizeHaConfig(reread)).toEqual(normalizeHaConfig(config));

      // No layout at all (file deleted, FLODE installed anew): same steps, same lines.
      const bare = await open({ ...flow, config });
      expect(shapeOf(bare)).toEqual(shapeOf(again));
      expect(
        firstDifference(normalizeHaConfig(config), normalizeHaConfig(save(bare, flow.kind).config))
      ).toBeNull();
    });
  }
});

describe('a layout that belongs to something else changes no step', () => {
  // Every flow under the layouts of several others, and of its own with a step missing.
  FLOWS.forEach((flow, index) => {
    it(flow.name, async () => {
      const { config, layout } = save(await open(flow), flow.kind);
      const expected = shapeOf(await open({ ...flow, config }));
      const others = [1, 7, 19, 31].map((step) => FLOWS[(index + step) % FLOWS.length]);
      const foreign = [];
      for (const other of others) {
        if (other) foreign.push(save(await open(other), other.kind).layout);
      }
      const ids = Object.keys((layout?.nodes as Record<string, unknown>) ?? {});
      const shuffled = {
        ...layout,
        strategy: layout?.strategy === 'native' ? 'state-machine' : 'native',
        steps: Object.fromEntries(
          Object.keys((layout?.steps as Record<string, unknown>) ?? {}).map((path, i) => [
            path,
            ids[(i + 1) % ids.length],
          ])
        ),
      };
      for (const wrong of [...foreign, shuffled]) {
        const graph = await open({ ...flow, config }, wrong);
        expect(shapeOf(graph)).toEqual(expected);
        expect(
          firstDifference(
            normalizeHaConfig(config),
            normalizeHaConfig(save(graph, flow.kind).config)
          )
        ).toBeNull();
      }
    });
  });
});

describe('which layout counts', () => {
  const step = (x: number) => ({
    version: 1,
    nodes: { t: { x, y: 0 }, a: { x: x + 300, y: 0 } },
    steps: { 'trigger/0': 't', 'action/0': 'a' },
    graph_id: '3f2c7b1e-1111-4222-8333-444455556666',
    graph_version: 1,
    strategy: 'native',
  });
  const automation = (variables?: Record<string, unknown>) => ({
    kind: 'automation' as const,
    config: {
      alias: 'A',
      triggers: [{ trigger: 'homeassistant', event: 'start' }],
      actions: [{ delay: 1 }],
      ...(variables ? { variables } : {}),
    },
  });

  it('takes the stored one when the YAML has none', async () => {
    expect(positions(await open(automation(), step(50)))).toEqual({
      t: { x: 50, y: 0 },
      a: { x: 350, y: 0 },
    });
  });

  it.each([
    '_flode_metadata',
    '_cafe_metadata',
  ])('takes a readable %s before the stored one', async (name) => {
    const graph = await open(automation({ [name]: step(7), mine: 1 }), step(50));
    expect(positions(graph).t).toEqual({ x: 7, y: 0 });
    expect(graph.userVariables).toEqual({ mine: 1 });
  });

  it('takes the stored one when the block is unreadable', async () => {
    const graph = await open(automation({ _flode_metadata: { version: 'x' } }), step(50));
    expect(positions(graph).t).toEqual({ x: 50, y: 0 });
    expect(graph.userVariables).toBeUndefined();
  });

  it.each([null, 'x', [], { nodes: { t: { x: '1' } } }])('ignores a stored %j', async (stored) => {
    const graph = await open(automation(), stored);
    expect(graph.nodes).toHaveLength(2);
  });

  it('does not give a trigger the id of a state machine step', async () => {
    const machine = FLOWS.find((flow) => flow.name === '11-sm-basic-cafe.yaml');
    if (!machine) throw new Error('fixture gone');
    const { config, layout } = save(await open(machine), machine.kind);
    const steps = await open({ ...machine, config });
    const taken = steps.nodes.find((node) => node.type !== 'trigger')?.id;
    const graph = await open(
      { ...machine, config },
      { ...layout, strategy: 'native', steps: { 'trigger/0': taken } }
    );
    expect(shapeOf(graph)).toEqual(shapeOf(steps));
  });
});
