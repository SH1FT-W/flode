import type { FlowKind, HomeAssistant } from '../ha';

/** The integration that answers: with the layout file, the one before it (26.12.7), or a broken file. */
export type Backend = 'file' | 'old' | 'broken';

type Config = Record<string, unknown>;

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const connectionLost = {
  type: 'result',
  success: false,
  error: { code: 3, message: 'Connection lost' },
};

export interface FakeFlow {
  config: Config;
  /** `current` runs. */
  running?: number;
  /** Lives in a package: HA runs it, the config API doesn't know it. */
  yamlOnly?: boolean;
  /** Without entity (disabled in the registry). */
  noEntity?: boolean;
  /** Its entity was renamed to this (without domain). */
  entity?: string;
  /** Switched off. */
  off?: boolean;
  /** What the integration says speaks against saving it. */
  reason?: string;
  /** HA gave it an id in the file and still runs it without. */
  runsWithoutId?: boolean;
}

/**
 * Home Assistant as FLODE sees it: the config API and FLODE's websocket
 * commands over data in memory. `fault` is asked before and after each call
 * takes effect and may let the connection drop there.
 */
export class FakeHa {
  flows: Record<FlowKind, Record<string, FakeFlow>> = { automation: {}, script: {} };
  layouts: Record<FlowKind, Record<string, Config>> = { automation: {}, script: {} };
  backend: Backend = 'file';
  unreadable: string[] = [];
  /** Every write, in order: `POST automation/1`, `set automation/1`. */
  log: string[] = [];
  fault: (call: string, when: 'before' | 'after') => unknown = () => undefined;

  yaml(kind: FlowKind, id: string): Config | undefined {
    return this.flows[kind][id]?.config;
  }

  private async around<T>(call: string, run: () => T): Promise<T> {
    // In real life every answer takes a moment: others get their turn.
    await Promise.resolve();
    const before = this.fault(call, 'before');
    if (before) throw before;
    const result = run();
    const after = this.fault(call, 'after');
    if (after) throw after;
    return result;
  }

  private api(method: string, path: string, body: unknown): unknown {
    const [, kind, , id] = path.split('/') as [string, FlowKind, string, string];
    const flow = this.flows[kind][id];
    if (method === 'GET') {
      if (!flow || flow.yamlOnly)
        throw { status_code: 404, body: { message: 'Resource not found' } };
      return copy(flow.config);
    }
    this.log.push(`POST ${kind}/${id}`);
    const config = copy(body as Config);
    this.flows[kind][id] = { ...flow, config: kind === 'automation' ? { id, ...config } : config };
    if (typeof config.initial_state === 'boolean') this.flows[kind][id].off = !config.initial_state;
    return { result: 'ok' };
  }

  private ws(message: Config): unknown {
    const { type } = message;
    if (typeof type === 'string' && type.startsWith('flode/layout/')) {
      if (this.backend === 'old') throw { code: 'unknown_command', message: 'Unknown command.' };
      if (type === 'flode/layout/blocks') return this.blocks();
      if (this.backend === 'broken') throw { code: 'layout_error', message: 'cannot be read' };
      const file = this.layouts[message.kind as FlowKind];
      const id = String(message.config_id);
      if (type === 'flode/layout/get') return { layout: file[id] ? copy(file[id]) : null };
      this.log.push(`set ${message.kind}/${id}`);
      file[id] = copy(message.layout as Config);
      return null;
    }
    if (type === 'automation/config' || type === 'script/config') {
      const [kind, id] = String(message.entity_id).split('.') as [FlowKind, string];
      return { config: copy(this.byEntity(kind, id)?.[1].config ?? null) };
    }
    if (type === 'config/entity_registry/get_entries') {
      const entityIds = message.entity_ids as string[];
      return Object.fromEntries(
        entityIds.map((entityId) => {
          const found = this.byEntity('script', entityId.slice('script.'.length));
          return [entityId, found ? { unique_id: found[0] } : null];
        })
      );
    }
    if (type === 'config/entity_registry/get') return { entity_id: message.entity_id };
    throw { code: 'unknown_command', message: `not faked: ${type}` };
  }

  private byEntity(kind: FlowKind, name: string): [string, FakeFlow] | undefined {
    return Object.entries(this.flows[kind]).find(([id, flow]) => (flow.entity ?? id) === name);
  }

  private blocks(): unknown {
    const flows = (['automation', 'script'] as const).flatMap((kind) =>
      Object.entries(this.flows[kind])
        .filter(([, flow]) => !flow.yamlOnly)
        .filter(([, { config }]) =>
          ['_flode_metadata', '_cafe_metadata'].some(
            (name) => name in ((config.variables as Config | undefined) ?? {})
          )
        )
        .map(([id, { config, reason }]) => ({
          kind,
          config_id: id,
          name: config.alias ?? id,
          reason: 'use_blueprint' in config ? 'blueprint' : (reason ?? null),
          ...('initial_state' in config ? { initial_state: config.initial_state } : {}),
        }))
    );
    return { flows, unreadable: this.unreadable };
  }

  get hass(): HomeAssistant {
    const states: HomeAssistant['states'] = {};
    for (const kind of ['automation', 'script'] as const) {
      for (const [id, flow] of Object.entries(this.flows[kind])) {
        if (flow.noEntity) continue;
        const entity_id = `${kind}.${flow.entity ?? id}`;
        states[entity_id] = {
          entity_id,
          state: (kind === 'automation' ? !flow.off : flow.running) ? 'on' : 'off',
          attributes: {
            friendly_name: String(flow.config.alias ?? id),
            current: flow.running ?? 0,
            ...(kind === 'automation' && 'id' in flow.config && !flow.runsWithoutId ? { id } : {}),
          },
        };
      }
    }
    return {
      language: 'en',
      states,
      themes: { darkMode: false },
      localize: (key) => key,
      callApi: <T>(method: string, path: string, body?: unknown) =>
        this.around(`${method} ${path}`, () => this.api(method, path, body) as T),
      callWS: <T>(message: Config & { type: string }) =>
        this.around(message.type, () => this.ws(message) as T),
      config: { components: [] },
    };
  }

  /** Lets the connection drop once, at the next call that starts with `call`. */
  dropAt(call: string, when: 'before' | 'after'): void {
    this.fault = (current, moment) => {
      if (moment !== when || !current.startsWith(call)) return undefined;
      this.fault = () => undefined;
      return connectionLost;
    };
  }
}

export { connectionLost };

export const GRAPH_ID = '3f2c7b1e-1111-4222-8333-444455556666';

/** A layout of the two-card flow below, trigger at `x`. */
export function layoutAt(x: number, extra: Config = {}): Config {
  return {
    version: 1,
    nodes: { t: { x, y: 0 }, a: { x: x + 300, y: 0 } },
    steps: { 'trigger/0': 't', 'action/0': 'a' },
    graph_id: GRAPH_ID,
    graph_version: 1,
    strategy: 'native',
    ...extra,
  };
}

/** A trigger and a delay; `variables` as given. */
export function automation(id: string, variables?: Config): Config {
  return {
    id,
    alias: `Flow ${id}`,
    description: '',
    triggers: [{ trigger: 'homeassistant', event: 'start' }],
    conditions: [],
    actions: [{ delay: 1 }],
    mode: 'single',
    ...(variables ? { variables } : {}),
  };
}
