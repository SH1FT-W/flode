import { afterEach, describe, expect, it, vi } from 'vitest';
import { configFingerprint } from '../ha';
import { isStoredVersion, loadStoredFlow, readFileLayout, saveFlow } from '../layout-store';
import { automation, connectionLost, FakeHa, layoutAt } from './fake-ha';

const NOTE = { notes: [{ id: 'n', x: 1, y: 2, width: 100, height: 50, text: 'mine' }] };

function haWith(config: Record<string, unknown>): FakeHa {
  const ha = new FakeHa();
  ha.flows.automation['1'] = { config };
  return ha;
}

const load = (ha: FakeHa) => loadStoredFlow(ha.hass, 'automation', '1');
const save = (ha: FakeHa, variables: Record<string, unknown>) =>
  saveFlow(ha.hass, 'automation', '1', automation('1', variables));

afterEach(() => {
  vi.useRealTimers();
});

describe('saving', () => {
  it('writes the YAML without the block, then the layout into the file', async () => {
    const ha = haWith(automation('1', { _flode_metadata: layoutAt(1) }));
    expect(await save(ha, { _flode_metadata: layoutAt(5) })).toEqual({});
    expect(ha.yaml('automation', '1')).toEqual(automation('1'));
    expect(ha.layouts.automation['1']).toEqual(layoutAt(5));
    expect(ha.log).toEqual(['POST automation/1', 'set automation/1']);
  });

  it('keeps the own variables', async () => {
    const ha = haWith(automation('1'));
    await save(ha, { mine: { a: 1 }, _flode_metadata: layoutAt(5) });
    expect(ha.yaml('automation', '1')).toEqual(automation('1', { mine: { a: 1 } }));
  });

  it('stores no layout when HA refuses the YAML', async () => {
    const ha = haWith(automation('1'));
    ha.dropAt('POST', 'before');
    await expect(save(ha, { _flode_metadata: layoutAt(5) })).rejects.toBe(connectionLost);
    expect(ha.layouts.automation).toEqual({});
  });

  it('is saved when only the layout fails, and says so', async () => {
    const ha = haWith(automation('1'));
    ha.dropAt('flode/layout/set', 'before');
    expect(await save(ha, { _flode_metadata: layoutAt(5) })).toEqual({
      layoutError: connectionLost,
    });
    expect(ha.yaml('automation', '1')).toEqual(automation('1'));
  });

  it('writes the block into the YAML while the running integration has no file yet', async () => {
    const ha = haWith(automation('1'));
    ha.backend = 'old';
    expect(await save(ha, { mine: 1, _flode_metadata: layoutAt(5) })).toEqual({});
    expect(ha.yaml('automation', '1')).toEqual(
      automation('1', { mine: 1, _flode_metadata: layoutAt(5) })
    );
    expect(ha.log).toEqual(['POST automation/1']);
  });

  it('leaves a layout in the YAML while the file is out of order, but puts none there', async () => {
    const old = haWith(automation('1', { _flode_metadata: layoutAt(1) }));
    old.backend = 'broken';
    expect(await save(old, { _flode_metadata: layoutAt(5) })).toEqual({});
    expect(old.yaml('automation', '1')).toEqual(automation('1', { _flode_metadata: layoutAt(5) }));

    const clean = haWith(automation('1'));
    clean.backend = 'broken';
    expect((await save(clean, { _flode_metadata: layoutAt(5) })).layoutError).toBeDefined();
    expect(clean.yaml('automation', '1')).toEqual(automation('1'));
  });

  it('writes a blueprint flow as it is', async () => {
    const config = { id: '1', use_blueprint: { path: 'a.yaml' }, variables: { x: 1 } };
    const ha = haWith(config);
    await saveFlow(ha.hass, 'automation', '1', config);
    expect(ha.yaml('automation', '1')).toEqual(config);
    expect(ha.log).toEqual(['POST automation/1']);
  });

  it('does not hang when HA never answers', async () => {
    vi.useFakeTimers();
    const ha = haWith(automation('1'));
    const hass = { ...ha.hass, callWS: () => new Promise<never>(() => undefined) };
    const answer = readFileLayout(hass, 'automation', '1');
    await vi.advanceTimersByTimeAsync(20_000);
    expect((await answer).status).toBe('failed');
  });
});

describe('which layout a flow opens with', () => {
  it('the file, when the YAML has none', async () => {
    const ha = haWith(automation('1'));
    ha.layouts.automation['1'] = layoutAt(5);
    expect((await load(ha)).layout).toEqual(layoutAt(5));
  });

  it.each(['_flode_metadata', '_cafe_metadata'])('a readable %s before the file', async (name) => {
    const ha = haWith(automation('1', { [name]: layoutAt(1) }));
    ha.layouts.automation['1'] = layoutAt(5);
    expect((await load(ha)).layout).toEqual(layoutAt(1));
  });

  it('the file, when the block is unreadable', async () => {
    const ha = haWith(automation('1', { _flode_metadata: { nodes: 'x' } }));
    ha.layouts.automation['1'] = layoutAt(5);
    expect((await load(ha)).layout).toEqual(layoutAt(5));
  });

  it('none for a blueprint flow', async () => {
    const ha = haWith({ id: '1', use_blueprint: { path: 'a.yaml' } });
    ha.layouts.automation['1'] = layoutAt(5);
    expect((await load(ha)).layout).toBeUndefined();
  });

  it('back to 26.12.7 and forth again: notes added there are kept', async () => {
    const ha = haWith(automation('1'));
    await save(ha, { _flode_metadata: layoutAt(5) });
    // 26.12.7 knows no file: it lays the cards out anew and writes its block, with a note.
    const from26127 = automation('1', { _flode_metadata: layoutAt(70, NOTE) });
    ha.flows.automation['1'] = { config: from26127 };
    const { layout } = await load(ha);
    expect(layout).toEqual(layoutAt(70, NOTE));
    await save(ha, { _flode_metadata: layout });
    expect(ha.layouts.automation['1']).toEqual(layoutAt(70, NOTE));
    expect(ha.yaml('automation', '1')).toEqual(automation('1'));
  });

  it('an old window that is still open saves its block: it is newer than the file', async () => {
    const ha = haWith(automation('1', { _flode_metadata: layoutAt(1) }));
    await save(ha, { _flode_metadata: layoutAt(5) });
    const mine = await load(ha);
    ha.flows.automation['1'] = { config: automation('1', { _flode_metadata: layoutAt(9) }) };
    const theirs = await load(ha);
    expect(theirs.layout).toEqual(layoutAt(9));
    // The new window sees that it was changed, though no step was.
    expect(isStoredVersion(mine.version, theirs)).toBe(false);
  });

  it('a restored backup brings its own layout back', async () => {
    const backup = {
      ...automation('1', { _flode_metadata: layoutAt(1) }),
      actions: [{ delay: 9 }],
    };
    const ha = haWith(automation('1'));
    await save(ha, { _flode_metadata: layoutAt(5) });
    ha.flows.automation['1'] = { config: backup };
    expect((await load(ha)).layout).toEqual(layoutAt(1));
  });
});

describe('changed meanwhile?', () => {
  it('steps, or the layout, in another window', async () => {
    const ha = haWith(automation('1'));
    ha.layouts.automation['1'] = layoutAt(5);
    const { version } = await load(ha);
    expect(isStoredVersion(version, await load(ha))).toBe(true);
    ha.layouts.automation['1'] = layoutAt(6);
    expect(isStoredVersion(version, await load(ha))).toBe(false);
    ha.layouts.automation['1'] = layoutAt(5);
    ha.flows.automation['1'] = { config: { ...automation('1'), mode: 'restart' } };
    expect(isStoredVersion(version, await load(ha))).toBe(false);
  });

  it('not by moving the block into the file', async () => {
    const ha = haWith(automation('1', { _flode_metadata: layoutAt(5) }));
    const { version } = await load(ha);
    ha.flows.automation['1'] = { config: automation('1') };
    ha.layouts.automation['1'] = layoutAt(5);
    expect(isStoredVersion(version, await load(ha))).toBe(true);
  });

  it('unknown while the file cannot be read', async () => {
    const ha = haWith(automation('1'));
    ha.layouts.automation['1'] = layoutAt(5);
    const { version } = await load(ha);
    ha.backend = 'broken';
    const unread = await load(ha);
    expect(unread.layoutError).toBeDefined();
    // Can't compare the layout: the same steps don't stop a save.
    expect(isStoredVersion(version, unread)).toBe(true);
    // Opened without a layout there is: saving must not silently replace it.
    ha.backend = 'file';
    expect(isStoredVersion(unread.version, await load(ha))).toBe(false);
    ha.layouts.automation = {};
    expect(isStoredVersion(unread.version, await load(ha))).toBe(true);
  });

  it('understands what 26.12.7 remembered for a draft', async () => {
    const before = automation('1', { mine: 1, _flode_metadata: layoutAt(5) });
    const known = configFingerprint(before);
    const ha = haWith(before);
    expect(isStoredVersion(known, await load(ha))).toBe(true);
    // Cleaned up since.
    ha.flows.automation['1'] = { config: automation('1', { mine: 1 }) };
    ha.layouts.automation['1'] = layoutAt(5);
    expect(isStoredVersion(known, await load(ha))).toBe(true);
    ha.layouts.automation['1'] = layoutAt(6);
    expect(isStoredVersion(known, await load(ha))).toBe(false);
  });
});
