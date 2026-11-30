import { describe, expect, it } from 'vitest';
import { YamlParser } from '../parser/YamlParser';

// Issue #45: left to right, the triggers were stacked bottom to top (last trigger on top),
// while the Choose options below them read 1 → 3 from top to bottom.
const yaml = `
alias: Street motion
triggers:
  - trigger: state
    entity_id: binary_sensor.street_motion
    to: "on"
    id: motion
  - trigger: event
    event_type: timer.finished
    event_data:
      entity_id: timer.street
    id: timer_done
  - trigger: state
    entity_id:
      - light.garage
      - light.entrance
    to: "off"
    id: manual_off
actions:
  - choose:
      - alias: Motion
        conditions:
          - condition: trigger
            id: motion
        sequence:
          - parallel:
              - action: light.turn_on
                target:
                  entity_id: light.garage
              - action: notify.send_message
                target:
                  entity_id: notify.phone
                data:
                  message: street motion
      - alias: Timer done
        conditions:
          - condition: trigger
            id: timer_done
        sequence:
          - action: light.turn_off
            target:
              entity_id: light.garage
      - alias: Manual off
        conditions:
          - condition: state
            entity_id: timer.street
            state: active
          - condition: trigger
            id: manual_off
        sequence:
          - action: timer.cancel
            target:
              entity_id: timer.street
mode: queued
max: 5
`;

describe('trigger order in the layout (#45)', () => {
  it('stacks the triggers top to bottom in the order of the triggers list, left to right', async () => {
    const result = await new YamlParser().parse(yaml);
    expect(result.success).toBe(true);
    const triggers = (result.graph?.nodes ?? []).filter((n) => n.type === 'trigger');
    expect(triggers).toHaveLength(3);
    // Nodes keep the YAML order; their places must read the same way.
    const ids = triggers.map((n) => n.data.id);
    expect(ids).toEqual(['motion', 'timer_done', 'manual_off']);
    const ys = triggers.map((n) => n.position.y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(new Set(ys).size).toBe(3);
  });
});
