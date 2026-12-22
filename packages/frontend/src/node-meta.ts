import { type FlowNode, getRawStep, isPlainObject, isScriptStart } from '@flode/shared';
import {
  type HaBlockType,
  haBlockType,
  type NodeSummary,
  type StepIssue,
  type SummaryContext,
  stepIssues,
  summarizeLoop,
  summarizeNode,
} from '@flode/ui-core';
import type { NodeType } from './flow-model';
import { type HomeAssistant, serviceInfo } from './ha';
import { summaryContext } from './i18n';
import { t } from './strings';

/**
 * Per node type: HA icon and colour. Colours are HA's own state/theme
 * variables, so the canvas follows every HA theme and dark mode by itself.
 */
export const NODE_META: Record<NodeType, { icon: string; color: string }> = {
  trigger: { icon: 'mdi:flash', color: 'var(--amber-color, #ffc107)' },
  condition: { icon: 'mdi:source-branch', color: 'var(--blue-color, #2196f3)' },
  action: { icon: 'mdi:play-circle-outline', color: 'var(--green-color, #4caf50)' },
  delay: { icon: 'mdi:timer-sand', color: 'var(--purple-color, #9c27b0)' },
  wait: { icon: 'mdi:timer-pause-outline', color: 'var(--deep-purple-color, #673ab7)' },
  set_variables: { icon: 'mdi:variable', color: 'var(--cyan-color, #00bcd4)' },
};

/** HA's icons for its building blocks (as in Settings → Automations). */
const BLOCK_ICONS: Record<HaBlockType, string> = {
  if: 'mdi:call-split',
  choose: 'mdi:arrow-decision',
  repeat: 'mdi:refresh',
  parallel: 'mdi:shuffle-disabled',
  sequence: 'mdi:format-list-numbered',
};

function blockOf(node: FlowNode): HaBlockType | undefined {
  const raw = node.type === 'action' ? getRawStep(node.data) : null;
  return raw ? haBlockType(raw) : undefined;
}

/**
 * HA's building blocks (Wenn-dann, Auswählen, Parallel …) steer the flow
 * instead of acting: a colour of their own, so they stand out from the
 * actions around them (#28).
 */
const BLOCK_COLOR = 'var(--indigo-color, #3f51b5)';

/** Card colour: the node type's, or the building blocks' own. */
export function nodeColor(node: FlowNode): string {
  return blockOf(node) ? BLOCK_COLOR : NODE_META[node.type].color;
}

/** Card icon: the node type's, or HA's block icon for a Wenn-dann / Auswählen … block. */
export function nodeIcon(node: FlowNode): string {
  const block = blockOf(node);
  if (block) return BLOCK_ICONS[block];
  // A script has no triggers in HA — its start card is not shown as one.
  if (isScriptStart(node.data)) return 'mdi:script-text-play-outline';
  return NODE_META[node.type].icon;
}

/**
 * Card eyebrow: just the kind ("Leuchte", "Zustandsänderung") — the card's
 * colour already says trigger / condition / action, and a long "Auslöser ·
 * Numerischer Zustand" was always cut off. Without a kind: the node type.
 */
export function nodeEyebrow(node: FlowNode, summary: NodeSummary, language: string): string {
  return summary.kind ?? typeLabel(node.type, language);
}

/** The full eyebrow for tooltips: "Aktion · Leuchte". */
export function nodeTypeLine(node: FlowNode, summary: NodeSummary, language: string): string {
  if (isScriptStart(node.data) || !summary.kind) return nodeEyebrow(node, summary, language);
  return `${typeLabel(node.type, language)} · ${summary.kind}`;
}

/** Inspector heading: HA's block name ("Wenn-dann") or the node type ("Aktion"). */
export function nodeTitle(node: FlowNode, hass: HomeAssistant | undefined): string {
  const block = blockOf(node);
  const ctx = summaryContext(hass);
  if (block && ctx) return ctx.blockLabel(block);
  // A script's start card: "Skript-Start", as its card says.
  // A script's (hidden) start node holds its fields — the inspector shows HA's field editor.
  if (isScriptStart(node.data)) return t(hass?.language ?? 'en', 'fields');
  return typeLabel(node.type, hass?.language ?? 'en');
}

export function typeLabel(type: NodeType, language: string): string {
  return t(language, `type_${type}`);
}

/** A step the user named: that name leads, FLODE's sentence for the step follows as the detail (#46). */
function named(summary: NodeSummary, alias: string | undefined): NodeSummary {
  if (!alias || alias === summary.title) return summary;
  const sentence = [summary.title, summary.detail].filter(Boolean).join(' · ');
  return { ...summary, title: alias, detail: sentence };
}

/**
 * Plain-language card text ("Movement Backyard changes to Detected") — the
 * `@flode/ui-core` summaries, with HA's own translations; a step's own name
 * (`alias`) goes above it as the title.
 */
export function summarize(
  node: FlowNode,
  hass: HomeAssistant | undefined,
  fullNames = false
): NodeSummary {
  const data: Record<string, unknown> = isPlainObject(node.data) ? node.data : {};
  const ctx = summaryContext(hass, fullNames);
  if (!ctx) return named({ title: typeLabel(node.type, 'en') }, nodeAlias(node));
  let known = summaries.get(ctx);
  if (!known) {
    known = new WeakMap();
    summaries.set(ctx, known);
  }
  const cached = known.get(data);
  if (cached?.type === node.type) return cached.summary;
  const summary = named(
    summarizeNode(node.type, data, ctx) ?? {
      title: typeLabel(node.type, hass?.language ?? 'en'),
    },
    nodeAlias(node)
  );
  known.set(data, { type: node.type, summary });
  return summary;
}

/** Per summary context (HA's data as the cards read it), per card data: its text (every card, every render). */
const summaries = new WeakMap<
  SummaryContext,
  WeakMap<object, { type: NodeType; summary: NodeSummary }>
>();

/** The name the user gave the step (HA's `alias`). */
export function nodeAlias(node: FlowNode): string | undefined {
  const { alias } = node.data;
  return typeof alias === 'string' && alias.trim() !== '' ? alias.trim() : undefined;
}

/** The name on the frame around a loop's steps (#44): "Für jedes Element · {{ all_devices }}". */
export function loopLabel(node: FlowNode, hass: HomeAssistant | undefined): string {
  const step = getRawStep(node.data);
  const ctx = summaryContext(hass);
  return step && ctx ? summarizeLoop(step, ctx) : '';
}

/**
 * Whether HA knows an entity — with a state, or only in the entity registry
 * (disabled entities have no state but still exist).
 */
export function entityExists(hass: HomeAssistant, entityId: string): boolean {
  return entityId in hass.states || hass.entities?.[entityId] !== undefined;
}

interface CachedIssues {
  hass: HomeAssistant;
  created: ReadonlySet<string>;
  /** Per entity the step names: whether HA knew it. */
  entities: Map<string, boolean>;
  issues: StepIssue[];
}

/** Per card data: its issues while neither HA's data nor the flow's created entities changed. */
const issueCache = new WeakMap<object, CachedIssues>();

/** HA hands in a new `hass` on every state change: the issues stand while its services and the step's entities do. */
function issuesStand(cached: CachedIssues, hass: HomeAssistant): boolean {
  if (cached.hass === hass) return true;
  if (cached.hass.services !== hass.services || cached.hass.entities !== hass.entities)
    return false;
  for (const [entityId, known] of cached.entities) {
    if (entityExists(hass, entityId) !== known) return false;
  }
  cached.hass = hass;
  return true;
}

/**
 * What would make this step fail: a service HA doesn't have, an entity that
 * doesn't exist. Entities the flow creates itself (`created`, from
 * `createdEntityIds`) count as existing. Nothing is reported while HA's data
 * isn't loaded yet.
 */
export function nodeIssues(
  node: FlowNode,
  hass: HomeAssistant | undefined,
  created: ReadonlySet<string>
): StepIssue[] {
  if (!hass?.services) return [];
  const data: Record<string, unknown> = isPlainObject(node.data) ? node.data : {};
  const cached = issueCache.get(data);
  if (cached && cached.created === created && issuesStand(cached, hass)) return cached.issues;
  const entities = new Map<string, boolean>();
  const issues = stepIssues(node.type, data, {
    hasService: (service) => serviceInfo(hass, service) !== undefined,
    hasEntity: (entityId) => {
      const known = entityExists(hass, entityId);
      entities.set(entityId, known);
      return known || created.has(entityId);
    },
  });
  issueCache.set(data, { hass, created, entities, issues });
  return issues;
}

/** One tooltip line per issue: "Dienst gibt es nicht: notify.x". */
export function issueLines(issues: StepIssue[], language: string): string[] {
  return issues.map((issue) =>
    issue.kind === 'unknownService'
      ? `${t(language, 'issueService')}: ${issue.service}`
      : `${t(language, 'issueEntity')}: ${issue.entityId}`
  );
}
