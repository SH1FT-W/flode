// @vitest-environment happy-dom
/**
 * The colour swatches speak the user's language to screen readers and say
 * which colour is the current one.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { FlodeSwatches } from '../flode-swatches';

async function mount(language: string, current: string | undefined): Promise<FlodeSwatches> {
  const swatches = new FlodeSwatches();
  swatches.language = language;
  swatches.current = current;
  swatches.clearable = true;
  document.body.appendChild(swatches);
  await swatches.updateComplete;
  return swatches;
}

function buttons(swatches: FlodeSwatches): HTMLButtonElement[] {
  return [...(swatches.shadowRoot?.querySelectorAll('button') ?? [])];
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('colour swatches', () => {
  it('names each colour in the UI language', async () => {
    const labels = buttons(await mount('de', 'blue')).map((button) =>
      button.getAttribute('aria-label')
    );
    expect(labels).toEqual(['Keine Farbe', 'Gelb', 'Blau', 'Grün', 'Rot', 'Lila', 'Grau']);
  });

  it('marks the current colour as pressed', async () => {
    const pressed = buttons(await mount('en', 'green')).map((button) =>
      button.getAttribute('aria-pressed')
    );
    expect(pressed).toEqual(['false', 'false', 'false', 'true', 'false', 'false', 'false']);
    const none = buttons(await mount('en', undefined));
    expect(none[0]?.getAttribute('aria-pressed')).toBe('true');
  });
});
