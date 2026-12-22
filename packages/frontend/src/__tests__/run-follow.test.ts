// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FOLLOW_LIMIT_MS, type FollowEnd, followPause, RunFollower } from '../run-follow';
import type { HaTrace } from '../trace';

const trace = (state: string): HaTrace => ({
  run_id: 'r',
  state,
  timestamp: { start: '2026-12-22T20:00:00Z' },
  context: { id: 'c' },
  config: {},
  trace: {},
});

let hidden = false;
beforeEach(() => {
  vi.useFakeTimers();
  hidden = false;
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function follow(read: () => Promise<HaTrace>) {
  const seen: string[] = [];
  const ends: FollowEnd[] = [];
  const asked = vi.fn(read);
  const follower = new RunFollower(
    'r',
    asked,
    (t) => seen.push(t.state),
    (reason) => ends.push(reason)
  );
  return { follower, seen, ends, asked };
}

describe('following a run', () => {
  it('asks until the run is over, then never again', async () => {
    let state = 'running';
    const { seen, ends, asked } = follow(() => Promise.resolve(trace(state)));
    await vi.advanceTimersByTimeAsync(1300);
    expect(seen).toEqual(['running', 'running', 'running']);
    state = 'stopped';
    await vi.advanceTimersByTimeAsync(700);
    expect(ends).toEqual(['over']);
    const count = asked.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveBeenCalledTimes(count);
  });

  it('asks less often in a long run and gives up after half an hour', async () => {
    expect([0, 60_000, 600_000].map((ms) => followPause(ms, 10))).toEqual([600, 2000, 5000]);
    expect(followPause(0, 500)).toBe(4500);
    const { ends, asked } = follow(() => Promise.resolve(trace('running')));
    await vi.advanceTimersByTimeAsync(FOLLOW_LIMIT_MS + 10_000);
    expect(ends).toEqual(['long']);
    expect(asked.mock.calls.length).toBeLessThan(500);
  });

  it('rests while the page is hidden and goes on when it is seen again', async () => {
    const { follower, asked } = follow(() => Promise.resolve(trace('running')));
    await vi.advanceTimersByTimeAsync(0);
    hidden = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveBeenCalledTimes(1);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toHaveBeenCalledTimes(2);
    follower.stop();
  });

  it('gets over a short break of the connection, not over a long one', async () => {
    let fails = 2;
    const { follower, seen, ends } = follow(() =>
      fails-- > 0 ? Promise.reject(new Error('gone')) : Promise.resolve(trace('running'))
    );
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen.length).toBeGreaterThan(0);
    fails = 99;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ends).toEqual(['lost']);
    follower.stop();
  });

  it('says nothing more once stopped, also with an answer on its way', async () => {
    let answer: (t: HaTrace) => void = () => undefined;
    const { follower, seen, ends } = follow(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        })
    );
    follower.stop();
    answer(trace('stopped'));
    await vi.advanceTimersByTimeAsync(5000);
    expect([seen, ends]).toEqual([[], []]);
  });
});
