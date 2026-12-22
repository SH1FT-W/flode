import { css, html, LitElement, nothing } from 'lit';
import { defineElement } from './define-element';
import type { HomeAssistant } from './ha';
import { cachedNumberFormatter } from './i18n';
import { type CardRun, durationText, type RunFact } from './run-results';
import { type StringKey, t } from './strings';

/** More lines than this don't fit beside a card. */
const MAX_FACTS = 5;

/** How it went, in words: "Erfolgreich", "Bedingung nicht erfüllt" … */
function statusKey(run: CardRun): StringKey {
  if (run.status === 'error') return 'run_error';
  if (run.status === 'running') return 'run_running';
  if (run.met !== undefined) return run.met ? 'resMet' : 'run_failed_conditions';
  return 'resRan';
}

const ICONS = {
  done: 'mdi:check',
  failed: 'mdi:close',
  error: 'mdi:alert',
  running: 'mdi:dots-horizontal',
} as const;

/** The icon of a card's result; an unmet condition gets the cross even where the run went on through "No". */
export function resultIcon(run: CardRun): string {
  return run.status === 'done' && run.met === false ? ICONS.failed : ICONS[run.status];
}

function duration(ms: number, hass: HomeAssistant | undefined): string {
  return durationText(ms, hass ? cachedNumberFormatter(hass) : String);
}

/** The few characters beside the icon: how often, how long (not for steps that took no time to speak of). */
export function resultBadge(run: CardRun, hass: HomeAssistant | undefined): string {
  return [
    run.times > 1 ? `${run.times}${run.more ? '+' : ''}\u00a0×` : '',
    run.durationMs !== undefined && run.durationMs >= 100 ? duration(run.durationMs, hass) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function headline(run: CardRun, hass: HomeAssistant | undefined): string {
  const took = run.durationMs === undefined ? '' : ` · ${duration(run.durationMs, hass)}`;
  return `${t(hass?.language ?? 'en', statusKey(run))}${took}`;
}

function factText(fact: RunFact, language: string): { label: string; value: string } {
  return { label: fact.key ? t(language, fact.key) : (fact.name ?? ''), value: fact.value };
}

function timesText(run: CardRun, language: string): string {
  return t(language, 'resTimes').replace('{n}', `${run.times}${run.more ? '+' : ''}`);
}

/** The whole result as lines of text: what a screen reader says with the card. */
export function resultLines(run: CardRun, hass: HomeAssistant | undefined): string[] {
  const language = hass?.language ?? 'en';
  return [
    headline(run, hass),
    ...(run.error ? [run.error] : []),
    ...(run.times > 1 ? [timesText(run, language)] : []),
    ...run.facts.slice(0, MAX_FACTS).map((fact) => {
      const { label, value } = factText(fact, language);
      return [label, value].filter(Boolean).join(': ');
    }),
  ];
}

/** What the run did at one card, in a small box beside it. Never takes the pointer. */
export class FlodeRunResult extends LitElement {
  static properties = {
    hass: { attribute: false },
    run: { attribute: false },
  };

  declare hass: HomeAssistant | undefined;
  declare run: CardRun | undefined;

  render() {
    const { run, hass } = this;
    if (!run) return nothing;
    const language = hass?.language ?? 'en';
    const more = run.facts.length - MAX_FACTS;
    return html`
      <div class="head ${run.status} ${run.met === false ? 'unmet' : ''}">
        <ha-icon icon=${resultIcon(run)}></ha-icon>${headline(run, hass)}
      </div>
      ${run.error ? html`<p class="error">${run.error}</p>` : nothing}
      ${run.times > 1 ? html`<p class="muted">${timesText(run, language)}</p>` : nothing}
      ${
        run.facts.length > 0
          ? html`<dl>${run.facts.slice(0, MAX_FACTS).map((fact) => {
              const { label, value } = factText(fact, language);
              return html`<div>${label ? html`<dt>${label}</dt>` : nothing}${value ? html`<dd>${value}</dd>` : nothing}</div>`;
            })}</dl>`
          : nothing
      }
      ${more > 0 ? html`<p class="muted">${t(language, 'resMore').replace('{n}', String(more))}</p>` : nothing}
    `;
  }

  static styles = css`
    :host {
      box-sizing: border-box;
      padding: 10px 12px;
      border-radius: 12px;
      border: 1px solid var(--divider-color);
      background: var(--card-background-color);
      color: var(--primary-text-color);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.22);
      font-size: 12px;
      line-height: 1.4;
      pointer-events: none;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      font-weight: 600;
      --mdc-icon-size: 16px;
    }
    .head ha-icon {
      color: var(--success-color, #43a047);
    }
    .head.running ha-icon {
      color: var(--primary-color);
    }
    .head.failed ha-icon,
    .head.unmet ha-icon {
      color: var(--warning-color, #ffa600);
    }
    .head.error ha-icon {
      color: var(--error-color, #db4437);
    }
    p,
    dl {
      margin: 6px 0 0;
    }
    dl > div {
      display: flex;
      gap: 6px;
    }
    dl > div + div {
      margin-top: 2px;
    }
    dt {
      flex: none;
      max-width: 45%;
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--secondary-text-color);
    }
    dd {
      margin: 0;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .error {
      overflow-wrap: anywhere;
      color: color-mix(in srgb, var(--error-color, #db4437) 80%, var(--primary-text-color));
    }
    .muted {
      color: var(--secondary-text-color);
    }
  `;
}

defineElement('flode-run-result', FlodeRunResult);

declare global {
  interface HTMLElementTagNameMap {
    'flode-run-result': FlodeRunResult;
  }
}
