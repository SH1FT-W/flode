import { css, html, LitElement, nothing, type PropertyValues } from 'lit';
import { defineElement } from './define-element';
import { errorMessage, type HomeAssistant, navigateInHa } from './ha';
import {
  BackendTooOldError,
  type CleanResult,
  type CleanStatus,
  cleanFlows,
  findLeftovers,
  isRunning,
  type Leftover,
  type Leftovers,
  type NotEditable,
} from './layout-cleanup';
import { type StringKey, t } from './strings';

type Step = 'looking' | 'preview' | 'cleaning' | 'result' | 'tooOld' | 'error';

const STATUS: Record<CleanStatus, { icon: string; text: StringKey }> = {
  done: { icon: 'mdi:check-circle-outline', text: 'cleanupDone' },
  gone: { icon: 'mdi:check-circle-outline', text: 'cleanupGone' },
  running: { icon: 'mdi:play-circle-outline', text: 'cleanupRunning' },
  turnsOn: { icon: 'mdi:power', text: 'cleanupTurnsOn' },
  turnsOff: { icon: 'mdi:power', text: 'cleanupTurnsOff' },
  stateUnclear: { icon: 'mdi:power', text: 'cleanupStateUnclear' },
  failed: { icon: 'mdi:alert-circle-outline', text: 'cleanupFailed' },
};

const NOT_EDITABLE: Record<NotEditable, StringKey> = {
  yaml: 'cleanupYaml',
  blueprint: 'cleanupBlueprint',
  restart: 'cleanupNewId',
  id: 'cleanupId',
  include: 'cleanupInclude',
  value: 'cleanupValue',
  unreadable: 'cleanupNoRead',
  entity: 'cleanupEntity',
  turnsOn: 'cleanupTurnsOn',
  turnsOff: 'cleanupTurnsOff',
  stateUnclear: 'cleanupStateUnclear',
};

/**
 * "Clean up": which automations and scripts still have a layout block of
 * FLODE or C.A.F.E. in their YAML, and removing it (`layout-cleanup.ts`).
 */
export class FlodeCleanup extends LitElement {
  static properties = {
    hass: { attribute: false },
    open: { type: Boolean },
    step: { state: true },
    found: { state: true },
    results: { state: true },
    total: { state: true },
    progress: { state: true },
    stopping: { state: true },
    error: { state: true },
  };

  declare hass: HomeAssistant | undefined;
  declare open: boolean;
  declare step: Step;
  declare found: Leftovers;
  declare results: CleanResult[];
  /** How many flows this run cleans. */
  declare total: number;
  /** While looking: 0–1. */
  declare progress: number;
  declare stopping: boolean;
  declare error: string | null;
  /** Counts the searches: an older one's answer is ignored. */
  private search = 0;

  constructor() {
    super();
    this.open = false;
    this.step = 'looking';
    this.found = { flows: [], unreadable: [] };
    this.results = [];
    this.total = 0;
    this.progress = 0;
    this.stopping = false;
    this.error = null;
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('open') && this.open && this.step !== 'cleaning') void this.look();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    // The panel is gone: finish the flow being cleaned, start no other.
    this.stopping = true;
  }

  private readonly getHass = () => this.hass;

  private async look(): Promise<void> {
    const search = ++this.search;
    this.step = 'looking';
    this.progress = 0;
    this.results = [];
    this.error = null;
    try {
      const found = await findLeftovers(this.getHass, (done, total) => {
        if (search === this.search) this.progress = done / total;
      });
      if (search !== this.search) return;
      this.found = found;
      this.step = 'preview';
    } catch (error) {
      if (search !== this.search) return;
      this.error = errorMessage(error);
      this.step = error instanceof BackendTooOldError ? 'tooOld' : 'error';
    }
  }

  private get cleanable(): Leftover[] {
    return this.found.flows.filter((flow) => !flow.notEditable);
  }

  private async clean(): Promise<void> {
    if (this.step !== 'preview') return;
    const items = this.cleanable;
    this.results = [];
    this.total = items.length;
    this.stopping = false;
    this.step = 'cleaning';
    await cleanFlows(this.getHass, items, {
      onResult: (result) => {
        this.results = [...this.results, result];
      },
      stopped: () => this.stopping,
    });
    this.step = 'result';
  }

  private close(): void {
    this.dispatchEvent(new CustomEvent('closed'));
  }

  private get language(): string {
    return this.hass?.language ?? 'en';
  }

  private text(key: StringKey, n?: number): string {
    const text = t(this.language, key);
    return n === undefined ? text : text.replace('{n}', String(n));
  }

  private renderFlow(item: Leftover, detail: unknown, icon?: string, status?: CleanStatus) {
    return html`<li class=${status ?? ''}>
      <ha-icon .icon=${item.kind === 'script' ? 'mdi:script-text-outline' : 'mdi:robot-outline'}></ha-icon>
      <span class="text">
        <span>${item.name}</span>
        ${detail ? html`<small>${detail}</small>` : nothing}
      </span>
      ${icon ? html`<ha-icon class="status" .icon=${icon}></ha-icon>` : nothing}
    </li>`;
  }

  /** What stays as it is, and why. */
  private renderNotEditable() {
    const flows = this.found.flows.filter((flow) => flow.notEditable);
    const { unreadable } = this.found;
    return html`${
      flows.length > 0
        ? html`<h3>${this.text('cleanupByHand', flows.length)}</h3>
            <ul>
              ${flows.map((flow) =>
                this.renderFlow(flow, flow.notEditable && this.text(NOT_EDITABLE[flow.notEditable]))
              )}
            </ul>`
        : nothing
    }
    ${
      unreadable.length > 0
        ? html`<ha-alert alert-type="warning">
            ${this.text('cleanupUnreadable').replace('{files}', unreadable.join(', '))}
          </ha-alert>`
        : nothing
    }`;
  }

  /** Running right now: looked at again when its turn comes. */
  private isRunning(item: Leftover): boolean {
    return this.hass !== undefined && isRunning(this.hass, item);
  }

  private renderPreview() {
    const running = this.cleanable.filter((item) => this.isRunning(item));
    const items = this.cleanable.filter((item) => !running.includes(item));
    if (this.found.flows.length === 0 && this.found.unreadable.length === 0) {
      return html`<ha-alert alert-type="success">${this.text('cleanupNothing')}</ha-alert>
        <p class="muted">${this.text('cleanupUninstall')}</p>`;
    }
    return html`<p>${this.text('cleanupIntro')}</p>
      ${
        items.length > 0
          ? html`<ha-alert alert-type="info">
                ${this.text('cleanupBackup')}
                <ha-button
                  slot="action"
                  appearance="plain"
                  size="small"
                  @click=${() => {
                    this.close();
                    navigateInHa('/config/backup');
                  }}
                  >${this.text('cleanupBackupOpen')}</ha-button
                >
              </ha-alert>
              <h3>${this.text('cleanupFound', items.length)}</h3>
              <ul>
                ${items.map((item) => this.renderFlow(item, item.entityId || item.configId))}
              </ul>`
          : nothing
      }
      ${
        running.length > 0
          ? html`<h3>${this.text('cleanupRunningNow', running.length)}</h3>
              <ul>
                ${running.map((item) =>
                  this.renderFlow(
                    item,
                    this.text('cleanupRunningHint'),
                    'mdi:play-circle-outline',
                    'running'
                  )
                )}
              </ul>`
          : nothing
      }
      ${this.renderNotEditable()}`;
  }

  private renderResults() {
    const done = this.results.filter(({ status }) => status === 'done' || status === 'gone').length;
    const finished = this.step === 'result';
    const percent = this.total > 0 ? Math.round((this.results.length / this.total) * 100) : 0;
    // What needs attention first, the last one done on top while it runs.
    const results = finished
      ? [...this.results].sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'))
      : [...this.results].reverse();
    return html`${
      finished
        ? html`<ha-alert alert-type=${done === this.total ? 'success' : 'warning'}>
              ${this.text('cleanupResult', done).replace('{total}', String(this.total))}
              ${
                done < this.total
                  ? this.text('cleanupAgainHint')
                  : this.cleanable.length === this.found.flows.length &&
                      this.found.unreadable.length === 0
                    ? this.text('cleanupUninstall')
                    : nothing
              }
            </ha-alert>`
        : html`<p role="status">
              ${this.text('cleanupProgress', this.results.length).replace('{total}', String(this.total))}
            </p>
            ${this.renderBar(percent)}`
    }
      <ul>
        ${results.map(({ item, status, error }) =>
          this.renderFlow(
            item,
            error === undefined
              ? this.text(STATUS[status].text)
              : `${this.text(STATUS[status].text)} ${errorMessage(error)}`,
            STATUS[status].icon,
            status
          )
        )}
      </ul>
      ${finished ? this.renderNotEditable() : nothing}`;
  }

  private renderBar(percent: number) {
    return html`<div
      class="bar"
      role="progressbar"
      aria-label=${this.text('cleanupTitle')}
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow=${percent}
    >
      <div class="fill" style="width: ${percent}%"></div>
    </div>`;
  }

  private renderBody() {
    switch (this.step) {
      case 'looking':
        return html`<p role="status">${this.text('cleanupLooking')}</p>
          ${this.renderBar(Math.round(this.progress * 100))}`;
      case 'preview':
        return this.renderPreview();
      case 'tooOld':
        return html`<ha-alert alert-type="warning">${this.text('cleanupRestart')}</ha-alert>`;
      case 'error':
        return html`<ha-alert alert-type="error">${this.error}</ha-alert>`;
      default:
        return this.renderResults();
    }
  }

  private renderButtons() {
    const items = this.cleanable.filter((item) => !this.isRunning(item));
    if (this.step === 'cleaning') {
      return html`<ha-button
        slot="primaryAction"
        appearance="plain"
        .disabled=${this.stopping}
        @click=${() => {
          this.stopping = true;
        }}
        >${this.text('cleanupStop')}</ha-button
      >`;
    }
    const start = this.step === 'preview' && items.length > 0;
    const again =
      this.step === 'error' ||
      (this.step === 'result' &&
        this.results.filter(({ status }) => status === 'done' || status === 'gone').length <
          this.total);
    return html`<ha-button
        slot=${start || again ? 'secondaryAction' : 'primaryAction'}
        appearance="plain"
        @click=${() => this.close()}
        >${this.text(start ? 'cancel' : 'close')}</ha-button
      >
      ${
        start
          ? html`<ha-button slot="primaryAction" @click=${() => void this.clean()}
              >${this.text('cleanupStart', items.length)}</ha-button
            >`
          : again
            ? html`<ha-button slot="primaryAction" @click=${() => void this.look()}
                >${this.text('cleanupAgain')}</ha-button
              >`
            : nothing
      }`;
  }

  render() {
    return html`<ha-dialog
      .open=${this.open}
      .headerTitle=${this.text('cleanupTitle')}
      .preventScrimClose=${this.step === 'cleaning'}
      @closed=${(event: Event) => {
        // Not one of a child (HA's elements inside send the same event).
        if (event.target === event.currentTarget) this.close();
      }}
    >
      ${this.open ? this.renderBody() : nothing}
      <ha-dialog-footer slot="footer">${this.renderButtons()}</ha-dialog-footer>
    </ha-dialog>`;
  }

  static styles = css`
    p {
      margin: 0 0 12px;
    }
    .muted {
      margin: 12px 0 0;
      color: var(--secondary-text-color);
    }
    h3 {
      margin: 20px 0 4px;
      font-size: 14px;
      font-weight: 600;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 8px 0;
    }
    li + li {
      border-top: 1px solid var(--divider-color);
    }
    ha-icon {
      flex: none;
      color: var(--secondary-text-color);
    }
    .text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      overflow-wrap: anywhere;
    }
    small {
      font-size: 12px;
      color: var(--secondary-text-color);
    }
    .done .status,
    .gone .status {
      color: var(--success-color);
    }
    .running .status {
      color: var(--warning-color);
    }
    .failed .status {
      color: var(--error-color);
    }
    ha-alert {
      display: block;
      margin: 12px 0;
    }
    .bar {
      height: 6px;
      margin-bottom: 12px;
      border-radius: 3px;
      overflow: hidden;
      background: color-mix(in srgb, var(--primary-color) 18%, transparent);
    }
    .fill {
      height: 100%;
      border-radius: inherit;
      background: var(--primary-color);
      transition: width 0.25s ease-out;
    }
  `;
}

defineElement('flode-cleanup', FlodeCleanup);

declare global {
  interface HTMLElementTagNameMap {
    'flode-cleanup': FlodeCleanup;
  }
}
