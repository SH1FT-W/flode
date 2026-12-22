import type { FlowGraph, FlowNode } from '@flode/shared';
import { describe, expect, it } from 'vitest';
import { branchCardId } from '../branch-view';
import { durationText, runMarks, runResults, shortValue } from '../run-results';
import type { HaTrace } from '../trace';

const node = (id: string, type: FlowNode['type'], data: Record<string, unknown>): FlowNode =>
  ({ id, type, position: { x: 0, y: 0 }, data }) as FlowNode;

const loop = { repeat: { count: 2, sequence: [{ delay: 2 }, { action: 'light.toggle' }] } };
const both = {
  parallel: [{ sequence: [{ action: 'light.turn_on' }, { delay: 5 }] }, { delay: 9 }],
};
const graph: FlowGraph = {
  id: '00000000-0000-4000-8000-000000000004',
  name: 'Results',
  version: 1,
  nodes: [
    node('t', 'trigger', { trigger: 'state', entity_id: 'binary_sensor.door' }),
    node('c', 'condition', { condition: 'state', entity_id: 'sun.sun', state: 'below_horizon' }),
    node('a', 'action', { service: 'notify.phone' }),
    node('d', 'delay', { delay: 60 }),
    node('l', 'action', { _raw: loop }),
    node('p', 'action', { _raw: both }),
    node('z', 'action', { service: 'light.turn_off' }),
  ],
  edges: [
    { id: 'e1', source: 't', target: 'c' },
    { id: 'e2', source: 'c', target: 'a', sourceHandle: 'true' },
    { id: 'e3', source: 'a', target: 'd' },
    { id: 'e4', source: 'd', target: 'l' },
    { id: 'e5', source: 'l', target: 'p' },
    { id: 'e6', source: 'p', target: 'z' },
  ],
};

type Step = Partial<HaTrace['trace'][string][number]> & { at?: number };
const time = (seconds: number) =>
  new Date(Date.UTC(2026, 11, 22, 20) + seconds * 1000).toISOString();
const trace = (steps: Record<string, Step[]>, finish: number | null): HaTrace => ({
  run_id: 'r',
  state: finish === null ? 'running' : 'stopped',
  timestamp: { start: time(0), finish: finish === null ? null : time(finish) },
  context: { id: 'ctx' },
  config: {},
  trace: Object.fromEntries(
    Object.entries(steps).map(([path, list]) => [
      path,
      list.map(({ at = 0, ...step }) => ({ path, timestamp: time(at), ...step })),
    ])
  ),
});
const results = (steps: Record<string, Step[]>, finish: number | null) =>
  runResults(graph, 'automation', trace(steps, finish));

describe('what a run did at each card', () => {
  it('takes as long as the next step waits, the last one until the end of the run', () => {
    const run = results(
      { 'action/0': [{ at: 0 }], 'action/1': [{ at: 0.4 }], 'action/2': [{ at: 60.4 }] },
      61
    );
    expect(run.get('a')?.durationMs).toBe(400);
    expect(run.get('d')?.durationMs).toBe(60_000);
    expect(run.get('l')?.durationMs).toBe(600);
  });

  it('adds up the rounds of a loop', () => {
    const run = results(
      {
        'action/2': [{ at: 0 }],
        'action/2/repeat/sequence/0': [{ at: 0 }, { at: 3 }],
        'action/2/repeat/sequence/1': [{ at: 2 }, { at: 5 }],
        'action/3': [{ at: 6 }],
      },
      6
    );
    const step = (i: number) => run.get(branchCardId('l', ['repeat', 'sequence', i]));
    expect(step(0)).toMatchObject({ times: 2, durationMs: 4000 });
    expect(step(1)).toMatchObject({ times: 2, durationMs: 2000 });
  });

  it('gives no time for a loop step HA only kept the last runs of', () => {
    const rounds = Array.from({ length: 20 }, (_, i) => ({ at: i }));
    const run = results({ 'action/2/repeat/sequence/0': rounds }, 20);
    const step = run.get(branchCardId('l', ['repeat', 'sequence', 0]));
    expect(step).toMatchObject({ times: 20, more: true });
    expect(step?.durationMs).toBeUndefined();
  });

  it('claims no time for the last step beside others in a parallel block', () => {
    const run = results(
      {
        'action/3': [{ at: 0 }],
        'action/3/parallel/0/sequence/0': [{ at: 0 }],
        'action/3/parallel/0/sequence/1': [{ at: 1 }],
        'action/4': [{ at: 9 }],
      },
      10
    );
    const step = (i: number) => run.get(branchCardId('p', ['parallel', 0, 'sequence', i]));
    expect(step(0)?.durationMs).toBe(1000);
    expect(step(1)?.durationMs).toBeUndefined();
    expect(run.get('p')?.durationMs).toBe(9000);
  });

  it('shows the step a live run is at, and not those it has left', () => {
    const steps = {
      'action/0': [{ at: 0 }],
      'action/1': [{ at: 1, result: { delay: 60, done: false } }],
    };
    const live = results(steps, null);
    expect(live.get('a')?.status).toBe('done');
    expect(live.get('d')?.status).toBe('running');
    expect(live.get('d')?.durationMs).toBeUndefined();
  });

  it('knows from a parallel branch only what waits by its own account', () => {
    const live = (done: boolean) =>
      results(
        {
          'action/3': [{ at: 0 }],
          'action/3/parallel/0/sequence/0': [{ at: 0 }],
          'action/3/parallel/0/sequence/1': [{ at: 1, result: { delay: 5, done } }],
        },
        null
      ).get(branchCardId('p', ['parallel', 0, 'sequence', 1]))?.status;
    expect(live(false)).toBe('running');
    expect(live(true)).toBe('done');
  });

  it('says what a condition compared', () => {
    const run = results(
      {
        'condition/0': [{ result: { result: false } }],
        'condition/0/entity_id/0': [
          { result: { result: false, state: 'above_horizon', wanted_state: 'below_horizon' } },
        ],
      },
      0
    );
    expect(run.get('c')).toMatchObject({
      status: 'failed',
      met: false,
      facts: [
        { key: 'resValue', value: 'above_horizon' },
        { key: 'resWanted', value: 'below_horizon' },
      ],
    });
    expect(run.get('c')?.durationMs).toBeUndefined();
  });

  it('shows filled-in settings, answers and variables, but not what HA put there', () => {
    const run = results(
      {
        'action/0': [
          {
            result: { params: { service_data: { message: 'Tür offen', api_key: 'abc' } } },
            changed_variables: { answer: { ok: true }, context: { id: 'x' }, this: {} },
          },
        ],
      },
      1
    );
    expect(run.get('a')?.facts).toEqual([
      { name: 'answer', value: '{"ok":true}' },
      { name: 'message', value: 'Tür offen' },
      { name: 'api_key', value: '•••' },
    ]);
  });

  it('shows an error on the step and its block, and leaves out steps switched off', () => {
    const run = trace(
      {
        'action/0': [{ result: { enabled: false } }],
        'action/2': [{}],
        'action/2/repeat/sequence/1': [{ error: 'Entity not found' }],
      },
      1
    );
    const step = branchCardId('l', ['repeat', 'sequence', 1]);
    expect(runResults(graph, 'automation', run).get(step)?.error).toBe('Entity not found');
    expect(Object.fromEntries(runMarks(graph, 'automation', run))).toEqual({
      l: 'error',
      [step]: 'error',
    });
  });
});

describe('values and times in words', () => {
  it('cuts long values and hides secrets, also inside', () => {
    expect(shortValue('x'.repeat(200))).toHaveLength(80);
    expect(shortValue({ user: 'a', access_token: 'geheim' })).toBe(
      '{"user":"a","access_token":"•••"}'
    );
    expect(shortValue('Bearer abc')).toBe('•••');
    expect(shortValue('1234', 'code')).toBe('•••');
    expect(shortValue(['a', 'eyJhbGciOi.eyJzdWIi.x'])).toBe('a, •••');
  });

  it('writes a duration in at most two units', () => {
    const text = (ms: number) => durationText(ms, String).replaceAll('\u00a0', ' ');
    expect([20, 400, 2000, 12_400, 185_000, 4_800_000].map(text)).toEqual([
      '< 0.1 s',
      '0.4 s',
      '2 s',
      '12 s',
      '3 min 5 s',
      '1 h 20 min',
    ]);
  });
});
