import { Searchable } from '../../../../models/searchable';

export const MENTION_TYPES = [
  'line',
  'area',
  'sector',
  'crag',
  'user',
  'rock_explorer_feature',
] as const;

export type MentionType = (typeof MENTION_TYPES)[number];

export interface MentionTarget {
  type: MentionType;
  id: string;
  label: string;
}

export interface MentionRef {
  type: string;
  id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isMentionType(value: string): value is MentionType {
  return (MENTION_TYPES as readonly string[]).includes(value);
}

export function isMentionId(value: string): boolean {
  return UUID.test(value);
}

/** Where a failed mention lookup goes. Matches the app's existing 404 page. */
export const MENTION_MISSING_PATH = '/not-found';

export function mentionDestination(path: string | null | undefined): string {
  return safeMentionHref(path) ?? MENTION_MISSING_PATH;
}

/** In-app path only. Rejects scheme-relative and external URLs. */
export function safeMentionHref(
  value: string | null | undefined,
): string | null {
  if (!value) {
    return null;
  }
  const href = value.trim();
  if (!href.startsWith('/') || href.startsWith('//') || /[\s\\]/.test(href)) {
    return null;
  }
  return href;
}

export function mentionKey(type: string, id: string): string {
  return `${type.trim().toLowerCase()}:${id.trim().toLowerCase()}`;
}

/**
 * Characters that can appear in an entity name. A space stays in the search.
 * Other punctuation ends the query, so the sentence can continue.
 */
const MENTION_QUERY = /^[\p{L}\p{M}\p{N}\s+'’.\-+&/()]*$/u;

/**
 * The `@query` immediately before the caret. `@` must start the text or follow
 * whitespace or an opening bracket so email addresses are left alone.
 */
export function mentionQueryAt(
  text: string,
  offset: number,
): { start: number; query: string } | null {
  if (offset < 0 || offset > text.length) {
    return null;
  }
  const before = text.slice(0, offset);
  const at = before.lastIndexOf('@');
  if (at < 0) {
    return null;
  }
  const query = before.slice(at + 1);
  if (query.length > 60 || !MENTION_QUERY.test(query)) {
    return null;
  }
  const previous = at === 0 ? '' : before[at - 1];
  if (previous && !/[\s\u00a0([{"'“]/.test(previous)) {
    return null;
  }
  return { start: at, query };
}

type Linkable = { id?: string; routerLink?: string | null };

/** Address for a search hit, using the entity's existing router link. */
export function mentionPathFromSearchable(item: Searchable): string | null {
  const match = entityOf(item);
  if (!match) {
    return null;
  }
  return safeMentionHref(match[1].routerLink);
}

export function mentionTargetFromSearchable(
  item: Searchable,
): MentionTarget | null {
  const match = entityOf(item);
  if (!match) {
    return null;
  }
  const [type, entity] = match;
  const href = mentionPathFromSearchable(item);
  const id = entity.id ?? '';
  const label = (item.name ?? '').replace(/\s+/g, ' ').trim();
  if (!href || !isMentionId(id) || !label) {
    return null;
  }
  return { type, id, label };
}

/** Line mentions read "Name 7A", matching the line page title. */
export function lineMentionLabel(name: string, grade: string): string {
  const gradeText = grade.replace(/\s+/g, ' ').trim();
  if (!gradeText) {
    return name;
  }
  return `${name} ${gradeText}`;
}

function entityOf(item: Searchable): [MentionType, Linkable] | null {
  if (item.line) {
    return ['line', item.line];
  }
  if (item.area) {
    return ['area', item.area];
  }
  if (item.sector) {
    return ['sector', item.sector];
  }
  if (item.crag) {
    return ['crag', item.crag];
  }
  if (item.user) {
    return ['user', item.user];
  }
  if (item.rockExplorerFeature) {
    return ['rock_explorer_feature', item.rockExplorerFeature];
  }
  return null;
}
