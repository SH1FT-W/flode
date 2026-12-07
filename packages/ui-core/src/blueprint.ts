import { BlueprintInput, isPlainObject, isTemplateString } from '@flode/shared';

/**
 * "Save as blueprint": finds the values of an automation or script that can
 * become a blueprint's inputs, and builds the blueprint from the picked ones.
 */

type Path = readonly (string | number)[];

export type BlueprintValueKind =
  | 'entity'
  | 'device'
  | 'area'
  | 'floor'
  | 'label'
  | 'duration'
  | 'time'
  | 'number'
  | 'text';

export interface BlueprintValue {
  /** Stable while the flow stays the same. */
  id: string;
  kind: BlueprintValueKind;
  /** The key it stands under (`entity_id`, `delay`, `brightness_pct` …). */
  field: string;
  value: unknown;
  /** Every place it stands: the same entity, device or area is one input. */
  paths: Path[];
  /** The action it belongs to (`light.turn_on`), if any. */
  service?: string;
  /** The entity or device also stands elsewhere (a template, a device trigger …) and stays fixed there. */
  alsoFixed: boolean;
}

/** A value picked as an input, with its label and HA selector. */
export interface BlueprintInputChoice {
  value: BlueprintValue;
  name: string;
  selector: Record<string, unknown>;
}

const STEP_KEYS = ['triggers', 'conditions', 'actions', 'sequence'];
const ID_KINDS: Readonly<Record<string, BlueprintValueKind>> = {
  entity_id: 'entity',
  zone: 'entity',
  device_id: 'device',
  area_id: 'area',
  floor_id: 'floor',
  label_id: 'label',
};
/** Kinds that stand for one thing in HA: picked anew for each automation, one input for all places. */
const REFERENCE_KINDS: ReadonlySet<BlueprintValueKind> = new Set([
  'entity',
  'device',
  'area',
  'floor',
  'label',
]);
/** Fields that hold a number, a time — or an entity that has one. */
const NUMBER_FIELDS = new Set(['above', 'below', 'count']);
const TIME_FIELDS = new Set(['at', 'after', 'before']);
const DURATION_FIELDS = new Set(['delay', 'for', 'timeout']);
const DURATION_UNITS = ['days', 'hours', 'minutes', 'seconds', 'milliseconds'];
/** Not a step's own values: names, free data and variables (templates read those). */
const SKIPPED = new Set(['variables', 'event_data', 'metadata', 'alias', 'id']);

const ENTITY_ID = /^[a-z][a-z0-9_]*\.[a-z0-9_]+$/;
const CLOCK_TIME = /^\d{1,2}:\d{2}(:\d{2})?$/;

function isEntityId(value: unknown): value is string {
  return typeof value === 'string' && ENTITY_ID.test(value);
}

/** A fixed duration as HA's duration selector holds it; `null` for templates and anything else. */
export function durationParts(value: unknown): Record<string, number> | null {
  if (typeof value === 'number') return { seconds: value };
  if (typeof value === 'string') {
    if (!CLOCK_TIME.test(value)) return null;
    const [hours = 0, minutes = 0, seconds = 0] = value.split(':').map(Number);
    return { hours, minutes, seconds };
  }
  if (!isPlainObject(value)) return null;
  const parts: Record<string, number> = {};
  for (const [unit, amount] of Object.entries(value)) {
    const number = typeof amount === 'string' && amount.trim() !== '' ? Number(amount) : amount;
    if (!DURATION_UNITS.includes(unit) || typeof number !== 'number' || Number.isNaN(number))
      return null;
    parts[unit] = number;
  }
  return Object.keys(parts).length > 0 ? parts : null;
}

/** A device trigger, condition or action names its entity by registry id: it only fits that device. */
function boundToDevice(step: Record<string, unknown>): boolean {
  return 'device_id' in step && 'domain' in step && ('entity_id' in step || 'discovery_id' in step);
}

class Finder {
  readonly found = new Map<string, BlueprintValue>();

  private add(
    kind: BlueprintValueKind,
    field: string,
    value: unknown,
    path: Path,
    service: string | undefined
  ): void {
    const id = REFERENCE_KINDS.has(kind) ? `${kind}:${value}` : path.join('.');
    const known = this.found.get(id);
    if (known) known.paths.push(path);
    else
      this.found.set(id, {
        id,
        kind,
        field,
        value,
        paths: [path],
        ...(service ? { service } : {}),
        alsoFixed: false,
      });
  }

  walk(value: unknown, path: Path, service?: string): void {
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) this.walk(item, [...path, index], service);
      return;
    }
    if (!isPlainObject(value)) return;
    const action = value.action ?? value.service;
    const own = isEntityId(action) ? action : undefined;
    const bound = boundToDevice(value);
    for (const [field, item] of Object.entries(value)) {
      if (SKIPPED.has(field) || (bound && field in ID_KINDS)) continue;
      const at = [...path, field];
      if (field === 'data' && own && isPlainObject(item)) this.actionData(item, at, own);
      else if (!this.field(field, item, at, own ?? service)) this.walk(item, at, own ?? service);
    }
  }

  /** Whether `field` held values of its own (nothing to look for inside it then). */
  private field(field: string, value: unknown, path: Path, service?: string): boolean {
    const idKind = ID_KINDS[field];
    if (idKind) {
      const entries: [unknown, Path][] = Array.isArray(value)
        ? value.map((item, index) => [item, [...path, index]])
        : [[value, path]];
      for (const [item, at] of entries) {
        const fits =
          idKind === 'entity'
            ? isEntityId(item)
            : typeof item === 'string' && item !== '' && !isTemplateString(item);
        if (fits) this.add(idKind, field, item, at, service);
      }
      return true;
    }
    if (DURATION_FIELDS.has(field)) {
      if (!durationParts(value)) return false;
      this.add('duration', field, value, path, service);
      return true;
    }
    if (!NUMBER_FIELDS.has(field) && !TIME_FIELDS.has(field)) return false;
    if (isEntityId(value)) this.add('entity', field, value, path, service);
    else if (NUMBER_FIELDS.has(field) && typeof value === 'number')
      this.add('number', field, value, path, service);
    else if (TIME_FIELDS.has(field) && typeof value === 'string' && CLOCK_TIME.test(value))
      this.add('time', field, value, path, service);
    else return false;
    return true;
  }

  private actionData(data: Record<string, unknown>, path: Path, service: string): void {
    for (const [field, value] of Object.entries(data)) {
      const at = [...path, field];
      if (field in ID_KINDS) this.field(field, value, at, service);
      else if (typeof value === 'number') this.add('number', field, value, at, service);
      else if (typeof value === 'string' && value !== '' && !isTemplateString(value))
        this.add('text', field, value, at, service);
    }
  }
}

/** Every text of `value` (keys too) except the ones standing at `inputs`. */
function otherTexts(value: unknown, inputs: ReadonlySet<string>, path = ''): string[] {
  if (inputs.has(path)) return [];
  if (typeof value === 'string') return [value];
  if (Array.isArray(value))
    return value.flatMap((item, index) => otherTexts(item, inputs, `${path}/${index}`));
  if (!isPlainObject(value)) return [];
  return Object.entries(value).flatMap(([key, item]) => [
    key,
    ...otherTexts(item, inputs, `${path}/${key}`),
  ]);
}

/** The values of a config (as HA stores it) that can become inputs, in the order of the flow. */
export function findBlueprintValues(config: Record<string, unknown>): BlueprintValue[] {
  const finder = new Finder();
  for (const key of STEP_KEYS) finder.walk(config[key], [key]);
  const { alias: _alias, description: _description, ...rest } = config;
  return [...finder.found.values()].map((value) => {
    if (value.kind !== 'entity' && value.kind !== 'device') return value;
    const places = new Set(value.paths.map((path) => `/${path.join('/')}`));
    const id = String(value.value).replace(/[^\w]/g, '\\$&');
    const named = new RegExp(`(?<![a-z0-9_])${id}(?![a-z0-9_])`);
    return { ...value, alsoFixed: named.test(otherTexts(rest, places).join('\n')) };
  });
}

/** HA's selector for a value (an action's own field selector fits better, see the dialog). */
export function blueprintSelector(value: BlueprintValue): Record<string, unknown> {
  switch (value.kind) {
    case 'entity':
      return { entity: { filter: [{ domain: String(value.value).split('.')[0] }] } };
    case 'duration': {
      const parts = durationParts(value.value) ?? {};
      return {
        duration: {
          ...('days' in parts ? { enable_day: true } : {}),
          ...('milliseconds' in parts ? { enable_millisecond: true } : {}),
        },
      };
    }
    case 'number':
      return { number: { mode: 'box', step: 'any' } };
    default:
      return { [value.kind]: {} };
  }
}

/** Lower-case ASCII letters, digits and `_` — for input keys and file names. */
export function blueprintSlug(text: string, fallback: string): string {
  const slug = text
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    // Runs are single underscores by now, so one at each end is all there can be.
    .replace(/^_|_$/g, '');
  return slug || fallback;
}

function uniqueKey(name: string, taken: ReadonlySet<string>): string {
  const slug = blueprintSlug(name, 'input');
  let key = slug;
  for (let n = 2; taken.has(key); n++) key = `${slug}_${n}`;
  return key;
}

function setAt(root: unknown, path: Path, value: unknown): void {
  let parent: unknown = root;
  for (const key of path.slice(0, -1)) {
    parent = Array.isArray(parent) || isPlainObject(parent) ? Reflect.get(parent, key) : undefined;
  }
  const last = path.at(-1);
  if (last !== undefined && (Array.isArray(parent) || isPlainObject(parent)))
    Reflect.set(parent, last, value);
}

/**
 * The blueprint as HA stores it (its `!input`s as `BlueprintInput`). Entities,
 * devices and areas are asked for; everything else keeps its value as default.
 */
export function buildBlueprint(
  config: Record<string, unknown>,
  info: { name: string; description?: string; domain: 'automation' | 'script' },
  choices: readonly BlueprintInputChoice[]
): Record<string, unknown> {
  const { id: _id, alias: _alias, description: _description, ...steps } = structuredClone(config);
  const input: Record<string, unknown> = {};
  for (const { value, name, selector } of choices) {
    const key = uniqueKey(name, new Set(Object.keys(input)));
    const initial = value.kind === 'duration' ? durationParts(value.value) : value.value;
    input[key] = {
      name,
      selector,
      ...(REFERENCE_KINDS.has(value.kind) ? {} : { default: initial }),
    };
    for (const path of value.paths) setAt(steps, path, new BlueprintInput(key));
  }
  return {
    blueprint: {
      name: info.name,
      ...(info.description ? { description: info.description } : {}),
      domain: info.domain,
      input,
    },
    ...steps,
  };
}
