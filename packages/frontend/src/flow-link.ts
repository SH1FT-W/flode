/**
 * Direct links into FLODE (Refs #47): `/flode?entity_id=automation.kitchen`
 * or `?entity_id=script.good_morning` opens that flow. The entity id says
 * whether it is an automation or a script. Other parameters (HA's `search`
 * for its list) are left alone.
 */
import type { AutomationListItem, FlowKind } from './ha';

export const LINK_PARAM = 'entity_id';

export interface FlowLink {
  kind: FlowKind;
  entityId: string;
}

/** The flow a URL's query string (`location.search`) asks for, if any. */
export function flowLink(search: string): FlowLink | null {
  const entityId = new URLSearchParams(search).get(LINK_PARAM)?.trim();
  if (!entityId) return null;
  if (entityId.startsWith('automation.')) return { kind: 'automation', entityId };
  if (entityId.startsWith('script.')) return { kind: 'script', entityId };
  return null;
}

/** The listed flow the link points to (YAML-only automations aren't listed). */
export function linkedItem(
  link: FlowLink,
  items: readonly AutomationListItem[]
): AutomationListItem | null {
  return items.find((item) => item.entityId === link.entityId) ?? null;
}

/**
 * `url` without the link parameter, so a reload or going back to the list
 * doesn't open the flow again. Path, other parameters and hash stay.
 */
export function withoutLink(url: string): string {
  const parsed = new URL(url);
  parsed.searchParams.delete(LINK_PARAM);
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
