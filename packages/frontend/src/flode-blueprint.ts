import type { FlowGraph } from '@flode/shared';
import {
  type BlueprintValue,
  blueprintSelector,
  blueprintSlug,
  buildBlueprint,
  findBlueprintValues,
  humanize,
  humanizeDuration,
} from '@flode/ui-core';
import { css, html, LitElement, nothing, type PropertyValues } from 'lit';
import { defineElement } from './define-element';
import { flowConfig } from './flow-yaml';
import {
  type BlueprintInputInfo,
  errorMessage,
  type FlowKind,
  type HomeAssistant,
  loadBlueprintInputs,
  saveBlueprint,
} from './ha';
import { serviceFieldSelector, summaryContext } from './i18n';
import { type StringKey, t } from './strings';

/** A value of the flow in the dialog: picked or not, and what the blueprint calls it. */
interface Row {
  value: BlueprintValue;
  on: boolean;
  name: string;
}

const KIND_ICONS: Record<BlueprintValue['kind'], string> = {
  entity: 'mdi:shape-outline',
  device: 'mdi:devices',
  area: 'mdi:texture-box',
  floor: 'mdi:floor-plan',
  label: 'mdi:label-outline',
  duration: 'mdi:timer-sand',
  time: 'mdi:clock-outline',
  number: 'mdi:numeric',
  text: 'mdi:format-text',
};

/** Field names HA has no short word for. */
const FIELD_NAMES: Readonly<Record<string, StringKey>> = {
  delay: 'bpFieldDelay',
  for: 'bpFieldFor',
  timeout: 'bpFieldTimeout',
  at: 'bpFieldTime',
  after: 'bpFieldAfter',
  before: 'bpFieldBefore',
  above: 'bpFieldAbove',
  below: 'bpFieldBelow',
  count: 'bpFieldCount',
};

/** What the value is called in the blueprint's form until the user renames it. */
function defaultName(hass: HomeAssistant, value: BlueprintValue): string {
  const context = summaryContext(hass, true);
  if (value.kind === 'entity') {
    const entityId = String(value.value);
    const domain = entityId.split('.')[0] ?? '';
    const deviceClass = hass.states[entityId]?.attributes.device_class;
    const named = (key: string) =>
      hass.localize(`component.${domain}.entity_component.${key}.name`);
    return (
      (typeof deviceClass === 'string' && named(deviceClass)) ||
      named('_') ||
      context?.domainLabel(domain) ||
      humanize(domain)
    );
  }
  if (
    value.kind === 'device' ||
    value.kind === 'area' ||
    value.kind === 'floor' ||
    value.kind === 'label'
  )
    return (
      hass.localize(`ui.components.selectors.selector.types.${value.kind}`) || humanize(value.kind)
    );
  const fieldName = FIELD_NAMES[value.field];
  if (fieldName) return t(hass.language, fieldName);
  const field = value.service ? context?.serviceField(value.service, value.field) : undefined;
  if (!field) return humanize(value.field);
  return field.unit ? `${field.label} (${field.unit})` : field.label;
}

/** The value as the user knows it ("Flurlicht", "5 Minuten"). */
function valueText(hass: HomeAssistant, value: BlueprintValue): string {
  const context = summaryContext(hass, true);
  const text = String(value.value);
  switch (value.kind) {
    case 'entity':
      return context?.entityName(text) ?? text;
    case 'device':
      return context?.deviceName(text) ?? text;
    case 'area':
      return context?.areaName(text) ?? text;
    case 'duration':
      return (context && humanizeDuration(value.value, context.t)) || text;
    case 'time':
      return context?.formatTime(text) ?? text;
    case 'number': {
      const unit = value.service
        ? context?.serviceField(value.service, value.field).unit
        : undefined;
      const number = context?.formatNumber(Number(value.value)) ?? text;
      return unit ? `${number} ${unit}` : number;
    }
    default:
      return text;
  }
}

/** Two inputs of the same name couldn't be told apart in the form. */
export function withUniqueNames(names: readonly string[]): string[] {
  const used = new Map<string, number>();
  return names.map((name) => {
    const count = (used.get(name) ?? 0) + 1;
    used.set(name, count);
    return count === 1 ? name : `${name} ${count}`;
  });
}

/** "Save as blueprint": which of the flow's values can be set, and what they're called. */
export class FlodeBlueprintDialog extends LitElement {
  static properties = {
    hass: { attribute: false },
    graph: { attribute: false },
    kind: { attribute: false },
    open: { type: Boolean },
    name: { state: true },
    rows: { state: true },
    error: { state: true },
    busy: { state: true },
  };

  declare hass: HomeAssistant | undefined;
  declare graph: FlowGraph | undefined;
  declare kind: FlowKind;
  declare open: boolean;
  declare name: string;
  declare rows: Row[] | null;
  declare error: string | null;
  declare busy: boolean;

  /** The flow's config the rows were read from. */
  private config: Record<string, unknown> = {};

  constructor() {
    super();
    this.kind = 'automation';
    this.open = false;
    this.name = '';
    this.rows = null;
    this.error = null;
    this.busy = false;
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('open') && this.open) void this.load();
  }

  private async load(): Promise<void> {
    const { hass, graph } = this;
    this.rows = null;
    this.error = null;
    if (!hass || !graph) return;
    this.name = graph.name;
    try {
      this.config = await flowConfig(graph, this.kind);
      const values = findBlueprintValues(this.config);
      const names = withUniqueNames(values.map((value) => defaultName(hass, value)));
      this.rows = values.map((value, index) => ({
        value,
        // What differs from home to home, and how long something takes.
        on: !['number', 'text', 'time'].includes(value.kind),
        name: names[index] ?? value.field,
      }));
    } catch (error) {
      this.error = errorMessage(error);
    }
  }

  private change(row: Row, change: Partial<Row>): void {
    this.rows = this.rows?.map((other) => (other === row ? { ...row, ...change } : other)) ?? null;
  }

  private close(): void {
    this.dispatchEvent(new CustomEvent('closed'));
  }

  private get picked(): Row[] {
    return this.rows?.filter((row) => row.on) ?? [];
  }

  private async save(): Promise<void> {
    const { hass, graph } = this;
    const name = this.name.trim();
    const picked = this.picked;
    if (!hass || !graph || !name || picked.length === 0 || this.busy) return;
    this.busy = true;
    this.error = null;
    try {
      const blueprint = buildBlueprint(
        this.config,
        { name, description: graph.description, domain: this.kind },
        picked.map(({ value, name: label }) => ({
          value,
          name: label.trim() || value.field,
          selector:
            (value.kind === 'number' || value.kind === 'text') && value.service
              ? (serviceFieldSelector(hass, value.service, value.field) ?? blueprintSelector(value))
              : blueprintSelector(value),
        }))
      );
      const { dumpHaYaml } = await import('@flode/transpiler');
      const path = `flode/${blueprintSlug(name, 'blueprint')}.yaml`;
      if (await saveBlueprint(hass, this.kind, path, dumpHaYaml(blueprint, { noRefs: true })))
        this.dispatchEvent(
          new CustomEvent<{ name: string }>('blueprint-saved', { detail: { name } })
        );
      else this.error = t(hass.language, 'bpExists');
    } catch (error) {
      this.error = errorMessage(error);
    } finally {
      this.busy = false;
    }
  }

  private renderRow(hass: HomeAssistant, row: Row) {
    const { language } = hass;
    const { value } = row;
    const text = valueText(hass, value);
    const stateObj = value.kind === 'entity' ? hass.states[String(value.value)] : undefined;
    const place =
      value.paths.length > 1
        ? t(language, 'bpPlaces').replace('{n}', String(value.paths.length))
        : value.service
          ? summaryContext(hass)?.serviceLabel(value.service)
          : undefined;
    return html`<div class="row">
      <div class="pick">
        <ha-checkbox
          .checked=${row.on}
          aria-label=${text}
          @change=${(event: Event) => {
            const box = event.currentTarget;
            this.change(row, { on: box !== null && Reflect.get(box, 'checked') === true });
          }}
        ></ha-checkbox>
        <span class="what" @click=${() => this.change(row, { on: !row.on })}>
        ${
          stateObj
            ? html`<ha-state-icon .hass=${hass} .stateObj=${stateObj}></ha-state-icon>`
            : html`<ha-icon .icon=${KIND_ICONS[value.kind]}></ha-icon>`
        }
        <span class="text">
          <span>${text}</span>
          ${place ? html`<small>${place}</small>` : nothing}
          ${row.on && value.alsoFixed ? html`<small class="fixed">${t(language, 'bpAlsoFixed')}</small>` : nothing}
        </span>
        </span>
      </div>
      <ha-selector
        .hass=${hass}
        .selector=${{ text: {} }}
        .value=${row.name}
        .label=${t(language, 'bpLabel')}
        .disabled=${!row.on}
        .required=${false}
        @value-changed=${(event: CustomEvent<{ value: unknown }>) => {
          event.stopPropagation();
          this.change(row, { name: String(event.detail.value ?? '') });
        }}
        @keydown=${(event: KeyboardEvent) => event.stopPropagation()}
      ></ha-selector>
    </div>`;
  }

  render() {
    const hass = this.hass;
    const language = hass?.language ?? 'en';
    return html`<ha-dialog
      .open=${this.open}
      .headerTitle=${t(language, 'bpSave')}
      @closed=${(event: Event) => {
        if (event.target === event.currentTarget) this.close();
      }}
    >
      ${
        hass && this.open
          ? html`<ha-selector
                .hass=${hass}
                .selector=${{ text: {} }}
                .value=${this.name}
                .label=${t(language, 'bpName')}
                @value-changed=${(event: CustomEvent<{ value: unknown }>) => {
                  event.stopPropagation();
                  this.name = String(event.detail.value ?? '');
                }}
                @keydown=${(event: KeyboardEvent) => event.stopPropagation()}
              ></ha-selector>
              ${
                this.rows?.length
                  ? html`<h3>${t(language, 'bpWhich')}</h3>
                      ${this.rows.map((row) => this.renderRow(hass, row))}`
                  : this.rows
                    ? html`<p>${t(language, 'bpNothing')}</p>`
                    : nothing
              }`
          : nothing
      }
      ${this.error ? html`<ha-alert alert-type="error">${this.error}</ha-alert>` : nothing}
      ${
        // Closed, its save button must not stand next to the editor's own.
        this.open
          ? html`<ha-dialog-footer slot="footer">
        <ha-button slot="secondaryAction" appearance="plain" @click=${() => this.close()}>
          ${t(language, 'cancel')}
        </ha-button>
        <ha-button
          slot="primaryAction"
          .disabled=${this.busy || !this.name.trim() || this.picked.length === 0}
          @click=${() => void this.save()}
        >
          ${t(language, 'save')}
        </ha-button>
      </ha-dialog-footer>`
          : nothing
      }
    </ha-dialog>`;
  }

  static styles = css`
    h3 {
      margin: 20px 0 4px;
      font-size: 14px;
      font-weight: 600;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 8px 0;
    }
    .row + .row {
      border-top: 1px solid var(--divider-color);
    }
    .pick,
    .what {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .what {
      cursor: pointer;
    }
    ha-icon,
    ha-state-icon {
      flex: none;
      color: var(--secondary-text-color);
    }
    .text {
      min-width: 0;
      display: flex;
      flex-direction: column;
      overflow-wrap: anywhere;
    }
    small {
      font-size: 12px;
      color: var(--secondary-text-color);
    }
    .fixed {
      color: var(--warning-color);
    }
    .row ha-selector {
      flex: none;
      width: 45%;
    }
    ha-alert {
      display: block;
      margin-top: 12px;
    }
    @media (max-width: 500px) {
      .row {
        flex-direction: column;
        align-items: stretch;
        gap: 4px;
      }
      .row ha-selector {
        width: auto;
      }
    }
  `;
}

/** The inputs of a flow made from a blueprint, in HA's own fields. */
export class FlodeBlueprintInputs extends LitElement {
  static properties = {
    hass: { attribute: false },
    kind: { attribute: false },
    path: { attribute: false },
    values: { attribute: false },
    inputs: { state: true },
    error: { state: true },
  };

  declare hass: HomeAssistant | undefined;
  declare kind: FlowKind;
  declare path: string;
  declare values: Record<string, unknown>;
  declare inputs: Record<string, BlueprintInputInfo | null> | null;
  declare error: string | null;

  constructor() {
    super();
    this.kind = 'automation';
    this.path = '';
    this.values = {};
    this.inputs = null;
    this.error = null;
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('path') || changed.has('kind')) void this.load();
  }

  private async load(): Promise<void> {
    const { hass, kind, path } = this;
    this.inputs = null;
    this.error = null;
    if (!hass) return;
    try {
      const inputs = await loadBlueprintInputs(hass, kind, path);
      if (this.path === path && this.kind === kind) this.inputs = inputs;
    } catch (error) {
      if (this.path === path) this.error = errorMessage(error);
    }
  }

  private changed(key: string, value: unknown): void {
    const { [key]: _old, ...rest } = this.values;
    this.dispatchEvent(
      new CustomEvent<{ values: Record<string, unknown> }>('inputs-change', {
        // Like HA's editor: an emptied field falls back to the blueprint's default.
        detail: { values: value === undefined ? rest : { ...this.values, [key]: value } },
      })
    );
  }

  private renderInput(key: string, info: BlueprintInputInfo | null): unknown {
    if (info?.input) {
      return html`<h3>${info.name ?? key}</h3>
        ${Object.entries(info.input).map(([name, input]) => this.renderInput(name, input))}`;
    }
    return html`<ha-selector
      .hass=${this.hass}
      .selector=${info?.selector ?? { text: {} }}
      .value=${this.values[key] ?? info?.default}
      .label=${info?.name ?? key}
      .helper=${info?.description}
      .required=${info?.default === undefined}
      @value-changed=${(event: CustomEvent<{ value: unknown }>) => {
        event.stopPropagation();
        this.changed(key, event.detail.value);
      }}
    ></ha-selector>`;
  }

  render() {
    const language = this.hass?.language ?? 'en';
    const inputs = this.inputs ? Object.entries(this.inputs) : null;
    return html`<div class="head">
        <span class="icon"><ha-icon icon="mdi:tune-variant"></ha-icon></span>
        <span class="type">${t(language, 'bpInputs')}</span>
      </div>
      ${inputs?.map(([key, info]) => this.renderInput(key, info)) ?? nothing}
      ${inputs?.length === 0 ? html`<p>${t(language, 'bpNoInputs')}</p>` : nothing}
      ${this.error ? html`<ha-alert alert-type="error">${this.error}</ha-alert>` : nothing}`;
  }

  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 16px;
      box-sizing: border-box;
      color: var(--primary-text-color);
      overflow-y: auto;
      overflow-x: hidden;
      min-width: 0;
      border-left: 1px solid var(--divider-color);
    }
    .head {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .icon {
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: 12px;
      color: var(--primary-color);
      background: color-mix(in srgb, var(--primary-color) 16%, transparent);
    }
    .type {
      font-weight: 600;
      font-size: 16px;
    }
    h3 {
      margin: 8px 0 -4px;
      font-size: 14px;
      font-weight: 600;
    }
    p {
      margin: 0;
      color: var(--secondary-text-color);
    }
  `;
}

defineElement('flode-blueprint-dialog', FlodeBlueprintDialog);
defineElement('flode-blueprint-inputs', FlodeBlueprintInputs);

declare global {
  interface HTMLElementTagNameMap {
    'flode-blueprint-dialog': FlodeBlueprintDialog;
    'flode-blueprint-inputs': FlodeBlueprintInputs;
  }
}
