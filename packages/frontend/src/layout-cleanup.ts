import { isPlainObject, splitLayout } from '@flode/shared';
import {
  configFingerprint,
  type FlowKind,
  type HomeAssistant,
  StoredConfigUnreadableError,
  saveFlowConfig,
  scriptConfigId,
  storedConfigBeforeWrite,
  usesBlueprint,
} from './ha';
import { isUnknownCommand, readFileLayout, writeFileLayout } from './layout-store';

/**
 * "Clean up": the layout blocks FLODE up to 26.12.7 and C.A.F.E. left in
 * automations and scripts move into FLODE's own file, and only that block goes
 * from the YAML, through HA's normal way of saving. One flow at a time: each is
 * either done or as it was, whatever happens in between.
 */

/** Why FLODE leaves a block where it is. */
export type NotEditable =
  /** Not in automations.yaml / scripts.yaml (a package, a file of its own), or HA can't tell it by its `id:`. */
  | 'yaml'
  /** Made from a blueprint; the block may be in the blueprint. */
  | 'blueprint'
  /**
   * Its id is new and HA still runs it without one: saving would start it a
   * second time next to the running one. A restart sorts it out.
   */
  | 'restart';

export interface Leftover {
  kind: FlowKind;
  /** Empty for one without an id. */
  configId: string;
  /** Empty when HA has no entity for it. */
  entityId: string;
  name: string;
  notEditable?: NotEditable;
}

export interface Leftovers {
  flows: Leftover[];
  /** Files HA's editor can't read (`!secret` …), so nobody knows what is in them. */
  unreadable: string[];
}

export type CleanStatus =
  | 'done'
  /** No block any more: somebody was faster, or the flow is gone. */
  | 'gone'
  | 'running'
  | 'failed';

export interface CleanResult {
  item: Leftover;
  status: CleanStatus;
  error?: unknown;
}

/** The integration is older than the panel: Home Assistant has to be restarted first. */
export class BackendTooOldError extends Error {}

type GetHass = () => HomeAssistant | undefined;

function currentHass(getHass: GetHass): HomeAssistant {
  const hass = getHass();
  if (!hass) throw new Error('No connection to Home Assistant');
  return hass;
}

/** The config HA runs an entity with, `null` when it has none (disabled, broken). */
async function runningConfig(
  hass: HomeAssistant,
  kind: FlowKind,
  entityId: string
): Promise<Record<string, unknown> | null> {
  const answer = await hass.callWS<unknown>({ type: `${kind}/config`, entity_id: entityId });
  return isPlainObject(answer) && isPlainObject(answer.config) ? answer.config : null;
}

function flowEntities(hass: HomeAssistant, kind: FlowKind) {
  return Object.values(hass.states).filter((state) => state.entity_id.startsWith(`${kind}.`));
}

function entityConfigId(kind: FlowKind, state: { entity_id: string; attributes: object }): string {
  if (kind === 'script') return scriptConfigId(state.entity_id);
  const id: unknown = Reflect.get(state.attributes, 'id');
  return typeof id === 'string' || typeof id === 'number' ? String(id) : '';
}

function isFlowKind(value: unknown): value is FlowKind {
  return value === 'automation' || value === 'script';
}

const PARALLEL = 8;

/** Every automation and script with a layout block, cleanable ones first. */
export async function findLeftovers(
  getHass: GetHass,
  report: (done: number, total: number) => void = () => undefined
): Promise<Leftovers> {
  const hass = currentHass(getHass);
  let answer: unknown;
  try {
    answer = await hass.callWS<unknown>({ type: 'flode/layout/blocks' });
  } catch (error) {
    if (isUnknownCommand(error)) throw new BackendTooOldError('flode/layout/blocks');
    throw error;
  }
  const inFiles = isPlainObject(answer) && Array.isArray(answer.flows) ? answer.flows : [];
  const unreadable =
    isPlainObject(answer) && Array.isArray(answer.unreadable) ? answer.unreadable : [];
  const entities = (['automation', 'script'] as const).flatMap((kind) =>
    flowEntities(hass, kind).map((state) => ({
      kind,
      entityId: state.entity_id,
      configId: entityConfigId(kind, state),
      name: String(state.attributes.friendly_name ?? state.entity_id),
    }))
  );
  const flows: Leftover[] = [];
  for (const found of inFiles) {
    if (!isPlainObject(found) || !isFlowKind(found.kind)) continue;
    const { kind } = found;
    const configId = String(found.config_id);
    const entity = entities.find((one) => one.kind === kind && one.configId === configId);
    const name = entity?.name ?? String(found.name);
    const runsWithoutId =
      !entity && entities.some((one) => one.kind === kind && !one.configId && one.name === name);
    flows.push({
      kind,
      configId,
      entityId: entity?.entityId ?? '',
      name,
      ...(found.blueprint === true
        ? { notEditable: 'blueprint' as const }
        : found.editable !== true
          ? { notEditable: 'yaml' as const }
          : runsWithoutId
            ? { notEditable: 'restart' as const }
            : {}),
    });
  }
  // What HA runs but its editor's files don't have: packages, own files, no id.
  // One without an id is told by its name: HA gives it an id with any save, but runs it
  // without until the next restart. A second one of that name shows up with the next search.
  const rest = entities.filter(
    (one) =>
      !flows.some(
        (flow) =>
          flow.kind === one.kind &&
          (one.configId === '' ? flow.name === one.name : flow.configId === one.configId)
      )
  );
  let next = 0;
  let done = 0;
  const worker = async () => {
    for (let one = rest[next++]; one; one = rest[next++]) {
      const reason = await blockOutsideFiles(hass, one);
      if (reason) flows.push({ ...one, notEditable: reason });
      report(++done, rest.length);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  const order = (flow: Leftover) => `${flow.notEditable ? 1 : 0}${flow.kind}`;
  flows.sort((a, b) => order(a).localeCompare(order(b)) || a.name.localeCompare(b.name));
  return { flows, unreadable: unreadable.map(String) };
}

/** A block HA runs with that is in neither automations.yaml nor scripts.yaml: why it can't be edited. */
async function blockOutsideFiles(
  hass: HomeAssistant,
  item: { kind: FlowKind; entityId: string; configId: string }
): Promise<NotEditable | null> {
  const config = await runningConfig(hass, item.kind, item.entityId).catch(() => null);
  if (!config || !splitLayout(config).hadBlock) return null;
  if (item.configId === '') return 'yaml';
  const stored = await storedConfigBeforeWrite(hass, item.kind, item.configId).catch(() => null);
  if (!isPlainObject(stored)) return 'yaml';
  // HA shows a blueprint's steps as the flow's own, with what the blueprint has in `variables:`.
  if (usesBlueprint(stored)) return 'blueprint';
  // The file is clean already, HA just hasn't read it again.
  return null;
}

/** Saving a flow ends its running runs, so running ones are left alone. */
export function isRunning(hass: HomeAssistant, item: Pick<Leftover, 'kind' | 'entityId'>): boolean {
  const state = hass.states[item.entityId];
  if (!state) return false;
  return (
    Number(state.attributes.current ?? 0) > 0 || (item.kind === 'script' && state.state === 'on')
  );
}

/** How often a flow that changes while it is being cleaned is read again. */
const ATTEMPTS = 3;

/**
 * Cleans one flow. The block only goes once its layout is in FLODE's file
 * (the integration has read it back), nothing but the block changes, and what
 * HA has afterwards is compared with what it had before.
 */
export async function cleanFlow(getHass: GetHass, item: Leftover): Promise<CleanResult> {
  try {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const status = await cleanOnce(getHass, item);
      if (status !== 'changed') return { item, status };
    }
    throw new Error('It keeps being changed, try again later');
  } catch (error) {
    return {
      item,
      status: 'failed',
      error: error instanceof StoredConfigUnreadableError ? error.cause : error,
    };
  }
}

async function cleanOnce(getHass: GetHass, item: Leftover): Promise<CleanStatus | 'changed'> {
  const { kind, configId } = item;
  const read = () => storedConfigBeforeWrite(currentHass(getHass), kind, configId);
  const before = await read();
  if (!isPlainObject(before)) return 'gone';
  const { config, hadBlock, layout } = splitLayout(before);
  if (!hadBlock) return 'gone';
  if (usesBlueprint(before)) throw new Error('Made from a blueprint');
  if (isRunning(currentHass(getHass), item)) return 'running';
  if (layout) {
    await writeFileLayout(currentHass(getHass), kind, configId, layout);
    const file = await readFileLayout(currentHass(getHass), kind, configId);
    const stored = file.status === 'known' ? file.layout : undefined;
    if (!stored || configFingerprint(stored) !== configFingerprint(layout)) {
      throw file.status === 'failed' ? file.error : new Error('The layout was not stored');
    }
  }
  // Right before writing: still the same, and not started meanwhile?
  const now = await read();
  if (!isPlainObject(now) || configFingerprint(now) !== configFingerprint(before)) return 'changed';
  if (isRunning(currentHass(getHass), item)) return 'running';
  const isClean = async () => {
    const after = await read();
    return isPlainObject(after) && configFingerprint(after) === configFingerprint(config);
  };
  try {
    await saveFlowConfig(currentHass(getHass), kind, configId, config);
  } catch (error) {
    // The answer may have got lost, not the change.
    if (await isClean().catch(() => false)) return 'done';
    throw error;
  }
  if (!(await isClean())) throw new Error('Home Assistant stored something else than expected');
  await untilReloaded(getHass, item);
  return 'done';
}

const RELOAD_MS = 10_000;

/**
 * HA reads the file again after each save, scripts all at once: the next flow
 * waits until this one runs without the block (or not at all).
 */
async function untilReloaded(getHass: GetHass, item: Leftover): Promise<void> {
  const deadline = Date.now() + RELOAD_MS;
  while (Date.now() < deadline) {
    const hass = getHass();
    if (!hass?.states[item.entityId]) return;
    try {
      const config = await runningConfig(hass, item.kind, item.entityId);
      if (!config || !splitLayout(config).hadBlock) return;
    } catch {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/** Cleans `items` one after another; a failed one doesn't stop the others. */
export async function cleanFlows(
  getHass: GetHass,
  items: readonly Leftover[],
  options: { onResult: (result: CleanResult) => void; stopped: () => boolean }
): Promise<void> {
  for (const item of items) {
    if (options.stopped()) return;
    options.onResult(await cleanFlow(getHass, item));
  }
}
