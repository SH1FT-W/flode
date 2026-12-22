import {
  buildRawCondition,
  buildRawStepAction,
  createRawConditionData,
  createRawStepData,
  createRawTriggerData,
  type FlowNode,
  HAConditionSchema,
  INTERNAL_CONDITION_KEYS,
  isDeviceAction,
  isPlainObject,
  modeledTrigger,
  modeledWaitTriggers,
} from '@flode/shared';
import type { NodeType } from './flow-model';
import type { FlowKind } from './ha';
import type { PlatformDescriptions } from './platform-descriptions';

/**
 * Bridge between FLODE's node data and the step format HA's own automation
 * editors (`ha-automation-trigger-editor` & co.) read and emit. Mirrors what
 * the transpiler writes, so what the user edits is what gets saved.
 */

export type StepKind = 'trigger' | 'condition' | 'action';

/** A card's step as HA's editor reported it. */
export interface StepEdit {
  id: string;
  kind: StepKind;
  step: Record<string, unknown>;
}

export function stepKind(type: NodeType): StepKind {
  return type === 'trigger' || type === 'condition' ? type : 'action';
}

/** The step kinds a flow of this kind takes (to add or paste): a script has no triggers. */
export function stepKindsFor(kind: FlowKind): readonly StepKind[] {
  return kind === 'script' ? ['condition', 'action'] : ['trigger', 'condition', 'action'];
}

function withoutId(data: Record<string, unknown>): Record<string, unknown> {
  const { id: _id, ...rest } = data;
  return rest;
}

/**
 * Legacy shorthands HA's own editor rewrites before showing a form (its
 * `migrateAutomationAction`): `scene: x` has no form of its own, it becomes
 * a `scene.turn_on` call — otherwise HA falls back to YAML.
 */
function migrateLegacyAction(step: Record<string, unknown>): Record<string, unknown> {
  if (typeof step.scene === 'string') {
    const { scene, ...rest } = step;
    return { ...rest, action: 'scene.turn_on', target: { entity_id: scene } };
  }
  return step;
}

function actionStep(data: Record<string, unknown>): Record<string, unknown> {
  const raw = buildRawStepAction(data);
  if (raw) return migrateLegacyAction(raw);
  const { alias, enabled } = data;
  const common = {
    ...(typeof alias === 'string' && alias ? { alias } : {}),
    ...(enabled === false ? { enabled: false } : {}),
  };
  if (isDeviceAction(data.data)) return { ...common, ...data.data };
  if (isPlainObject(data.repeat)) return { ...common, repeat: data.repeat };
  if (typeof data.event === 'string' && data.event) {
    return {
      ...common,
      event: data.event,
      ...(isPlainObject(data.event_data) ? { event_data: data.event_data } : {}),
    };
  }
  if ('stop' in data) {
    return {
      ...common,
      stop: data.stop ?? '',
      ...(typeof data.error === 'boolean' ? { error: data.error } : {}),
    };
  }
  const {
    service,
    action: _action,
    id: _id,
    alias: _alias,
    enabled: _enabled,
    data: serviceData,
    ...rest
  } = data;
  return {
    ...common,
    ...rest,
    action: service,
    // A mapping, or one template that renders to it (`data: "{{ … }}"`)
    ...(typeof serviceData === 'string' ||
    (isPlainObject(serviceData) && Object.keys(serviceData).length > 0)
      ? { data: serviceData }
      : {}),
  };
}

/** HA's form validators reject keys that are present but `undefined` (e.g. `data_template`). */
function withoutUndefined(step: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(step).filter(([, value]) => value !== undefined));
}

/** The HA step for a node — what HA's editor element gets as `.trigger` / `.condition` / `.action`. */
export function nodeToStep(node: FlowNode): Record<string, unknown> {
  // A deep copy: HA's nested editors normalise the step they're given in
  // place (e.g. add `data: {}`), which must never reach the graph unseen.
  return structuredClone(withoutUndefined(rawNodeToStep(node)));
}

function rawNodeToStep(node: FlowNode): Record<string, unknown> {
  const data: Record<string, unknown> = isPlainObject(node.data) ? node.data : {};
  switch (node.type) {
    case 'trigger':
      return buildRawStepAction(data) ?? data;
    case 'condition': {
      const raw = buildRawCondition(data);
      if (raw) return raw;
      const out = { ...data };
      for (const key of INTERNAL_CONDITION_KEYS) delete out[key];
      return out;
    }
    case 'action':
      return actionStep(data);
    default:
      return withoutId(data);
  }
}

/** The keys of a plain `variables` step (`note`: what HA's editor lets you write on any step). */
const VARIABLES_KEYS = ['variables', 'alias', 'enabled', 'note', 'continue_on_error'];

/**
 * A step coming back from HA's editor (or its add dialog) as a FLODE node.
 * Anything FLODE has no dedicated node for (choose, if, repeat, device
 * actions, scenes …) is kept verbatim as a raw step — the transpiler writes
 * it back unchanged.
 */
export function stepToNode(
  kind: StepKind,
  step: Record<string, unknown>,
  previous?: FlowNode
): { type: NodeType; data: Record<string, unknown> } {
  if (kind === 'trigger') {
    // A trigger FLODE cannot model stays a pass-through (written back verbatim).
    const trigger = modeledTrigger(step) ? step : createRawTriggerData(step);
    return { type: 'trigger', data: trigger };
  }
  if (kind === 'condition' || (typeof step.condition === 'string' && !('action' in step))) {
    const kept: Record<string, unknown> = {};
    if (previous?.type === 'condition' && isPlainObject(previous.data)) {
      for (const key of INTERNAL_CONDITION_KEYS) {
        if (key in previous.data) kept[key] = previous.data[key];
      }
    }
    // A condition FLODE cannot model stays a pass-through (written back verbatim).
    const condition = HAConditionSchema.safeParse(step).success
      ? step
      : createRawConditionData(step);
    return { type: 'condition', data: { ...condition, ...kept } };
  }
  // Switched on and off by a template: FLODE's nodes hold plain on/off only.
  if (step.enabled !== undefined && typeof step.enabled !== 'boolean')
    return { type: 'action', data: createRawStepData(step) };
  if ('delay' in step) return { type: 'delay', data: step };
  if ('wait_template' in step || 'wait_for_trigger' in step) {
    const modeled =
      step.wait_for_trigger === undefined || modeledWaitTriggers(step.wait_for_trigger) !== null;
    return modeled
      ? { type: 'wait', data: step }
      : { type: 'action', data: createRawStepData(step) };
  }
  if (isPlainObject(step.variables) && Object.keys(step).every((k) => VARIABLES_KEYS.includes(k))) {
    return { type: 'set_variables', data: step };
  }
  const service = step.action ?? step.service;
  if (typeof service === 'string' && !('device_id' in step)) {
    const { action: _action, service: _service, ...rest } = step;
    return { type: 'action', data: { ...rest, service } };
  }
  return { type: 'action', data: createRawStepData(step) };
}

/** HA's editor element for a step kind. */
export const EDITOR_TAG: Record<StepKind, string> = {
  trigger: 'ha-automation-trigger-editor',
  condition: 'ha-automation-condition-editor',
  action: 'ha-automation-action-editor',
};

/** Which HA sub-editor renders an action (`ha-automation-action-<type>`); mirrors HA's getActionType. */
const ACTION_TYPE_KEYS: readonly [string, string][] = [
  ['condition', 'condition'],
  ['delay', 'delay'],
  ['event', 'event'],
  ['scene', 'activate_scene'],
  ['wait_template', 'wait_template'],
  ['wait_for_trigger', 'wait_for_trigger'],
  ['repeat', 'repeat'],
  ['choose', 'choose'],
  ['if', 'if'],
  ['device_id', 'device_id'],
  ['stop', 'stop'],
  ['sequence', 'sequence'],
  ['parallel', 'parallel'],
  ['variables', 'variables'],
  ['set_conversation_response', 'set_conversation_response'],
  ['action', 'service'],
  ['service', 'service'],
];

/** The integration trigger/condition (`motion.detected`) a step is, if HA described it. */
export function platformDescription(
  kind: StepKind,
  step: Record<string, unknown>,
  descriptions: PlatformDescriptions
): Record<string, unknown> | undefined {
  if (kind === 'action') return undefined;
  const type = kind === 'trigger' ? step.trigger : step.condition;
  return typeof type === 'string' && Object.hasOwn(descriptions, type)
    ? descriptions[type]
    : undefined;
}

/**
 * Whether HA has a form (not only YAML) for this step. Mirrors HA's
 * `_getType`: a described integration trigger/condition is shown by HA's
 * generic `ha-automation-<kind>-platform` form.
 */
export function hasUiEditor(
  kind: StepKind,
  step: Record<string, unknown>,
  descriptions: PlatformDescriptions = {}
): boolean {
  let type: unknown;
  if (platformDescription(kind, step, descriptions)) type = 'platform';
  else if (kind === 'trigger') type = step.trigger ?? step.platform;
  else if (kind === 'condition') type = step.condition;
  else type = ACTION_TYPE_KEYS.find(([key]) => key in step)?.[1];
  return (
    typeof type === 'string' && customElements.get(`ha-automation-${kind}-${type}`) !== undefined
  );
}

/** What HA's duration field reports for 0:00:00.000 — the value an untouched new delay shows. */
const ZERO_DURATION = { hours: 0, minutes: 0, seconds: 0, milliseconds: 0 };

/**
 * A step just taken from HA's add dialog, completed so HA accepts it as
 * shown: a new webhook trigger gets its webhook id (HA's form shows a
 * generated one but doesn't report it, and HA won't save a trigger without
 * one); a new delay (HA's template is `delay: ""`, which HA refuses to save)
 * gets the 0:00:00.000 its form shows. Loaded steps never pass through here.
 */
export function completeNewStep(step: Record<string, unknown>): Record<string, unknown> {
  if (step.delay === '') return { ...step, delay: { ...ZERO_DURATION } };
  const type = step.trigger ?? step.platform;
  if (type !== 'webhook' || (typeof step.webhook_id === 'string' && step.webhook_id !== ''))
    return step;
  return { ...step, webhook_id: newWebhookId() };
}

/** A webhook id like HA's editor makes: random, URL-safe. */
function newWebhookId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}
