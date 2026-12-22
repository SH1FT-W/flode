import { type FlowGraph, isPlainObject, LAYOUT_VARIABLES } from '@flode/shared';
import type { FlowKind } from './ha';
import type { StringKey } from './strings';
import { cardPaths, type HaTrace, type TraceStepResult } from './trace';

/** One line of a card's result: a label of FLODE's, or the name of a variable / setting, and its value. */
export interface RunFact {
  key?: StringKey;
  name?: string;
  value: string;
}

/** How a card took part in the run. */
export type RunMark = 'done' | 'failed' | 'error' | 'running';

/** What a run did at one card. */
export interface CardRun {
  status: RunMark;
  /** How often it ran (a step in a loop); `more` when HA dropped earlier ones. */
  times: number;
  more: boolean;
  /** All its runs together; only where the trace really tells. */
  durationMs?: number;
  /** A condition's answer. */
  met?: boolean;
  /**
   * Which branches of a `choose` / `if` it took, over all its runs (`0`, `default`, `then` …);
   * `none` where nothing matched and there is no default / else.
   */
  ways?: string[];
  error?: string;
  /** From its last run. */
  facts: RunFact[];
}

/** HA keeps this many runs of one step (`ACTION_TRACE_NODE_MAX_LEN`). */
const HA_KEEPS = 20;
/** Longer values are cut: the timeline has them whole. */
const MAX_VALUE = 80;

/** Settings whose value nobody should read off a card. */
const SECRET =
  /pass(word|wd)?$|passphrase|token|secret|api_?key|^pin$|^code$|authorization|credential/i;
const SECRET_VALUE = /^(Bearer\s|eyJ[\w-]+\.)/;

/** Variables HA or FLODE put there themselves: nothing a step's author set. */
const INTERNAL = new Set(['this', 'context', 'trigger', 'repeat', 'wait', ...LAYOUT_VARIABLES]);

/** A value on one line, shortened; secrets hidden by their name or form. */
export function shortValue(value: unknown, name = ''): string {
  if (SECRET.test(name) && value !== null && value !== undefined && value !== '') return '•••';
  // A plain list ("light.a, light.b") reads better without brackets.
  if (Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string'))
    return shortValue(value.map((item) => (SECRET_VALUE.test(item) ? '•••' : item)).join(', '));
  const text =
    typeof value === 'string'
      ? value
      : (JSON.stringify(value, (key: string, inner: unknown) =>
          (key && SECRET.test(key)) || (typeof inner === 'string' && SECRET_VALUE.test(inner))
            ? '•••'
            : inner
        ) ?? String(value));
  if (SECRET_VALUE.test(text)) return '•••';
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > MAX_VALUE ? `${line.slice(0, MAX_VALUE - 1)}…` : line;
}

const isIndex = (segment: string | undefined) => segment !== undefined && /^\d+$/.test(segment);

/**
 * When the step at `path` that started at `start` was over: the step after it
 * starts, its loop starts over, or the block around it goes on; at the end
 * the run's own. `undefined` while it runs, and for the last step of a
 * branch of `parallel` (its neighbours run at the same time, HA doesn't say).
 */
function stepEnd(trace: HaTrace, path: string, start: number): number | 'parallel' | undefined {
  const segments = path.split('/');
  const startsAt = (at: string, after: (time: number) => boolean): number[] =>
    (trace.trace[at] ?? [])
      .map((step) => Date.parse(step.timestamp))
      .filter(after)
      .slice(0, 1);
  for (let i = segments.length - 1; i > 0; i--) {
    const list = segments[i - 1];
    if (!isIndex(segments[i]) || list === 'choose') continue;
    if (list === 'parallel') return 'parallel';
    const at = segments.slice(0, i).join('/');
    const next = startsAt(`${at}/${Number(segments[i]) + 1}`, (time) => time >= start);
    const again =
      list === 'sequence' && segments[i - 2] === 'repeat'
        ? startsAt(`${at}/0`, (time) => time > start)
        : [];
    if (next.length + again.length > 0) return Math.min(...next, ...again);
  }
  return trace.timestamp.finish ? Date.parse(trace.timestamp.finish) : undefined;
}

/** A step of the flow, not one of the conditions inside a step: an answer "no" there only picks the way. */
function isStepPath(path: string): boolean {
  const segments = path.split('/');
  const list = segments.at(-2) ?? '';
  return (
    isIndex(segments.at(-1)) &&
    (segments.length === 2 || /^(then|else|default|sequence|parallel)$/.test(list))
  );
}

const objectOf = (value: unknown): Record<string, unknown> => (isPlainObject(value) ? value : {});

/** A delay or wait that has started and is not over (what HA's trace says about itself). */
function stillWaits(step: TraceStepResult): boolean {
  if (step.result?.delay !== undefined) return step.result.done === false;
  const wait = objectOf(step.result?.wait);
  return wait.completed === false && wait.remaining !== 0;
}

/** What a condition compared, from the parts of it that decided (`…/entity_id/0`). */
function conditionFacts(parts: readonly TraceStepResult[], met: boolean): RunFact[] {
  const facts: RunFact[] = [];
  for (const { result = {} } of parts) {
    if (result.result !== met) continue;
    const add = (key: StringKey, field: string) => {
      if (result[field] !== undefined) facts.push({ key, value: shortValue(result[field]) });
    };
    add('resValue', 'state');
    if (!met) {
      add('resWanted', 'wanted_state');
      add('resAbove', 'wanted_state_above');
      add('resBelow', 'wanted_state_below');
    }
    if (typeof result.message === 'string') facts.push({ value: shortValue(result.message) });
  }
  return facts;
}

function namedFacts(values: Record<string, unknown>): RunFact[] {
  return Object.entries(values)
    .filter(([name]) => !INTERNAL.has(name))
    .map(([name, value]) => ({ name, value: shortValue(value, name) }));
}

/** What came out of a step that isn't a condition. */
function stepFacts(step: TraceStepResult): RunFact[] {
  const result = step.result ?? {};
  const changed = step.changed_variables ?? {};
  const facts: RunFact[] = [];
  const trigger = objectOf(changed.trigger);
  if (typeof trigger.description === 'string' && trigger.description)
    facts.push({ key: 'resTrigger', value: shortValue(trigger.description) });
  if (isPlainObject(result.wait)) {
    const { wait } = result;
    if (!stillWaits(step))
      facts.push({ key: wait.completed === true ? 'resArrived' : 'resTimeout', value: '' });
    const by = objectOf(wait.trigger).description;
    if (typeof by === 'string' && by) facts.push({ key: 'resTrigger', value: shortValue(by) });
  }
  if (typeof result.stop === 'string' && result.stop)
    facts.push({ value: shortValue(result.stop) });
  if (typeof result.conversation_response === 'string')
    facts.push({ key: 'resAnswer', value: shortValue(result.conversation_response) });
  // What came out first, then the settings as they went out: templates filled in.
  facts.push(...namedFacts(changed));
  const { entity_id, ...settings } = objectOf(objectOf(result.params).service_data);
  facts.push(...namedFacts(settings), ...namedFacts(objectOf(result.event_data)));
  // The card names its target already; it still matters where a template chose it.
  if (entity_id !== undefined) facts.push(...namedFacts({ entity_id }));
  return facts;
}

interface PathSteps {
  path: string;
  steps: TraceStepResult[];
}

function cardRun(trace: HaTrace, own: PathSteps, inner: readonly PathSteps[]): CardRun | null {
  const steps = own.steps.filter((step) => step.result?.enabled !== false);
  const last = steps.at(-1);
  if (!last) return null;
  const isStep = !/^(trigger|condition)(\/|$)/.test(own.path);
  const { result = {} } = last;
  // An `if` drawn as a condition card answers with the way it took.
  const met =
    typeof result.result === 'boolean'
      ? result.result
      : result.choice === 'then' || result.choice === 'else'
        ? result.choice === 'then'
        : undefined;
  const ways = steps.map(({ result: { choice } = {} }) => String(choice ?? 'none'));
  const ends = steps.map((step) => stepEnd(trace, own.path, Date.parse(step.timestamp)));
  const running =
    isStep &&
    trace.state === 'running' &&
    (ends.at(-1) === undefined || (ends.at(-1) === 'parallel' && stillWaits(last)));
  const more = steps.length >= HA_KEEPS;
  const spans = steps.map((step, i) => {
    const end = ends[i];
    return typeof end === 'number' ? end - Date.parse(step.timestamp) : Number.NaN;
  });
  const total = spans.reduce((sum, span) => sum + span, 0);
  const error =
    last.error ??
    (typeof result.error === 'string' ? result.error : undefined) ??
    inner.flatMap((part) => part.steps).find((step) => step.error)?.error;
  const start = Date.parse(last.timestamp);
  const parts = [last, ...inner.flatMap((part) => part.steps.slice(-1))].filter(
    (step) => Date.parse(step.timestamp) >= start
  );
  return {
    status: error
      ? 'error'
      : running
        ? 'running'
        : met === false && isStepPath(own.path) && result.result === false
          ? 'failed'
          : 'done',
    times: steps.length,
    more,
    ...(isStep && met === undefined && !running && !more && Number.isFinite(total)
      ? { durationMs: total }
      : {}),
    ...(met === undefined ? {} : { met }),
    ways,
    ...(error ? { error: shortValue(error) } : {}),
    facts: met === undefined ? stepFacts(last) : conditionFacts(parts, met),
  };
}

/** What the run did at each card it reached: how it went, how long it took, what came out. */
export function runResults(graph: FlowGraph, kind: FlowKind, trace: HaTrace): Map<string, CardRun> {
  const byCard = new Map<string, PathSteps[]>();
  const cards = cardPaths(graph, kind);
  for (const [path, steps] of Object.entries(trace.trace)) {
    // The step's own branch card when it has one, else its block.
    const id = cards(path).at(-1);
    if (id) byCard.set(id, [...(byCard.get(id) ?? []), { path, steps }]);
  }
  const results = new Map<string, CardRun>();
  const depth = ({ path }: PathSteps) => path.split('/').length;
  for (const [id, paths] of byCard) {
    // The shortest path is the step itself, the others are parts of it.
    const [own, ...inner] = paths.sort((a, b) => depth(a) - depth(b));
    const run = own ? cardRun(trace, own, inner) : null;
    if (run) results.set(id, run);
  }
  return results;
}

/** Which cards the run reached, and how: a block also shows an error of the steps in it. */
export function runMarks(
  graph: FlowGraph,
  kind: FlowKind,
  trace: HaTrace,
  results = runResults(graph, kind, trace)
): Map<string, RunMark> {
  const cards = cardPaths(graph, kind);
  const marks = new Map([...results].map(([id, run]): [string, RunMark] => [id, run.status]));
  for (const [path, steps] of Object.entries(trace.trace)) {
    if (!steps.some((step) => step.error || step.result?.error)) continue;
    for (const id of cards(path)) marks.set(id, 'error');
  }
  return marks;
}

/** "0,4 s", "12 s", "3 min 5 s", "1 h 20 min"; `format` writes numbers like the user's profile. */
export function durationText(ms: number, format: (value: number) => string): string {
  if (ms < 10_000) {
    const tenths = Math.max(Math.round(ms / 100), 1) / 10;
    return `${ms < 50 ? '< ' : ''}${format(tenths)}\u00a0s`;
  }
  const total = Math.round(ms / 1000);
  const units: [number, string][] = [
    [Math.floor(total / 3600), 'h'],
    [Math.floor(total / 60) % 60, 'min'],
    [total % 60, 's'],
  ];
  return units
    .filter(([n]) => n > 0)
    .slice(0, 2)
    .map(([n, unit]) => `${n}\u00a0${unit}`)
    .join(' ');
}
