import { isPlainObject } from './schemas/guards';
import { FlodeMetadataSchema } from './schemas/ha-schemas';

/**
 * The layout of a flow (card positions, notes, frames, colours …) is kept in
 * FLODE's own file. FLODE up to 26.12.7 and C.A.F.E. wrote it into the
 * automation instead, as one of these variables. Such a block is still read,
 * and it goes when the flow is saved or cleaned up.
 */
export const LAYOUT_VARIABLES: readonly string[] = ['_flode_metadata', '_cafe_metadata'];

export interface SplitConfig {
  /** The config without the block, and without `variables:` when only the block was in it. */
  config: Record<string, unknown>;
  /** There was a block, readable or not. */
  hadBlock: boolean;
  /** The layout from the block as it was written, when FLODE can read it. */
  layout?: Record<string, unknown>;
}

/** `value` when it is a layout FLODE can read. */
export function readableLayout(value: unknown): Record<string, unknown> | undefined {
  return isPlainObject(value) && FlodeMetadataSchema.safeParse(value).success ? value : undefined;
}

/** Separates an automation or script from the layout block in it; the user's own variables stay. */
export function splitLayout(config: Record<string, unknown>): SplitConfig {
  const variables = config.variables;
  if (!isPlainObject(variables) || !LAYOUT_VARIABLES.some((name) => name in variables)) {
    return { config, hadBlock: false };
  }
  const own = Object.fromEntries(
    Object.entries(variables).filter(([name]) => !LAYOUT_VARIABLES.includes(name))
  );
  const { variables: _variables, ...rest } = config;
  const layout = LAYOUT_VARIABLES.map((name) => readableLayout(variables[name])).find(Boolean);
  return {
    // In its place: the order of the keys stays as it was.
    config: Object.keys(own).length > 0 ? { ...config, variables: own } : rest,
    hadBlock: true,
    ...(layout ? { layout } : {}),
  };
}
