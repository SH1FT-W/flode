import { BlueprintInput } from '@flode/shared';
import { describe, expect, it } from 'vitest';
import {
  type BlueprintValue,
  blueprintSelector,
  blueprintSlug,
  buildBlueprint,
  durationParts,
  findBlueprintValues,
} from '../blueprint';

const config = {
  id: '1',
  alias: 'Flurlicht',
  triggers: [
    { trigger: 'state', entity_id: ['binary_sensor.flur'], to: 'on', for: '00:00:10', id: 'an' },
  ],
  conditions: [{ condition: 'time', after: '18:00:00' }],
  actions: [
    {
      action: 'light.turn_on',
      target: { entity_id: 'light.flur' },
      data: { brightness_pct: 60, effect: '{{ x }}' },
    },
    { delay: { minutes: 5 } },
    {
      if: [{ condition: 'state', entity_id: 'binary_sensor.flur', state: 'off' }],
      then: [{ action: 'light.turn_off', target: { entity_id: 'light.flur' } }],
    },
  ],
  mode: 'restart',
};

function choose(values: BlueprintValue[]) {
  return values.map((value) => ({
    value,
    name: value.field,
    selector: blueprintSelector(value),
  }));
}

describe('findBlueprintValues', () => {
  it('finds entities once for all their places, and durations, times and numbers', () => {
    expect(
      findBlueprintValues(config).map(({ kind, value, paths }) => [kind, value, paths.length])
    ).toEqual([
      ['entity', 'binary_sensor.flur', 2],
      ['duration', '00:00:10', 1],
      ['time', '18:00:00', 1],
      ['entity', 'light.flur', 2],
      ['number', 60, 1],
      ['duration', { minutes: 5 }, 1],
    ]);
  });

  it('keeps equal durations apart', () => {
    const values = findBlueprintValues({ actions: [{ delay: '00:05:00' }, { delay: '00:05:00' }] });
    expect(values).toHaveLength(2);
  });

  it('says when an entity is also named in a template, and only then', () => {
    const fixed = (template: string) =>
      findBlueprintValues({
        actions: [
          { action: 'light.turn_on', target: { entity_id: 'light.flur' } },
          { condition: 'template', value_template: template },
        ],
      })[0]?.alsoFixed;
    expect(fixed("{{ is_state('light.flur', 'on') }}")).toBe(true);
    expect(fixed('{{ states.light.flur.state }}')).toBe(true);
    expect(fixed("{{ is_state('light.flur_2', 'on') }}")).toBe(false);
  });

  it('says when a device also stands in a step bound to it, or an entity in action data', () => {
    const device = { trigger: 'device', device_id: 'abc', domain: 'light', entity_id: 'f00' };
    const values = findBlueprintValues({
      triggers: [device, { trigger: 'state', entity_id: 'sensor.x' }],
      actions: [
        { action: 'light.toggle', target: { device_id: 'abc' }, data: { source: 'sensor.x' } },
      ],
    });
    expect(values.filter((value) => value.alsoFixed).map(({ value }) => value)).toEqual([
      'sensor.x',
      'abc',
    ]);
  });

  it('leaves device steps bound to one device and templates alone', () => {
    expect(
      findBlueprintValues({
        triggers: [
          { trigger: 'device', device_id: 'abc', domain: 'light', type: 'x', entity_id: 'f00' },
        ],
        actions: [{ delay: { minutes: '{{ m }}' } }, { wait_template: '{{ y }}' }],
      })
    ).toEqual([]);
  });

  it('offers a device and an entity standing in one target', () => {
    const values = findBlueprintValues({
      actions: [{ action: 'light.toggle', target: { device_id: 'abc', entity_id: 'light.a' } }],
    });
    expect(values.map(({ kind }) => kind)).toEqual(['device', 'entity']);
  });
});

describe('buildBlueprint', () => {
  it('puts an input at every place and leaves the flow itself untouched', () => {
    const before = structuredClone(config);
    const blueprint = buildBlueprint(
      config,
      { name: 'Licht', domain: 'automation' },
      choose(findBlueprintValues(config))
    );
    expect(config).toEqual(before);
    expect(blueprint).not.toHaveProperty('alias');
    expect(blueprint).not.toHaveProperty('id');
    expect(blueprint.mode).toBe('restart');
    expect(blueprint.triggers).toEqual([
      {
        trigger: 'state',
        entity_id: [new BlueprintInput('entity_id')],
        to: 'on',
        for: new BlueprintInput('for'),
        id: 'an',
      },
    ]);
    expect(blueprint.blueprint).toMatchObject({
      name: 'Licht',
      domain: 'automation',
      input: {
        entity_id: { selector: { entity: { filter: [{ domain: 'binary_sensor' }] } } },
        for: { default: { hours: 0, minutes: 0, seconds: 10 } },
        entity_id_2: { selector: { entity: { filter: [{ domain: 'light' }] } } },
        brightness_pct: { default: 60 },
        delay: { default: { minutes: 5 } },
      },
    });
  });

  it('keeps what was not picked', () => {
    const picked = findBlueprintValues(config).filter(({ kind }) => kind === 'number');
    const blueprint = buildBlueprint(config, { name: 'x', domain: 'automation' }, choose(picked));
    expect(blueprint.triggers).toEqual(config.triggers);
  });
});

describe('durationParts / blueprintSlug', () => {
  it('reads what HA accepts as a duration', () => {
    expect(durationParts(5)).toEqual({ seconds: 5 });
    expect(durationParts('01:30')).toEqual({ hours: 1, minutes: 30, seconds: 0 });
    expect(durationParts({ minutes: '2' })).toEqual({ minutes: 2 });
    expect(durationParts({ minutes: '{{ x }}' })).toBeNull();
    expect(durationParts('{{ x }}')).toBeNull();
  });

  it('makes safe names', () => {
    expect(blueprintSlug('Küche: Größe & Café', 'x')).toBe('kueche_groesse_cafe');
    expect(blueprintSlug('蓝图', 'blueprint')).toBe('blueprint');
    expect(blueprintSlug('__ Flur __ Licht __', 'x')).toBe('flur_licht');
    expect(blueprintSlug('___', 'x')).toBe('x');
  });
});
