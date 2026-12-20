import { css, html, LitElement } from 'lit';
import { defineElement } from './define-element';

/** Waits until a Lit (or Lit-like) element has rendered; other elements are ready as they are. */
async function rendered(element: Element): Promise<void> {
  const pending: unknown = Reflect.get(element, 'updateComplete');
  if (pending instanceof Promise) await pending;
}

/**
 * The native `<button>` inside an element, searched through its open shadow
 * roots. HA's `ha-icon-button` keeps it two or three shadow roots deep
 * (`ha-button` → `button`, before that `mwc-icon-button` → `button`).
 */
export async function innerButton(element: Element): Promise<HTMLButtonElement | null> {
  if (element instanceof HTMLButtonElement) return element;
  await rendered(element);
  const root = element.shadowRoot;
  if (!root) return null;
  const direct = root.querySelector('button');
  if (direct) return direct;
  for (const child of root.querySelectorAll('*')) {
    if (!child.localName.includes('-')) continue;
    const found = await innerButton(child);
    if (found) return found;
  }
  return null;
}

/**
 * HA's icon button for something that is switched on or off (minimap, runs,
 * YAML mode …). `ha-icon-button` doesn't pass `aria-pressed` on to the button
 * inside it, so screen readers only heard the label; this element sets it on
 * that inner button and colours the icon while pressed. Clicks bubble as
 * before: listen for `click` on this element.
 */
export class FlodeToggleButton extends LitElement {
  static properties = {
    label: { attribute: false },
    icon: { attribute: false },
    pressed: { type: Boolean, reflect: true },
    disabled: { type: Boolean },
  };

  static shadowRootOptions = { ...LitElement.shadowRootOptions, delegatesFocus: true };

  declare label: string;
  declare icon: string;
  declare pressed: boolean;
  declare disabled: boolean;

  constructor() {
    super();
    this.label = '';
    this.icon = '';
    this.pressed = false;
    this.disabled = false;
  }

  protected render() {
    return html`<ha-icon-button
      class=${this.pressed ? 'active' : ''}
      .label=${this.label}
      .disabled=${this.disabled}
    >
      <ha-icon .icon=${this.icon}></ha-icon>
    </ha-icon-button>`;
  }

  protected updated(): void {
    void this.syncPressed();
  }

  /** Puts the current state on the inner button once HA has drawn it. */
  private async syncPressed(): Promise<void> {
    // HA loads its elements lazily; FLODE's panel may draw before ha-icon-button exists.
    await customElements.whenDefined('ha-icon-button');
    const host = this.renderRoot.querySelector('ha-icon-button');
    const button = host ? await innerButton(host) : null;
    button?.setAttribute('aria-pressed', this.pressed ? 'true' : 'false');
  }

  static styles = css`
    :host {
      display: contents;
    }
    ha-icon-button.active {
      color: var(--primary-color);
    }
  `;
}

defineElement('flode-toggle-button', FlodeToggleButton);

declare global {
  interface HTMLElementTagNameMap {
    'flode-toggle-button': FlodeToggleButton;
  }
}
