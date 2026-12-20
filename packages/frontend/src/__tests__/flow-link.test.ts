import { describe, expect, it } from 'vitest';
import { flowLink, linkedItem, withoutLink } from '../flow-link';
import type { AutomationListItem } from '../ha';

function item(
  kind: 'automation' | 'script',
  entityId: string,
  configId: string
): AutomationListItem {
  return { kind, entityId, configId, name: configId, enabled: true, lastTriggered: null };
}

describe('direct links (Refs #47)', () => {
  it('reads an automation or script from ?entity_id=', () => {
    expect(flowLink('?entity_id=automation.air_quality_bedroom_co2')).toEqual({
      kind: 'automation',
      entityId: 'automation.air_quality_bedroom_co2',
    });
    expect(flowLink('?search=x&entity_id=script.set_mode_goodmorning')).toEqual({
      kind: 'script',
      entityId: 'script.set_mode_goodmorning',
    });
  });

  it('ignores a missing, empty or foreign entity id', () => {
    expect(flowLink('')).toBeNull();
    expect(flowLink('?search=kitchen')).toBeNull();
    expect(flowLink('?entity_id=')).toBeNull();
    expect(flowLink('?entity_id=light.kitchen')).toBeNull();
  });

  it('finds the flow by entity id, not by name or config id', () => {
    const items = [
      item('script', 'script.good_morning', '1700000000000'),
      item('script', 'script.other', 'good_morning'),
    ];
    expect(linkedItem({ kind: 'script', entityId: 'script.good_morning' }, items)).toBe(items[0]);
    expect(linkedItem({ kind: 'script', entityId: 'script.missing' }, items)).toBeNull();
  });

  it('drops only the link parameter from the URL', () => {
    expect(withoutLink('https://ha.local/flode?entity_id=script.a&search=b#x')).toBe(
      '/flode?search=b#x'
    );
    expect(withoutLink('https://ha.local/flode?entity_id=script.a')).toBe('/flode');
  });
});
