/**
 * Which triggers FLODE can hold in a node of its own. Every other trigger is
 * kept verbatim (see `raw-step.ts`), alone or with the `wait_for_trigger` it
 * stands in, so saving never drops or rewrites it.
 */
import { isPlainObject } from './guards';
import { type HATrigger, HATriggerSchema } from './ha-schemas';

/** State/event trigger keys where `null` means something in HA (`to: null` = state changes only, no attribute changes). */
const MEANINGFUL_NULL_KEYS = new Set(['from', 'to', 'not_from', 'not_to']);

/** `null` where HA gives it no meaning FLODE knows. */
function isEmptyField([key, value]: [string, unknown]): boolean {
  return value === null && !MEANINGFUL_NULL_KEYS.has(key);
}

/**
 * A trigger without empty form leftovers — keeps the `null`s HA gives a meaning to, and
 * every `''` (`to: ''` fires on an emptied text helper, no `to` on every change).
 */
export function cleanTrigger(data: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(data).filter((entry) => entry[1] !== undefined && !isEmptyField(entry))
  );
}

/**
 * `trigger` as FLODE's own trigger data, or `null` if FLODE would change it: a field
 * `HATriggerSchema` refuses, a `null` that would be dropped, or no trigger type (a nested
 * `triggers:` list, or a shape from a newer HA), which the schema would make a state trigger.
 */
export function modeledTrigger(trigger: unknown): HATrigger | null {
  if (!isPlainObject(trigger) || !('trigger' in trigger || 'platform' in trigger)) return null;
  if (Object.entries(trigger).some(isEmptyField)) return null;
  return HATriggerSchema.safeParse(trigger).data ?? null;
}

/** The triggers of a `wait_for_trigger` (one mapping or a list), or `null` if FLODE can't hold them all. */
export function modeledWaitTriggers(waitForTrigger: unknown): HATrigger[] | null {
  const triggers = [waitForTrigger].flat().map(modeledTrigger);
  return triggers.every((trigger) => trigger !== null) ? triggers : null;
}
