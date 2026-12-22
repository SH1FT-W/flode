import { type FlowGraph, isPlainObject, LAYOUT_VARIABLES } from '@flode/shared';
import { configShape, createTracePathResolver } from '@flode/ui-core';
import { branchCardForPath, cachedBranchView } from './branch-view';
import { flowConfig } from './flow-yaml';
import type { FlowKind } from './ha';

/**
 * A run as HA's `trace/get` returns it — only what FLODE 3 reads itself; the
 * whole object goes unchanged into HA's own trace elements.
 */
export interface HaTrace {
  run_id: string;
  state: string;
  script_execution?: string | null;
  timestamp: { start: string; finish?: string | null };
  context: { id: string };
  config: Record<string, unknown>;
  trace: Record<string, TraceStepResult[]>;
  error?: string;
}

export interface TraceStepResult {
  path: string;
  timestamp: string;
  changed_variables?: Record<string, unknown>;
  error?: string;
  result?: Record<string, unknown>;
}

/** Scripts record `sequence/N`; FLODE lays scripts out like automations (`action/N`). */
function flowPath(kind: FlowKind, path: string): string {
  return kind === 'script' ? path.replace(/^sequence\//, 'action/') : path;
}

/**
 * Every card a trace path belongs to: the card itself, and for a step in a
 * branch of a choose / if also that step's branch card (last).
 */
export function cardPaths(graph: FlowGraph, kind: FlowKind) {
  const resolve = createTracePathResolver(graph.nodes, graph.edges);
  const view = cachedBranchView(graph);
  return (path: string): string[] => {
    const flow = flowPath(kind, path);
    const id = resolve(flow);
    const card = branchCardForPath(view, flow, resolve);
    return [id, card].filter((c): c is string => c !== undefined);
  };
}

/** The card a trace path belongs to (for the timeline's selected step). */
export function nodeForPath(graph: FlowGraph, kind: FlowKind, path: string): string | undefined {
  // The step's own branch card when it has one, else its block.
  return cardPaths(graph, kind)(path).at(-1);
}

const ROOT_KEYS: Record<string, readonly string[]> = {
  trigger: ['triggers', 'trigger'],
  condition: ['conditions', 'condition'],
  action: ['actions', 'action'],
  sequence: ['sequence'],
};

/**
 * The step config a path points to inside the run's config
 * (`action/1/then/0` → `config.actions[1].then[0]`) — what HA's step details
 * show next to the result.
 */
export function configAtPath(config: Record<string, unknown>, path: string): unknown {
  const [root, ...rest] = path.split('/');
  const key = ROOT_KEYS[root ?? '']?.find((k) => k in config);
  let current: unknown = key ? config[key] : undefined;
  for (const segment of rest) {
    if (current === undefined || current === null) return undefined;
    if (/^\d+$/.test(segment)) {
      current = Array.isArray(current)
        ? current[Number(segment)]
        : Number(segment) === 0
          ? current
          : undefined;
    } else {
      current = isPlainObject(current) ? current[segment] : undefined;
    }
  }
  return current;
}

/**
 * The variables a run had (what its templates saw: `trigger`, `this`, …),
 * up to and including the step at `uptoPath` — or at its end.
 */
export function runVariables(trace: HaTrace, uptoPath?: string): Record<string, unknown> {
  const steps = Object.values(trace.trace)
    .flat()
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const variables: Record<string, unknown> = {};
  for (const step of steps) {
    if (step.changed_variables) Object.assign(variables, step.changed_variables);
    if (uptoPath && step.path === uptoPath) break;
  }
  // An old layout block in `variables:` isn't something a template uses.
  for (const name of LAYOUT_VARIABLES) delete variables[name];
  return variables;
}

/**
 * The layout of what the open flow saves as (`configShape`) — a run whose
 * config has another layout is from an older version and its paths would
 * land on the wrong cards. `null` when the flow can't be transpiled.
 */
export async function graphShape(graph: FlowGraph, kind: FlowKind): Promise<string | null> {
  try {
    return configShape(await flowConfig(graph, kind));
  } catch {
    return null;
  }
}

/** Whether a flow, as it is saved, has conditions at the top: HA's "Run" skips those. */
export async function hasRootConditions(graph: FlowGraph, kind: FlowKind): Promise<boolean> {
  try {
    const { conditions } = await flowConfig(graph, kind);
    return (
      Array.isArray(conditions) &&
      conditions.some((condition) => !isPlainObject(condition) || condition.enabled !== false)
    );
  } catch {
    return false;
  }
}

/** Whether a run fits the open flow's layout (`shape` from `graphShape`; unknown counts as fitting). */
export function runFitsGraph(trace: HaTrace, shape: string | null): boolean {
  return shape === null || configShape(trace.config) === shape;
}
