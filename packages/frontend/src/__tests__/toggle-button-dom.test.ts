// @vitest-environment happy-dom
/**
 * Switches in the toolbar (minimap, runs, HA card text, YAML mode) tell screen
 * readers whether they are on: `aria-pressed` lands on the native button deep
 * inside HA's icon button.
 */
import { html, LitElement } from 'lit';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { FlodeToggleButton, innerButton } from '../flode-toggle-button';

/** Stands in for HA's `ha-button`: the native button one shadow root further down. */
class FakeHaButton extends LitElement {
  protected render() {
    return html`<button><slot></slot></button>`;
  }
}

/** Stands in for HA's `ha-icon-button`, which keeps its button inside `ha-button`. */
class FakeHaIconButton extends LitElement {
  static properties = { label: { attribute: false }, disabled: { type: Boolean } };
  declare label: string;
  declare disabled: boolean;
  protected render() {
    return html`<span>${this.label}</span><fake-ha-button><slot></slot></fake-ha-button>`;
  }
}

beforeAll(() => {
  customElements.define('fake-ha-button', FakeHaButton);
  customElements.define('ha-icon-button', FakeHaIconButton);
});

afterEach(() => {
  document.body.innerHTML = '';
});

async function mount(pressed: boolean): Promise<FlodeToggleButton> {
  const toggle = new FlodeToggleButton();
  toggle.label = 'Minimap';
  toggle.icon = 'mdi:map-outline';
  toggle.pressed = pressed;
  document.body.appendChild(toggle);
  await toggle.updateComplete;
  return toggle;
}

/** The native button the screen reader sees, once the toggle has passed its state on. */
async function nativeButton(toggle: FlodeToggleButton): Promise<HTMLButtonElement> {
  const host = toggle.shadowRoot?.querySelector('ha-icon-button');
  const button = host ? await innerButton(host) : null;
  if (!button) throw new Error('no inner button');
  // syncPressed runs after the same awaits; one more turn lets it finish.
  await new Promise((resolve) => setTimeout(resolve, 0));
  return button;
}

describe('toggle button', () => {
  it('finds the native button through nested shadow roots', async () => {
    const toggle = await mount(false);
    const button = await nativeButton(toggle);
    expect(button.localName).toBe('button');
    expect(button.getRootNode()).not.toBe(toggle.shadowRoot);
  });

  it('says on the inner button whether it is on', async () => {
    const on = await nativeButton(await mount(true));
    expect(on.getAttribute('aria-pressed')).toBe('true');
    const off = await nativeButton(await mount(false));
    expect(off.getAttribute('aria-pressed')).toBe('false');
  });

  it('follows when it is switched', async () => {
    const toggle = await mount(false);
    const button = await nativeButton(toggle);
    toggle.pressed = true;
    await toggle.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(button.getAttribute('aria-pressed')).toBe('true');
    toggle.pressed = false;
    await toggle.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('passes label and disabled on and marks the pressed look', async () => {
    const toggle = await mount(true);
    toggle.disabled = true;
    await toggle.updateComplete;
    const host = toggle.shadowRoot?.querySelector('ha-icon-button');
    expect(host).toBeInstanceOf(FakeHaIconButton);
    if (!(host instanceof FakeHaIconButton)) return;
    expect(host.label).toBe('Minimap');
    expect(host.disabled).toBe(true);
    expect(host.classList.contains('active')).toBe(true);
    expect(toggle.hasAttribute('pressed')).toBe(true);
  });

  it('gives up quietly on an element without a button', async () => {
    const plain = document.createElement('div');
    document.body.appendChild(plain);
    expect(await innerButton(plain)).toBeNull();
  });
});
