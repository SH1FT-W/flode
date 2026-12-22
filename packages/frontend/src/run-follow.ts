import type { HaTrace } from './trace';

/** Why FLODE stopped asking: the run is over, it goes on for too long, or HA doesn't answer (or dropped the run). */
export type FollowEnd = 'over' | 'long' | 'lost';

/** How long FLODE follows one run; after that "Reload" shows where it is. */
export const FOLLOW_LIMIT_MS = 30 * 60_000;
/** That many failed requests in a row: HA is gone. */
const MAX_FAILURES = 5;

/** Quick at the start, where most happens; slower in a long delay. Never more than a tenth of the time asking. */
export function followPause(elapsedMs: number, requestMs: number): number {
  const pause = elapsedMs < 30_000 ? 600 : elapsedMs < 5 * 60_000 ? 2000 : 5000;
  return Math.max(pause, Math.min(requestMs * 9, 15_000));
}

/**
 * Reads the trace of one running run again and again until it is over. HA has
 * no events for a run's steps, but `trace/get` answers for a run still going.
 * One request at a time; none while the page is hidden.
 */
export class RunFollower {
  private stopped = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private wake: (() => void) | null = null;

  constructor(
    readonly runId: string,
    private readonly read: () => Promise<HaTrace>,
    private readonly onTrace: (trace: HaTrace) => void,
    private readonly onEnd: (reason: FollowEnd) => void
  ) {
    void this.run();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) clearTimeout(this.timer);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.wake?.();
  }

  private onVisibility = (): void => {
    if (!document.hidden) this.wake?.();
  };

  /** The pause until the next request; a hidden page waits until it is seen again. */
  private async pause(ms: number): Promise<void> {
    await new Promise<void>((resolve) => {
      this.timer = setTimeout(resolve, ms);
      this.wake = resolve;
    });
    if (document.hidden && !this.stopped) {
      document.addEventListener('visibilitychange', this.onVisibility);
      await new Promise<void>((resolve) => {
        this.wake = resolve;
      });
      document.removeEventListener('visibilitychange', this.onVisibility);
    }
    this.wake = null;
  }

  private async run(): Promise<void> {
    const started = Date.now();
    let failures = 0;
    while (!this.stopped) {
      const asked = Date.now();
      try {
        const trace = await this.read();
        if (this.stopped) return;
        failures = 0;
        this.onTrace(trace);
        if (trace.state !== 'running') return this.onEnd('over');
      } catch {
        failures++;
        if (this.stopped) return;
        if (failures >= MAX_FAILURES) return this.onEnd('lost');
      }
      if (Date.now() - started > FOLLOW_LIMIT_MS) return this.onEnd('long');
      await this.pause(followPause(asked - started, Date.now() - asked) * (failures + 1));
    }
  }
}
