import { splitLayout } from '@flode/shared';
import { describe, expect, it } from 'vitest';
import {
  BackendTooOldError,
  type CleanResult,
  cleanFlow,
  cleanFlows,
  findLeftovers,
  type Leftover,
} from '../layout-cleanup';
import { automation, connectionLost, FakeHa, layoutAt } from './fake-ha';

const item = (configId: string, kind: 'automation' | 'script' = 'automation'): Leftover => ({
  kind,
  configId,
  entityId: `${kind}.${configId}`,
  name: configId,
});

const script = (variables?: Record<string, unknown>) => ({
  alias: 'S',
  sequence: [{ delay: 1 }],
  ...(variables ? { variables } : {}),
});

async function cleanAll(ha: FakeHa, stopAfter = Number.POSITIVE_INFINITY): Promise<CleanResult[]> {
  const results: CleanResult[] = [];
  const { flows } = await findLeftovers(() => ha.hass);
  await cleanFlows(
    () => ha.hass,
    flows.filter((flow) => !flow.notEditable),
    { onResult: (result) => results.push(result), stopped: () => results.length >= stopAfter }
  );
  return results;
}

describe('finding leftovers', () => {
  it('lists what can be cleaned and what only the user can change', async () => {
    const ha = new FakeHa();
    ha.flows.automation = {
      a: { config: automation('a', { _flode_metadata: layoutAt(1) }) },
      disabled: { config: automation('disabled', { _cafe_metadata: 1 }), noEntity: true },
      clean: { config: automation('clean', { mine: 1 }) },
      pack: { config: automation('pack', { _flode_metadata: layoutAt(1) }), yamlOnly: true },
      noid: { config: { alias: 'No id', variables: { _flode_metadata: 1 } }, yamlOnly: true },
      bp: { config: { id: 'bp', use_blueprint: {}, variables: { _flode_metadata: 1 } } },
    };
    ha.flows.script = { s: { config: script({ _flode_metadata: layoutAt(1) }) } };
    ha.unreadable = ['scripts.yaml'];
    const found = await findLeftovers(() => ha.hass);
    expect(found.flows.map((f) => [f.kind, f.configId, f.notEditable])).toEqual([
      ['automation', 'a', undefined],
      ['automation', 'disabled', undefined],
      ['script', 's', undefined],
      ['automation', 'bp', 'blueprint'],
      ['automation', 'pack', 'yaml'],
      ['automation', '', 'yaml'],
    ]);
    expect(found.unreadable).toEqual(['scripts.yaml']);
    expect(ha.log).toEqual([]);
  });

  it('does not start an automation twice that HA still runs without its new id', async () => {
    const ha = new FakeHa();
    const config = automation('new', { _flode_metadata: layoutAt(1) });
    ha.flows.automation.new = { config, runsWithoutId: true };
    const { flows } = await findLeftovers(() => ha.hass);
    expect(flows.map((flow) => flow.notEditable)).toEqual(['restart']);
  });

  it('asks for a restart when the running integration is older', async () => {
    const ha = new FakeHa();
    ha.backend = 'old';
    await expect(findLeftovers(() => ha.hass)).rejects.toBeInstanceOf(BackendTooOldError);
  });
});

describe('cleaning up', () => {
  it('moves the layout, then removes only the block', async () => {
    const ha = new FakeHa();
    ha.flows.automation.a = {
      config: automation('a', { x: [null, ''], _flode_metadata: layoutAt(1) }),
    };
    ha.flows.script.s = { config: script({ _cafe_metadata: layoutAt(2) }) };
    // An older entry in the file gives way to the block.
    ha.layouts.automation.a = layoutAt(99);
    expect((await cleanAll(ha)).map(({ status }) => status)).toEqual(['done', 'done']);
    expect(ha.yaml('automation', 'a')).toEqual(automation('a', { x: [null, ''] }));
    expect(ha.yaml('script', 's')).toEqual(script());
    expect(ha.layouts).toEqual({ automation: { a: layoutAt(1) }, script: { s: layoutAt(2) } });
    expect(ha.log).toEqual([
      'set automation/a',
      'POST automation/a',
      'set script/s',
      'POST script/s',
    ]);
    expect((await findLeftovers(() => ha.hass)).flows).toEqual([]);
  });

  it('removes a block nobody can read and keeps the file', async () => {
    const ha = new FakeHa();
    ha.flows.automation.a = { config: automation('a', { _flode_metadata: 'x' }) };
    ha.layouts.automation.a = layoutAt(5);
    expect((await cleanAll(ha))[0]?.status).toBe('done');
    expect(ha.yaml('automation', 'a')).toEqual(automation('a'));
    expect(ha.layouts.automation.a).toEqual(layoutAt(5));
  });

  it('leaves running ones alone and names them', async () => {
    const ha = new FakeHa();
    const config = automation('a', { _flode_metadata: layoutAt(1) });
    ha.flows.automation.a = { config, running: 1 };
    ha.flows.automation.b = { config: automation('b', { _flode_metadata: layoutAt(1) }) };
    const results = await cleanAll(ha);
    expect(results.map((r) => [r.item.configId, r.status])).toEqual([
      ['a', 'running'],
      ['b', 'done'],
    ]);
    expect(ha.yaml('automation', 'a')).toEqual(config);
  });

  it('leaves one alone that starts while its layout is stored', async () => {
    const ha = new FakeHa();
    const config = automation('a', { _flode_metadata: layoutAt(1) });
    ha.flows.automation.a = { config };
    ha.fault = (call, when) => {
      if (call === 'flode/layout/set' && when === 'after')
        ha.flows.automation.a = { config, running: 1 };
      return undefined;
    };
    expect((await cleanFlow(() => ha.hass, item('a'))).status).toBe('running');
    expect(ha.yaml('automation', 'a')).toEqual(config);
  });

  it('keeps a change made in HA meanwhile', async () => {
    const ha = new FakeHa();
    ha.flows.automation.a = { config: automation('a', { _flode_metadata: layoutAt(1) }) };
    const changed = { ...automation('a', { _flode_metadata: layoutAt(1) }), mode: 'queued' };
    let once = true;
    ha.fault = (call, when) => {
      if (once && call === 'flode/layout/set' && when === 'after') {
        once = false;
        ha.flows.automation.a = { config: changed };
      }
      return undefined;
    };
    expect((await cleanFlow(() => ha.hass, item('a'))).status).toBe('done');
    expect(ha.yaml('automation', 'a')).toEqual({ ...automation('a'), mode: 'queued' });
  });

  it('does not touch the YAML when the layout was not stored', async () => {
    const config = automation('a', { _flode_metadata: layoutAt(1) });
    const refused = new FakeHa();
    refused.flows.automation.a = { config };
    refused.backend = 'broken';
    expect((await cleanFlow(() => refused.hass, item('a'))).status).toBe('failed');
    expect(refused.yaml('automation', 'a')).toEqual(config);

    // Says yes but has something else: not believed.
    const lying = new FakeHa();
    lying.flows.automation.a = { config };
    lying.fault = (call, when) => {
      if (call === 'flode/layout/set' && when === 'after') lying.layouts.automation.a = layoutAt(2);
      return undefined;
    };
    expect((await cleanFlow(() => lying.hass, item('a'))).status).toBe('failed');
    expect(lying.log).toEqual(['set automation/a']);
  });

  it('counts a save whose answer got lost', async () => {
    const ha = new FakeHa();
    ha.flows.automation.a = { config: automation('a', { _flode_metadata: layoutAt(1) }) };
    ha.dropAt('POST', 'after');
    expect((await cleanFlow(() => ha.hass, item('a'))).status).toBe('done');
  });

  it('never writes a blueprint flow, a deleted one or a clean one', async () => {
    const ha = new FakeHa();
    ha.flows.automation.bp = {
      config: { id: 'bp', use_blueprint: {}, variables: { _flode_metadata: layoutAt(1) } },
    };
    ha.flows.automation.clean = { config: automation('clean') };
    expect((await cleanFlow(() => ha.hass, item('bp'))).status).toBe('failed');
    expect((await cleanFlow(() => ha.hass, item('clean'))).status).toBe('gone');
    expect((await cleanFlow(() => ha.hass, item('nope'))).status).toBe('gone');
    expect(ha.log).toEqual([]);
  });

  it('stops between two flows', async () => {
    const ha = new FakeHa();
    for (const id of ['a', 'b', 'c'])
      ha.flows.automation[id] = { config: automation(id, { _flode_metadata: layoutAt(1) }) };
    expect(await cleanAll(ha, 1)).toHaveLength(1);
    expect((await findLeftovers(() => ha.hass)).flows).toHaveLength(2);
  });
});

/** Repeatable random numbers (mulberry32). */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let n = Math.imul(state ^ (state >>> 15), 1 | state);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

describe('connections dropping at random while cleaning up', () => {
  it('leaves every flow either done or as it was, and a later run finishes', async () => {
    for (let seed = 1; seed <= 300; seed++) {
      const random = randomFrom(seed);
      const ha = new FakeHa();
      const before = new Map<string, Record<string, unknown>>();
      for (let n = 0; n < 6; n++) {
        const variables = { ...(random() < 0.5 ? { mine: n } : {}), _flode_metadata: layoutAt(n) };
        const kind = random() < 0.3 ? 'script' : 'automation';
        const config = kind === 'script' ? script(variables) : automation(`f${n}`, variables);
        ha.flows[kind][`f${n}`] = { config };
        before.set(`${kind}/f${n}`, config);
      }
      const check = () => {
        for (const [key, original] of before) {
          const [kind, id] = key.split('/') as ['automation' | 'script', string];
          const { config, layout } = splitLayout(original);
          const now = ha.yaml(kind, id);
          if (JSON.stringify(now?.variables ?? {}).includes('_flode_metadata')) {
            expect(now, `seed ${seed} ${key}`).toEqual(original);
          } else {
            expect(now, `seed ${seed} ${key}`).toEqual(config);
            expect(ha.layouts[kind][id], `seed ${seed} ${key}`).toEqual(layout);
          }
        }
      };
      let written = 0;
      ha.fault = () => {
        // After every single write, so whatever drops next finds the flows whole.
        if (ha.log.length > written) check();
        written = ha.log.length;
        return random() < 0.12 ? connectionLost : undefined;
      };
      for (let round = 0; round < 3; round++) await cleanAll(ha).catch(() => undefined);
      check();
      ha.fault = () => undefined;
      await cleanAll(ha);
      expect((await findLeftovers(() => ha.hass)).flows, `seed ${seed}`).toEqual([]);
      check();
    }
  });
});
