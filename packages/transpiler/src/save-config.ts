import type { FlodeMetadata, FlowGraph } from '@flode/shared';
import type { FlowTranspiler } from './FlowTranspiler';

/** Name and description the saved automation gets. */
export interface FlowNaming {
  alias: string;
  description: string;
}

export interface AutomationSaveResult {
  success: boolean;
  /** The config to POST to `config/automation/config/<id>`. */
  config?: Record<string, unknown>;
  errors?: string[];
}

/**
 * `_flode_metadata`: the layout (node positions, moved branch steps), which
 * node each top-level step came from (`steps`), and the graph's id.
 */
export function flodeMetadata(
  graph: FlowGraph,
  strategy: FlodeMetadata['strategy'],
  steps: Record<string, string> = {}
): FlodeMetadata {
  const offsets = graph.branchOffsets ?? {};
  const colors = graph.cardColors ?? {};
  const bends = graph.lineBends ?? {};
  return {
    version: 1,
    nodes: Object.fromEntries(
      graph.nodes.map((node) => [node.id, { x: node.position.x, y: node.position.y }])
    ),
    ...(Object.keys(offsets).length > 0 ? { branch_offsets: offsets } : {}),
    ...(Object.keys(colors).length > 0 ? { card_colors: colors } : {}),
    ...(Object.keys(bends).length > 0 ? { line_bends: bends } : {}),
    ...(Object.keys(steps).length > 0 ? { steps } : {}),
    ...(graph.direction ? { direction: graph.direction } : {}),
    ...(graph.notes?.length ? { notes: graph.notes } : {}),
    ...(graph.frames?.length ? { frames: graph.frames } : {}),
    graph_id: graph.id,
    graph_version: graph.version,
    strategy,
  };
}

/**
 * The automation config for `graph`: the
 * transpiled automation plus its layout as `variables._flode_metadata` (node
 * positions, graph id). The panel takes that block out again before saving
 * (`splitLayout` in `@flode/shared`) and keeps it in FLODE's own file.
 */
export function buildAutomationSaveConfig(
  transpiler: FlowTranspiler,
  graph: FlowGraph,
  naming: FlowNaming
): AutomationSaveResult {
  const result = transpiler.transpile(graph);
  if (!result.success || !result.output?.automation) {
    return {
      success: false,
      errors: result.errors ?? ['Failed to transpile flow to automation config'],
    };
  }
  const automation = result.output.automation;
  return {
    success: true,
    config: {
      ...naming,
      ...automation,
      variables: {
        ...(automation.variables || {}),
        _flode_metadata: flodeMetadata(graph, result.strategy ?? 'native', result.steps),
      },
    },
  };
}
