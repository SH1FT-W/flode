/**
 * Runs recorded while the layout was still a block in the YAML, looked at after
 * it moved into FLODE's file: the same cards light up, and FLODE doesn't take
 * the run for one of an older version of the flow.
 */
import { splitLayout } from '@flode/shared';
import {
  buildAutomationSaveConfig,
  dumpHaYaml,
  FlowTranspiler,
  parseFlowYaml,
  transpileScript,
} from '@flode/transpiler';
import { describe, expect, it } from 'vitest';
import { FLOWS, type Flow } from '../../../transpiler/src/__tests__/all-flows';
import { graphShape, type HaTrace, nodeForPath, runFitsGraph, runVariables } from '../trace';

const transpiler = new FlowTranspiler();

async function open(config: Record<string, unknown>, kind: Flow['kind'], layout?: unknown) {
  const { graph } = await parseFlowYaml(transpiler, dumpHaYaml(config), kind, {
    keepBlocks: true,
    deferLayout: true,
    layout,
  });
  if (!graph) throw new Error('no graph');
  return graph;
}

/** The paths HA records for the steps of `config`: the top level, and into the blocks. */
function paths(value: unknown, path: string): string[] {
  if (Array.isArray(value))
    return value.flatMap((step, i) => [`${path}/${i}`, ...paths(step, `${path}/${i}`)]);
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) =>
    ['then', 'else', 'sequence', 'default', 'choose', 'repeat', 'parallel', 'if'].includes(key)
      ? paths(inner, `${path}/${key}`)
      : []
  );
}

describe('a run recorded with the block in the YAML', () => {
  it.each(FLOWS)('$name', async ({ config, kind }) => {
    const graph = await open(config, kind);
    const saved =
      kind === 'script'
        ? transpileScript(transpiler, graph)
        : buildAutomationSaveConfig(transpiler, graph, { alias: graph.name, description: '' });
    if (!saved.config) throw new Error('not saved');
    const before = saved.config;
    const { config: after, layout } = splitLayout(before);
    expect(layout).toBeDefined();

    const run: HaTrace = {
      run_id: 'r',
      state: 'stopped',
      timestamp: { start: '2026-12-22T10:00:00Z' },
      context: { id: 'c' },
      config: before,
      trace: {},
    };
    const opened = await open(before, kind);
    const cleaned = await open(after, kind, layout);
    expect(runFitsGraph(run, await graphShape(cleaned, kind))).toBe(true);

    const recorded = [
      ...paths(before.triggers, 'trigger'),
      ...paths(before.conditions, 'condition'),
      ...paths(before.actions, 'action'),
      ...paths(before.sequence, 'sequence'),
    ];
    expect(recorded.length).toBeGreaterThan(0);
    for (const path of recorded)
      expect(nodeForPath(cleaned, kind, path), path).toBe(nodeForPath(opened, kind, path));
  });

  it('shows no layout among the variables of a run', () => {
    const run: HaTrace = {
      run_id: 'r',
      state: 'stopped',
      timestamp: { start: '2026-12-22T10:00:00Z' },
      context: { id: 'c' },
      config: {},
      trace: {
        'trigger/0': [
          {
            path: 'trigger/0',
            timestamp: '2026-12-22T10:00:00Z',
            changed_variables: { mine: 1, _flode_metadata: {}, _cafe_metadata: {} },
          },
        ],
      },
    };
    expect(runVariables(run)).toEqual({ mine: 1 });
  });
});
