import { isPlainObject } from '@flode/shared';
import type { TemplateConnection } from '@flode/ui-core';
import { SUMMARY_TRANSLATION_CATEGORIES } from '@flode/ui-core';
import type { HaTrace } from './trace';
/**
 * The slice of Home Assistant's frontend objects FLODE 3 uses. HA passes
 * `hass` into the panel element; everything else (ha-selector, ha-icon,
 * ha-button …) is HA's own web components from the same document.
 */

export interface HassEntityState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed?: string;
}

/** A field of a service as HA's registry describes it (`services.yaml`). */
export interface HassServiceField {
  name?: string;
  selector?: { number?: { unit_of_measurement?: string } | null } & Record<string, unknown>;
  /** Set on a section (e.g. `advanced_fields`), which groups further fields. */
  fields?: Record<string, HassServiceField>;
}

export interface HassService {
  name?: string;
  fields?: Record<string, HassServiceField>;
}

export interface HomeAssistant {
  states: Record<string, HassEntityState>;
  language: string;
  /** The user's profile formats (Profile → Number / Time format). */
  locale?: { language: string; number_format?: string; time_format?: string };
  themes: { darkMode: boolean };
  localize: (key: string, ...args: unknown[]) => string;
  callApi: <T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown) => Promise<T>;
  callWS: <T>(message: Record<string, unknown> & { type: string }) => Promise<T>;
  services?: Record<string, Record<string, HassService>>;
  devices?: Record<string, { name?: string | null; name_by_user?: string | null }>;
  areas?: Record<string, { name: string }>;
  entities?: Record<string, { area_id?: string | null; device_id?: string | null }>;
  config?: { components: string[]; time_zone?: string };
  /** HA's websocket connection (live subscriptions such as `render_template`). */
  connection?: TemplateConnection;
  /** Loads an HA backend translation category (`services`, `title` …) into `localize`. */
  loadBackendTranslation?: (category: string) => Promise<unknown>;
  /** Sidebar setting: `always_hidden` when the user hid it (long-press on "Home Assistant"). */
  dockedSidebar?: 'docked' | 'always_hidden' | 'auto';
  kioskMode?: boolean;
  /** Loads a panel's UI strings into `localize` (HA does this per panel). */
  loadFragmentTranslation?: (fragment: string) => Promise<unknown>;
}

/** HA's description of a service (`light.turn_on`), if it has one. */
export function serviceInfo(hass: HomeAssistant, service: string): HassService | undefined {
  const [domain = '', name = ''] = service.split('.');
  return hass.services?.[domain]?.[name];
}

export function friendlyName(hass: HomeAssistant | undefined, entityId: string): string {
  const name = hass?.states[entityId]?.attributes.friendly_name;
  return typeof name === 'string' ? name : entityId;
}

export type FlowKind = 'automation' | 'script';

export interface AutomationListItem {
  /** Automation or script — they have separate config APIs and ids. */
  kind: FlowKind;
  entityId: string;
  /** Config id (`id:` in automations.yaml) — what the config API takes. */
  configId: string;
  name: string;
  enabled: boolean;
  lastTriggered: string | null;
}

type FlowRef = Pick<AutomationListItem, 'kind' | 'configId'>;

/**
 * The name a flow is edited and saved under: the config's own `alias`. The
 * entity's name is only the fallback for a config without one; after a rename
 * in the entity registry it differs, and saving must not write it over the alias.
 */
export function flowName(config: Record<string, unknown>, entityName: string): string {
  return typeof config.alias === 'string' && config.alias.trim() !== '' ? config.alias : entityName;
}

/** The same automation/script — items are re-created on rename or save, so not by identity. */
export function sameFlow(a: FlowRef | undefined, b: FlowRef | undefined): boolean {
  return a !== undefined && b !== undefined && a.kind === b.kind && a.configId === b.configId;
}

/** Every UI-editable automation HA knows (entities with a config `id`). */
export function listAutomations(hass: HomeAssistant): AutomationListItem[] {
  return Object.values(hass.states)
    .filter((s) => s.entity_id.startsWith('automation.'))
    .flatMap((s) => {
      const id = s.attributes.id;
      if (typeof id !== 'string' && typeof id !== 'number') return [];
      const last = s.attributes.last_triggered;
      return [
        {
          kind: 'automation' as const,
          entityId: s.entity_id,
          configId: String(id),
          name: friendlyName(hass, s.entity_id),
          enabled: s.state === 'on',
          lastTriggered: typeof last === 'string' ? last : null,
        },
      ];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

const SCRIPT_PREFIX = 'script.';

/**
 * Script config ids by entity id. A script's config id is its registry
 * `unique_id` — the entity's object id only until the entity gets renamed
 * (config id `flur_licht`, entity `script.flur`). Filled by `syncScriptIds`.
 */
const scriptConfigIds = new Map<string, string>();
let scriptIdSync: Promise<boolean> | null = null;
/** After HA refused the lookup: not before this time again (`hass` changes many times a second). */
let scriptIdRetryAt = 0;
const SCRIPT_ID_RETRY_MS = 60_000;

function scriptEntityIds(hass: HomeAssistant): string[] {
  return Object.keys(hass.states).filter((id) => id.startsWith(SCRIPT_PREFIX));
}

/** The config id of script `entityId` (`script.flur` → `flur_licht` after a rename). */
export function scriptConfigId(entityId: string): string {
  return scriptConfigIds.get(entityId) ?? entityId.slice(SCRIPT_PREFIX.length);
}

/** Asks HA for the config ids of these scripts; `true` when one is new to FLODE. */
async function readScriptIds(hass: HomeAssistant, entityIds: string[]): Promise<boolean> {
  const entries = await hass.callWS<unknown>({
    type: 'config/entity_registry/get_entries',
    entity_ids: entityIds,
  });
  let changed = false;
  for (const entityId of entityIds) {
    const entry = isPlainObject(entries) ? entries[entityId] : undefined;
    const uniqueId =
      isPlainObject(entry) && typeof entry.unique_id === 'string' ? entry.unique_id : null;
    const configId = uniqueId ?? entityId.slice(SCRIPT_PREFIX.length);
    if (configId !== scriptConfigId(entityId)) changed = true;
    scriptConfigIds.set(entityId, configId);
  }
  return changed;
}

/** Asks again for every script, so that nothing is guessed; `false` when HA doesn't answer. */
export async function refreshScriptIds(hass: HomeAssistant): Promise<boolean> {
  const entityIds = scriptEntityIds(hass);
  if (entityIds.length === 0) return true;
  try {
    await readScriptIds(hass, entityIds);
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads the config ids of scripts not looked up yet from HA's entity
 * registry. Resolves `true` when an id differs from the entity's object id
 * (the script lists must then be rendered again).
 */
export async function syncScriptIds(hass: HomeAssistant): Promise<boolean> {
  while (scriptIdSync) await scriptIdSync;
  const missing = scriptEntityIds(hass).filter((id) => !scriptConfigIds.has(id));
  if (missing.length === 0 || Date.now() < scriptIdRetryAt) return false;
  scriptIdSync = readScriptIds(hass, missing).catch(() => {
    // Unknown ones keep their object id and are asked for again a minute later.
    scriptIdRetryAt = Date.now() + SCRIPT_ID_RETRY_MS;
    return false;
  });
  try {
    return await scriptIdSync;
  } finally {
    scriptIdSync = null;
  }
}

/** Every script HA knows, by its config id (see `scriptConfigId`). */
export function listScripts(hass: HomeAssistant): AutomationListItem[] {
  return Object.values(hass.states)
    .filter((s) => s.entity_id.startsWith(SCRIPT_PREFIX))
    .map((s) => {
      const last = s.attributes.last_triggered;
      return {
        kind: 'script' as const,
        entityId: s.entity_id,
        configId: scriptConfigId(s.entity_id),
        name: friendlyName(hass, s.entity_id),
        enabled: true,
        lastTriggered: typeof last === 'string' ? last : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function listFlows(hass: HomeAssistant, kind: FlowKind): AutomationListItem[] {
  return kind === 'script' ? listScripts(hass) : listAutomations(hass);
}

/**
 * Config id for a new script from its name — like HA's script editor
 * (`Flur Licht` → `flur_licht`), unique among the existing scripts' config
 * ids and entity ids (call `syncScriptIds` first so renamed ones are known).
 */
export function newScriptId(
  hass: HomeAssistant,
  alias: string,
  alsoTaken: ReadonlySet<string> = new Set()
): string {
  const base =
    alias
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ß/g, 'ss')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'script';
  const taken = new Set(scriptEntityIds(hass).map(scriptConfigId));
  let id = base;
  for (let n = 2; taken.has(id) || alsoTaken.has(id) || hass.states[`${SCRIPT_PREFIX}${id}`]; n++)
    id = `${base}_${n}`;
  return id;
}

/**
 * `newScriptId`, also clear of scripts HA has in scripts.yaml without an entity
 * (broken or removed ones) — saving a new script must never write over one.
 */
export async function freeScriptId(hass: HomeAssistant, alias: string): Promise<string> {
  const stored = new Set<string>();
  for (;;) {
    const id = newScriptId(hass, alias, stored);
    const existing = await storedConfigBeforeWrite(hass, 'script', id);
    if (!isPlainObject(existing)) return id;
    stored.add(id);
  }
}

/**
 * HA's stored config could not be read before writing (server error, lost
 * connection). Saving stops then: FLODE can't tell what it would write over.
 */
export class StoredConfigUnreadableError extends Error {
  constructor(kind: FlowKind, configId: string, cause: unknown) {
    super(`${kind} ${configId}: stored config could not be read – not saved`, { cause });
  }
}

/** HA answered 404 — `hass.callApi` rejects with the HTTP status in `status_code`. */
function isNotFound(error: unknown): boolean {
  return isPlainObject(error) && error.status_code === 404;
}

/**
 * The config HA has stored for a flow, read right before writing it; `null`
 * only when HA has none (404). Any other failure throws
 * `StoredConfigUnreadableError` — the checks that rely on it fail closed.
 */
export async function storedConfigBeforeWrite(
  hass: HomeAssistant,
  kind: FlowKind,
  configId: string
): Promise<unknown> {
  try {
    return await hass.callApi<unknown>('GET', `config/${kind}/config/${configId}`);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw new StoredConfigUnreadableError(kind, configId, error);
  }
}

export async function loadFlowConfig(
  hass: HomeAssistant,
  kind: FlowKind,
  configId: string
): Promise<Record<string, unknown>> {
  const config = await hass.callApi<unknown>('GET', `config/${kind}/config/${configId}`);
  if (!isPlainObject(config)) throw new Error(`No config for ${kind} ${configId}`);
  return config;
}

/** JSON with sorted keys — the same config always gives the same text. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (isPlainObject(value)) {
    const entries = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * A short fingerprint of a config as HA has it stored. FLODE remembers it
 * when opening or saving a flow; a different one later means the flow was
 * changed in HA meanwhile (HA's editor, YAML, another window).
 */
export function configFingerprint(config: Record<string, unknown>): string {
  const text = stableJson(config);
  // FNV-1a (32 bit) plus the length — enough to tell two versions apart.
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${text.length.toString(36)}-${hash.toString(36)}`;
}

/** Whether two configs HA answered with are the same (`null`: it has none). */
export function isSameConfig(one: unknown, other: unknown): boolean {
  return isPlainObject(one) && isPlainObject(other)
    ? configFingerprint(one) === configFingerprint(other)
    : isPlainObject(one) === isPlainObject(other);
}

/** The flow was changed in HA between comparing and writing: nothing was written. */
export class ChangedMeanwhileError extends Error {
  constructor() {
    super('It was changed in Home Assistant meanwhile');
  }
}

/** Made from a blueprint — its steps live in the blueprint, only its inputs in the config. */
export function usesBlueprint(config: Record<string, unknown>): boolean {
  return 'use_blueprint' in config;
}

/** The blueprint a flow is made from (`use_blueprint.path`), if any. */
export function blueprintPath(config: Record<string, unknown>): string | undefined {
  const use = config.use_blueprint;
  return isPlainObject(use) && typeof use.path === 'string' ? use.path : undefined;
}

/** The inputs a flow made from a blueprint sets (`use_blueprint.input`). */
export function blueprintInputs(config: Record<string, unknown>): Record<string, unknown> {
  const use = config.use_blueprint;
  return isPlainObject(use) && isPlainObject(use.input) ? use.input : {};
}

/** A blueprint flow as it is saved: everything HA stored, with the inputs, name and description as edited. */
export function blueprintSaveConfig(
  config: Record<string, unknown>,
  {
    name,
    description = '',
    metadata,
  }: { name: string; description?: string; metadata?: { icon?: string } }
): Record<string, unknown> {
  const { icon: _icon, ...rest } = config;
  return {
    ...rest,
    ...(metadata?.icon ? { icon: metadata.icon } : {}),
    alias: name,
    ...(description || 'description' in config ? { description } : {}),
  };
}

/**
 * A blueprint flow's steps with its inputs filled in — HA's own
 * `blueprint/substitute` (what HA's "Take control" uses). For showing only.
 */
export async function substituteBlueprint(
  hass: HomeAssistant,
  kind: FlowKind,
  config: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const result = await hass.callWS<unknown>({
    type: 'blueprint/substitute',
    domain: kind,
    path: blueprintPath(config) ?? '',
    input: blueprintInputs(config),
  });
  const substituted = isPlainObject(result) ? result.substituted_config : undefined;
  if (!isPlainObject(substituted)) throw new Error('blueprint/substitute: no config');
  return substituted;
}

/** An input of a blueprint — or a section grouping further inputs. */
export interface BlueprintInputInfo {
  name?: string;
  description?: string;
  default?: unknown;
  selector?: Record<string, unknown>;
  input?: Record<string, BlueprintInputInfo | null>;
}

/** The inputs of the blueprint at `path`, as it describes them. */
export async function loadBlueprintInputs(
  hass: HomeAssistant,
  kind: FlowKind,
  path: string
): Promise<Record<string, BlueprintInputInfo | null>> {
  const blueprints = await hass.callWS<
    Record<
      string,
      { metadata?: { input?: Record<string, BlueprintInputInfo | null> }; error?: string }
    >
  >({ type: 'blueprint/list', domain: kind });
  const blueprint = blueprints[path];
  if (!blueprint?.metadata) throw new Error(blueprint?.error ?? path);
  return blueprint.metadata.input ?? {};
}

/** Stores a new blueprint in HA; `false` when its file already exists (never overwritten). */
export async function saveBlueprint(
  hass: HomeAssistant,
  kind: FlowKind,
  path: string,
  yaml: string
): Promise<boolean> {
  try {
    await hass.callWS({ type: 'blueprint/save', domain: kind, path, yaml });
    return true;
  } catch (error) {
    if (isPlainObject(error) && error.code === 'already_exists') return false;
    throw error;
  }
}

/**
 * Writes a flow's config. Never steps over a flow made from a blueprint, nor
 * a blueprint's inputs over steps (HA's version is read right before writing,
 * whatever the open tab believes) — the other one would be lost. `check` gets
 * that last version (`null`: HA has none) and may throw to stop; nothing is
 * read or waited for between it and writing.
 */
export async function saveFlowConfig(
  hass: HomeAssistant,
  kind: FlowKind,
  configId: string,
  config: Record<string, unknown>,
  check: (stored: unknown) => void = () => undefined
): Promise<void> {
  const stored = await storedConfigBeforeWrite(hass, kind, configId);
  if (isPlainObject(stored) && usesBlueprint(stored) !== usesBlueprint(config)) {
    throw new Error(
      usesBlueprint(stored)
        ? `${kind} ${configId} is made from a blueprint – not overwritten`
        : `${kind} ${configId} is no longer made from a blueprint – not overwritten`
    );
  }
  check(stored);
  await hass.callApi('POST', `config/${kind}/config/${configId}`, config);
}

interface CardHelpers {
  createCardElement: (config: { type: string }) => Promise<{
    constructor: { getConfigElement?: () => Promise<unknown> };
  }>;
}

declare global {
  interface Window {
    loadCardHelpers?: () => Promise<CardHelpers>;
  }
}

let selectorLoad: Promise<boolean> | null = null;

async function probeHaSelector(): Promise<boolean> {
  try {
    const helpers = await window.loadCardHelpers?.();
    const card = await helpers?.createCardElement({ type: 'button' });
    await card?.constructor.getConfigElement?.();
  } catch {
    // Falls through to the definition check.
  }
  return customElements.get('ha-selector') !== undefined;
}

/**
 * HA registers `ha-selector` lazily; opening a card editor forces it
 * (same probe the current FLODE uses). Resolves `false` when it can't.
 */
export function ensureHaSelector(): Promise<boolean> {
  if (customElements.get('ha-selector')) return Promise.resolve(true);
  selectorLoad ??= probeHaSelector();
  return selectorLoad;
}

interface RouteLoader {
  routerOptions: { routes: Record<string, { load: () => Promise<unknown> }> };
}

export const AUTOMATION_EDITOR_TAGS = [
  'ha-script-editor',
  'ha-script-fields',
  'ha-automation-trigger-editor',
  'ha-automation-condition-editor',
  'ha-automation-action-editor',
  'ha-automation-trigger',
  'ha-automation-condition',
  'ha-automation-action',
];

let editorLoad: Promise<boolean> | null = null;

async function loadAutomationEditors(): Promise<boolean> {
  try {
    // HA only registers its automation editors inside the config panel. Resolve
    // that panel's route loaders the way HA itself does when you open
    // Settings → Automations — nothing gets rendered.
    await customElements.whenDefined('partial-panel-resolver');
    const resolver = document.createElement('partial-panel-resolver') as unknown as {
      _getRoutes: (panels: Record<string, unknown>) => RouteLoader['routerOptions'];
    };
    const routes = resolver._getRoutes({
      flode_config: { url_path: 'flode_config', component_name: 'config' },
    }).routes;
    await routes.flode_config?.load();
    await customElements.whenDefined('ha-panel-config');
    const config = document.createElement('ha-panel-config') as unknown as RouteLoader;
    await config.routerOptions.routes.automation?.load();
    await config.routerOptions.routes.script?.load();
  } catch {
    // Falls through to the definition check — the inspector keeps the YAML editor.
  }
  return AUTOMATION_EDITOR_TAGS.every((tag) => customElements.get(tag) !== undefined);
}

/**
 * HA's own trigger/condition/action editors and add dialogs — the forms of
 * Settings → Automations. Resolves `false` if this HA version can't provide them.
 */
export function ensureAutomationEditors(hass: HomeAssistant | undefined): Promise<boolean> {
  // The editors' labels live in the config panel's translation fragment.
  editorLoad ??= Promise.all([
    AUTOMATION_EDITOR_TAGS.every((tag) => customElements.get(tag))
      ? Promise.resolve(true)
      : loadAutomationEditors(),
    hass?.loadFragmentTranslation?.('config').catch(() => undefined),
  ]).then(([ready]) => {
    // Not ready (yet): the next caller tries again instead of getting `false` forever.
    if (!ready) editorLoad = null;
    return ready;
  });
  return editorLoad;
}

const translationsLoaded = new Set<string>();

/** HA's own names for services, triggers, conditions and integrations (once per language). */
export function loadSummaryTranslations(hass: HomeAssistant): void {
  if (translationsLoaded.has(hass.language)) return;
  translationsLoaded.add(hass.language);
  for (const category of SUMMARY_TRANSLATION_CATEGORIES) {
    void hass.loadBackendTranslation?.(category).catch(() => undefined);
  }
}

// ---- automation settings: HA's own rename + mode dialogs --------------------

/** Automation-level settings HA's dialogs edit (alias/description, mode/max). */
export interface AutomationSettings {
  alias: string;
  description: string;
  mode: string;
  max?: number;
  max_exceeded?: string;
  /** Scripts only (HA's rename dialog offers it for scripts). */
  icon?: string;
}

/** Area / category / labels as HA's rename dialog returns them (entity registry, not config). */
export interface RegistryUpdate {
  area?: string | null;
  category?: string | null;
  labels?: string[];
}

export interface RegistryEntry {
  entity_id: string;
  area_id?: string | null;
  labels?: string[];
  categories?: Record<string, string | null>;
}

type DialogKind = 'alias' | 'mode';

/** HA's editor element per flow kind and the names its dialog methods use. */
const EDITOR = {
  automation: {
    tag: 'ha-automation-editor',
    alias: '_promptAutomationAlias',
    mode: '_promptAutomationMode',
    idKey: 'automationId',
    save: '_saveAutomation',
  },
  script: {
    tag: 'ha-script-editor',
    alias: '_promptScriptAlias',
    mode: '_promptScriptMode',
    idKey: 'scriptId',
    save: '_saveScript',
  },
} as const satisfies Record<FlowKind, Record<string, string>>;

/** Editor state HA's dialog methods read: config id and registry entry (scripts look it up by `unique_id`). */
function editorIdentity(
  flowKind: FlowKind,
  configId: string | undefined,
  entry: RegistryEntry | null | undefined
): Record<string, unknown> {
  return {
    [EDITOR[flowKind].idKey]: configId,
    registryEntry: entry ?? undefined,
    entityRegistry: entry && configId ? [{ ...entry, unique_id: configId }] : [],
  };
}

/**
 * Runs one of HA's automation-editor dialog methods (rename, mode, "unsaved
 * changes"). They're methods of HA's own editor that read and write
 * `this.config` etc.; `host` stands in for that editor (it must be in the
 * document so HA's dialog event reaches `home-assistant`). Returns what the
 * method resolved plus the host carrying the edited state.
 */
async function runEditorDialog(
  hass: HomeAssistant,
  host: HTMLElement,
  flowKind: FlowKind,
  method: string,
  state: Record<string, unknown>
): Promise<{ result: unknown; editor: HTMLElement; changed: boolean } | null> {
  if (!(await ensureAutomationEditors(hass))) return null;
  const run: unknown = customElements.get(EDITOR[flowKind].tag)?.prototype[method];
  if (typeof run !== 'function') return null;
  let changed = false;
  const legacy = Object.fromEntries(
    Object.entries(state).flatMap(([key, value]) => {
      const old = LEGACY_EDITOR_FIELDS[key];
      return old ? [[old, value]] : [];
    })
  );
  const editor = Object.assign(
    host,
    state,
    { _dirty: false, ...legacy },
    {
      hass,
      _updateDirtyState: () => {
        changed = true;
      },
      // HA 2026.10's "unsaved changes" dialog calls this on "Don't save"; without it the promise never resolves.
      _markDirtyStateClean: () => undefined,
      requestUpdate: () => undefined,
    }
  );
  initialEditorState.set(editor, state);
  const wasDirty = Reflect.get(editor, '_dirty') === true;
  const result: unknown = await Reflect.apply(run, editor, []);
  // HA before 2026.9 marks the change with `this._dirty = true` instead of `_updateDirtyState()`.
  if (!wasDirty && Reflect.get(editor, '_dirty') === true) changed = true;
  return { result, editor, changed };
}

/**
 * HA renamed its editors' internal fields in 2026.9 (`_config` → `config` …).
 * The dialogs of both generations read and write their own names, so FLODE
 * sets both and reads back whichever the dialog changed.
 */
const LEGACY_EDITOR_FIELDS: Record<string, string> = {
  config: '_config',
  entityRegistryUpdate: '_entityRegistryUpdate',
  registryEntry: '_registryEntry',
  currentEntityId: '_entityId',
  isDirtyState: '_dirty',
  entityRegCreated: '_entityRegCreated',
};
const initialEditorState = new WeakMap<HTMLElement, Record<string, unknown>>();

function editorField(editor: HTMLElement, name: string): unknown {
  const current: unknown = Reflect.get(editor, name);
  const oldName = LEGACY_EDITOR_FIELDS[name];
  if (!oldName) return current;
  const old: unknown = Reflect.get(editor, oldName);
  const initial = initialEditorState.get(editor)?.[name];
  return old !== undefined && old !== initial ? old : current;
}

function settingsFrom(editor: HTMLElement, fallback: AutomationSettings): AutomationSettings {
  const config = editorField(editor, 'config');
  if (!isPlainObject(config)) return fallback;
  return {
    alias: typeof config.alias === 'string' ? config.alias : fallback.alias,
    description: typeof config.description === 'string' ? config.description : '',
    mode: typeof config.mode === 'string' ? config.mode : 'single',
    max: typeof config.max === 'number' ? config.max : undefined,
    max_exceeded: typeof config.max_exceeded === 'string' ? config.max_exceeded : undefined,
    icon: typeof config.icon === 'string' && config.icon ? config.icon : undefined,
  };
}

function registryUpdateFrom(editor: HTMLElement): RegistryUpdate | undefined {
  const update = editorField(editor, 'entityRegistryUpdate');
  return isPlainObject(update) ? update : undefined;
}

/**
 * HA's save dialog only shows a name when the config has an alias — and then
 * turns into "Rename" with its button disabled until something changes. A new
 * flow that already has a name keeps the empty alias (so it stays "Save") and
 * gets its name typed into the dialog once it opens. Without the dialog (HA
 * changed it) the field simply keeps HA's default name.
 */
function prefillSaveDialog(config: Record<string, unknown>, name: string): void {
  const deadline = Date.now() + 3000;
  const tick = () => {
    const dialog = document
      .querySelector('home-assistant')
      ?.shadowRoot?.querySelector('ha-dialog-automation-save');
    const params: unknown = dialog ? Reflect.get(dialog, '_params') : undefined;
    // HA keeps the dialog element around — only touch it once it shows our config.
    if (dialog && isPlainObject(params) && params.config === config) {
      Reflect.set(dialog, '_newName', name);
      const requestUpdate: unknown = Reflect.get(dialog, 'requestUpdate');
      if (typeof requestUpdate === 'function') Reflect.apply(requestUpdate, dialog, []);
      return;
    }
    if (Date.now() < deadline) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Opens HA's own "rename" (name, description, area, category, labels) or
 * "mode" dialog — the ones of Settings → Automations. Resolves the edited
 * settings, or `null` when cancelled.
 */
export async function promptAutomationDialog(
  hass: HomeAssistant,
  host: HTMLElement,
  target: { flowKind: FlowKind; configId: string | undefined },
  kind: DialogKind,
  settings: AutomationSettings,
  registry: { entry?: RegistryEntry | null; update?: RegistryUpdate },
  /** A name for the still empty "save" dialog of a new flow that already got one (#25). */
  prefillName?: string
): Promise<{ settings: AutomationSettings; registryUpdate?: RegistryUpdate } | null> {
  const config = { ...settings };
  if (prefillName) prefillSaveDialog(config, prefillName);
  const run = await runEditorDialog(hass, host, target.flowKind, EDITOR[target.flowKind][kind], {
    ...editorIdentity(target.flowKind, target.configId, registry.entry),
    config,
    entityRegistryUpdate: registry.update,
  });
  if (!run?.changed) return null;
  return {
    settings: settingsFrom(run.editor, settings),
    registryUpdate: registryUpdateFrom(run.editor),
  };
}

/**
 * HA's own "unsaved changes" dialog (Save / Discard / Cancel), as HA's
 * editor shows it when leaving. `save` runs when the user picks Save, with
 * the name etc. entered there. Resolves `true` to go on (saved or
 * discarded), `false` to stay.
 */
export async function confirmUnsavedChanges(
  hass: HomeAssistant,
  host: HTMLElement,
  options: {
    flowKind: FlowKind;
    /** `undefined` for a flow that isn't in HA yet. */
    configId: string | undefined;
    settings: AutomationSettings;
    registry: { entry?: RegistryEntry | null; update?: RegistryUpdate };
    save: (settings: AutomationSettings, registryUpdate?: RegistryUpdate) => Promise<boolean>;
  }
): Promise<boolean> {
  const run = await runEditorDialog(hass, host, options.flowKind, 'confirmUnsavedChanged', {
    ...editorIdentity(options.flowKind, options.configId, options.registry.entry),
    isDirtyState: true,
    config: { ...options.settings },
    entityRegistryUpdate: options.registry.update,
    [EDITOR[options.flowKind].save]: async function (this: HTMLElement) {
      const ok = await options.save(settingsFrom(this, options.settings), registryUpdateFrom(this));
      if (!ok) throw new Error('save failed');
    },
  });
  return run?.result === true;
}

/**
 * HA's own "run script": a script with input fields opens HA's more-info
 * dialog to fill them in, otherwise it starts right away with HA's
 * "triggered" toast. Runs the version saved in HA. `closed` settles when that
 * dialog closes (missing without one).
 */
export async function runScript(
  hass: HomeAssistant,
  host: HTMLElement,
  script: { entityId: string; configId: string; name: string }
): Promise<{ closed?: Promise<void> }> {
  const dialog: { closed?: Promise<void> } = {};
  const onDialog = () => {
    dialog.closed = new Promise((resolve) => {
      const onClosed = (event: Event) => {
        // HA hangs `detail` on a plain Event.
        const detail: unknown = Reflect.get(event, 'detail');
        if (!isPlainObject(detail) || detail.dialog !== 'ha-more-info-dialog') return;
        window.removeEventListener('dialog-closed', onClosed);
        resolve();
      };
      window.addEventListener('dialog-closed', onClosed);
    });
  };
  window.addEventListener('hass-more-info', onDialog, { once: true });
  try {
    await runEditorDialog(hass, host, 'script', '_runScript', {
      currentEntityId: script.entityId,
      scriptId: script.configId,
      config: { alias: script.name },
    });
  } finally {
    window.removeEventListener('hass-more-info', onDialog);
  }
  return dialog;
}

/**
 * HA's own "Run actions" of an automation: the saved version, past its
 * triggers and the conditions at the top. Resolves when the run is over.
 */
export async function runAutomation(hass: HomeAssistant, entityId: string): Promise<void> {
  await hass.callWS({
    type: 'call_service',
    domain: 'automation',
    service: 'trigger',
    service_data: { entity_id: entityId, skip_condition: true },
  });
}

/** When HA last started this automation or script. */
export function lastTriggered(hass: HomeAssistant | undefined, entityId: string): string | null {
  const last = hass?.states[entityId]?.attributes.last_triggered;
  return typeof last === 'string' ? last : null;
}

export async function getRegistryEntry(
  hass: HomeAssistant,
  entityId: string
): Promise<RegistryEntry | null> {
  try {
    return await hass.callWS<RegistryEntry>({
      type: 'config/entity_registry/get',
      entity_id: entityId,
    });
  } catch {
    return null;
  }
}

/** Waits for HA to create the entity of a freshly saved automation. */
export async function waitForAutomationEntity(
  getHass: () => HomeAssistant | undefined,
  kind: FlowKind,
  configId: string,
  timeoutMs = 5000
): Promise<string | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const hass = getHass();
    const found = hass && listFlows(hass, kind).find((a) => a.configId === configId);
    if (found) return found.entityId;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return null;
}

/** Applies area / category / labels the way HA's automation editor does after saving. */
export async function applyRegistryUpdate(
  hass: HomeAssistant,
  kind: FlowKind,
  entityId: string,
  update: RegistryUpdate
): Promise<void> {
  await hass.callWS({
    type: 'config/entity_registry/update',
    entity_id: entityId,
    // HA's dialog says "none" with an empty text, which HA itself refuses ("Area '' not found").
    // Categories are per scope — a script's category lives under `script`.
    categories: { [kind]: update.category || null },
    labels: update.labels ?? [],
    area_id: update.area || null,
  });
}

/** Readable text for errors from `hass.callApi` / `callWS` (HA puts the reason in `body.message`). */
/** A Lit element's first render; `null` for anything else. */
export function updateCompleteOf(element: Element): Promise<unknown> | null {
  const done: unknown = Reflect.get(element, 'updateComplete');
  return done instanceof Promise ? done : null;
}

/**
 * Opens the "If" conditions of an if block in HA's action editor: HA keeps
 * them collapsed, so only its generic text ("If a template renders true")
 * shows (#43). Only the block's own list, not the conditions of nested steps.
 * HA's rows have `expand()` since at least 2026.3.
 */
export async function expandIfConditions(editor: Element): Promise<void> {
  await customElements.whenDefined('ha-automation-action-if');
  await updateCompleteOf(editor);
  const block = editor.shadowRoot?.querySelector('ha-automation-action-if');
  if (!block) return;
  await updateCompleteOf(block);
  const list = block.shadowRoot?.querySelector('ha-automation-condition');
  if (!list) return;
  await updateCompleteOf(list);
  for (const row of list.shadowRoot?.querySelectorAll('ha-automation-condition-row') ?? []) {
    const expand: unknown = Reflect.get(row, 'expand');
    if (typeof expand === 'function') expand.call(row);
  }
}

export function errorMessage(error: unknown): string {
  if (isPlainObject(error)) {
    const body = error.body;
    if (isPlainObject(body) && typeof body.message === 'string') return body.message;
    if (typeof error.message === 'string') return error.message;
    if (typeof error.error === 'string') return error.error;
    // The websocket's own errors, e.g. "Connection lost": `{ error: { code, message } }`.
    if (isPlainObject(error.error) && typeof error.error.message === 'string')
      return error.error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

// ---- runs (traces) — HA's own trace viewer elements ----------------------------

export interface TraceListItem {
  run_id: string;
  state: string;
  script_execution?: string | null;
  timestamp: { start: string; finish?: string | null };
  error?: string;
}

export async function listTraces(
  hass: HomeAssistant,
  kind: FlowKind,
  configId: string
): Promise<TraceListItem[]> {
  const runs = await hass.callWS<TraceListItem[]>({
    type: 'trace/list',
    domain: kind,
    item_id: configId,
  });
  // Newest first, like HA's trace page.
  return [...runs].sort((a, b) => b.timestamp.start.localeCompare(a.timestamp.start));
}

export function getTrace(
  hass: HomeAssistant,
  kind: FlowKind,
  configId: string,
  runId: string
): Promise<HaTrace> {
  return hass.callWS({ type: 'trace/get', domain: kind, item_id: configId, run_id: runId });
}

/** The flow's newest run as HA recorded it, `null` when it never ran. */
export async function getLatestTrace(
  hass: HomeAssistant,
  kind: FlowKind,
  configId: string
): Promise<HaTrace | null> {
  const [latest] = await listTraces(hass, kind, configId);
  return latest ? getTrace(hass, kind, configId, latest.run_id) : null;
}

/** Logbook lines caused by a run (what HA's timeline shows between the steps). */
export async function getRunLogbook(
  hass: HomeAssistant,
  start: string,
  contextId: string
): Promise<unknown[]> {
  if (!hass.config?.components.includes('logbook')) return [];
  try {
    return await hass.callWS<unknown[]>({
      type: 'logbook/get_events',
      start_time: start,
      context_id: contextId,
    });
  } catch {
    return [];
  }
}

let traceViewerLoad: Promise<boolean> | null = null;

async function loadTraceViewer(hass: HomeAssistant | undefined): Promise<boolean> {
  await ensureAutomationEditors(hass);
  try {
    const automation = document.createElement('ha-config-automation') as unknown as RouteLoader;
    await automation.routerOptions.routes.trace?.load();
  } catch {
    // Falls through to the definition check.
  }
  return ['hat-trace-timeline', 'ha-trace-path-details'].every(
    (tag) => customElements.get(tag) !== undefined
  );
}

/** HA's trace timeline and step details live in the automation trace page's chunk. */
export function ensureTraceViewer(hass: HomeAssistant | undefined): Promise<boolean> {
  traceViewerLoad ??= loadTraceViewer(hass);
  return traceViewerLoad;
}

/** Opens another HA page the way HA's own links do (no reload). */
export function navigateInHa(path: string): void {
  window.history.pushState(null, '', path);
  window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
}
