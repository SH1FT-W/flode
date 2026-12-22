import { isPlainObject, splitLayout } from '@flode/shared';
import {
  configFingerprint,
  type FlowKind,
  type HomeAssistant,
  loadFlowConfig,
  saveFlowConfig,
  usesBlueprint,
} from './ha';

/**
 * Where a flow's layout is kept: in FLODE's own file, through two websocket
 * commands of the integration. Older FLODE versions wrote it into the YAML
 * (`splitLayout`); such a block is still read and goes with the next save.
 */

type Layout = Record<string, unknown>;

/** What FLODE's file has for a flow. */
export type FileLayout =
  | { status: 'known'; layout: Layout | undefined }
  /** The integration is older than the panel (updated, Home Assistant not restarted yet). */
  | { status: 'unsupported' }
  | { status: 'failed'; error: unknown };

/** HA answers quickly or not at all (connection lost): opening and saving must not hang on it. */
const ANSWER_MS = 15_000;

export class NoAnswerError extends Error {}

function withTimeout<T>(call: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new NoAnswerError('Home Assistant did not answer')),
      ANSWER_MS
    );
    call.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** HA doesn't know the command: the integration that is running has no layout file. */
export function isUnknownCommand(error: unknown): boolean {
  return isPlainObject(error) && error.code === 'unknown_command';
}

export async function readFileLayout(
  hass: HomeAssistant,
  kind: FlowKind,
  configId: string
): Promise<FileLayout> {
  try {
    const answer = await withTimeout(
      hass.callWS<unknown>({ type: 'flode/layout/get', kind, config_id: configId })
    );
    const layout = isPlainObject(answer) ? answer.layout : undefined;
    return { status: 'known', layout: isPlainObject(layout) ? layout : undefined };
  } catch (error) {
    return isUnknownCommand(error) ? { status: 'unsupported' } : { status: 'failed', error };
  }
}

/** Resolves once the layout is in FLODE's file. */
export async function writeFileLayout(
  hass: HomeAssistant,
  kind: FlowKind,
  configId: string,
  layout: Layout
): Promise<void> {
  await withTimeout(
    hass.callWS<unknown>({ type: 'flode/layout/set', kind, config_id: configId, layout })
  );
}

/** A flow as Home Assistant has it, with the layout FLODE has for it. */
export interface StoredFlow {
  /** The config as it is in HA (an old layout block included). */
  config: Record<string, unknown>;
  layout?: Layout;
  /** Tells a flow changed meanwhile from an unchanged one, see `isStoredVersion`. */
  version: string;
  /** FLODE's file could not be read, so there may be a layout nobody sees. */
  layoutError?: unknown;
}

const NO_LAYOUT = '-';
const UNKNOWN_LAYOUT = '?';

export async function loadStoredFlow(
  hass: HomeAssistant,
  kind: FlowKind,
  configId: string
): Promise<StoredFlow> {
  const config = await loadFlowConfig(hass, kind, configId);
  const split = splitLayout(config);
  const version = (layout: string) => `${configFingerprint(split.config)}|${layout}`;
  // The cards of a blueprint flow are drawn from the blueprint, their places aren't kept.
  if (usesBlueprint(config)) return { config, version: version(NO_LAYOUT) };
  // A block in the YAML was written later than the file: FLODE itself always removes it.
  if (split.layout) {
    return { config, layout: split.layout, version: version(configFingerprint(split.layout)) };
  }
  const file = await readFileLayout(hass, kind, configId);
  if (file.status === 'failed') {
    return { config, version: version(UNKNOWN_LAYOUT), layoutError: file.error };
  }
  const layout = file.status === 'known' ? file.layout : undefined;
  return {
    config,
    ...(layout ? { layout } : {}),
    version: version(layout ? configFingerprint(layout) : NO_LAYOUT),
  };
}

/** Whether HA still has the flow a tab remembers as `known`: the same steps and the same layout. */
export function isStoredVersion(known: string, stored: StoredFlow): boolean {
  const [steps, layout] = known.split('|');
  if (layout === undefined) {
    // Remembered by FLODE up to 26.12.7: one fingerprint, layout block included.
    const { config } = splitLayout(stored.config);
    const variables = isPlainObject(config.variables) ? config.variables : {};
    const withBlock = { ...config, variables: { ...variables, _flode_metadata: stored.layout } };
    return [stored.config, withBlock].some((config) => configFingerprint(config) === known);
  }
  const [storedSteps, storedLayout] = stored.version.split('|');
  if (steps !== storedSteps) return false;
  // A layout that can't be read now can't be compared. One that couldn't be read when the
  // flow was opened may be more than the tab shows: then it is not the same version.
  return (
    layout === storedLayout ||
    storedLayout === UNKNOWN_LAYOUT ||
    (layout === UNKNOWN_LAYOUT && storedLayout === NO_LAYOUT)
  );
}

/**
 * Saves a flow: its YAML without a trace of FLODE, its layout (the block in
 * `config`, as the transpiler writes it) into FLODE's file. The YAML goes
 * first and alone decides whether the flow is saved; a layout that couldn't
 * be stored comes back as `layoutError`. `check`: see `saveFlowConfig`.
 */
export async function saveFlow(
  hass: HomeAssistant,
  kind: FlowKind,
  configId: string,
  config: Record<string, unknown>,
  check?: (stored: unknown) => void
): Promise<{ layoutError?: unknown }> {
  if (usesBlueprint(config)) {
    await saveFlowConfig(hass, kind, configId, config, check);
    return {};
  }
  const file = await readFileLayout(hass, kind, configId);
  // No file to use: the layout stays in the YAML, where such a version of FLODE looks for it.
  // The same while the file is out of order and the layout is in the YAML anyway.
  if (
    file.status === 'unsupported' ||
    (file.status === 'failed' && (await hasBlock(hass, kind, configId)))
  ) {
    await saveFlowConfig(hass, kind, configId, config, check);
    return {};
  }
  const split = splitLayout(config);
  await saveFlowConfig(hass, kind, configId, split.config, check);
  if (!split.layout) return {};
  try {
    await writeFileLayout(hass, kind, configId, split.layout);
    return {};
  } catch (layoutError) {
    return { layoutError };
  }
}

async function hasBlock(hass: HomeAssistant, kind: FlowKind, configId: string): Promise<boolean> {
  try {
    return splitLayout(await loadFlowConfig(hass, kind, configId)).hadBlock;
  } catch {
    return false;
  }
}
