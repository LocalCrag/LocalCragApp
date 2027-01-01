import { LineType } from '../../../enums/line-type';
import { StartingPosition } from '../../../enums/starting-position';
import { Drying } from '../../../enums/drying';

export interface SelectOption<T = unknown> {
  label?: string;
  value: T;
  icon?: string;
  disabled?: boolean;
  styleClass?: string;
  title?: string;
}

export type LineListVideoFilterMode = 'any' | 'yes' | 'no';
export type LineListClimbFilterMode = 'any' | 'climbed' | 'notClimbed';

/** Line boolean property keys accepted by GET /lines `required_bools` (see server `line_list_query_args.py`). */
export const LINE_LIST_BOOL_KEYS = [
  'variant',
  'eliminate',
  'traverse',
  'highball',
  'lowball',
  'morpho',
  'noTopout',
  'badDropzone',
  'childFriendly',
  'roof',
  'slab',
  'vertical',
  'overhang',
  'athletic',
  'technical',
  'endurance',
  'cruxy',
  'dyno',
  'jugs',
  'sloper',
  'crimps',
  'pockets',
  'pinches',
  'undercling',
  'crack',
  'dihedral',
  'compression',
  'arete',
  'mantle',
] as const;

export type LineListBoolKey = (typeof LINE_LIST_BOOL_KEYS)[number];

export interface LineListAdvancedFilters {
  requiredBoolKeys: LineListBoolKey[];
  minRating: number;
  maxRating: number;
  /** `null` = do not filter by starting position. */
  startingPosition: StartingPosition | null;
  /** `null` = do not filter by drying. */
  drying: Drying | null;
  hasVideo: LineListVideoFilterMode;
  faYearFrom: number | null;
  faYearTo: number | null;
  climbState: LineListClimbFilterMode;
}

export interface LineListFiltersPersisted {
  advanced: LineListAdvancedFilters;
  grade: {
    scale: { lineType: LineType; gradeScale: string } | null;
    range: [number, number];
  };
}

const GYM_HIDDEN_LINE_BOOLS = new Set<LineListBoolKey>([
  'highball',
  'lowball',
  'noTopout',
  'badDropzone',
]);

/** Drops start position, rain behaviour, first-ascent year, and outdoor character. */
export function omitGymHiddenLineFilters(
  filters: LineListAdvancedFilters,
): LineListAdvancedFilters {
  return {
    ...filters,
    startingPosition: null,
    drying: null,
    faYearFrom: null,
    faYearTo: null,
    requiredBoolKeys: filters.requiredBoolKeys.filter(
      (key) => !GYM_HIDDEN_LINE_BOOLS.has(key),
    ),
  };
}

/**
 * Drops the "climbed by me" filter. It needs a logged-in user: for a visitor
 * the server has no ascents to compare with, so "climbed" matches no line.
 */
export function omitLoggedInOnlyLineFilters(
  filters: LineListAdvancedFilters,
): LineListAdvancedFilters {
  return { ...filters, climbState: 'any' };
}

/** Advanced filter state with every option unset (no narrowing). */
export function defaultLineListAdvancedFilters(): LineListAdvancedFilters {
  return {
    requiredBoolKeys: [],
    minRating: 0,
    maxRating: 5,
    startingPosition: null,
    drying: null,
    hasVideo: 'any',
    faYearFrom: null,
    faYearTo: null,
    climbState: 'any',
  };
}

/**
 * Whether any advanced (dialog) filter narrows the line list.
 * Does not include header grade filters — those stay visible outside the modal.
 */
export function advancedLineListFiltersActive(
  f: LineListAdvancedFilters,
): boolean {
  if (f.requiredBoolKeys.length > 0) return true;
  if (f.minRating > 0 || f.maxRating < 5) return true;
  if (f.startingPosition != null) return true;
  if (f.drying != null) return true;
  if (f.hasVideo !== 'any') return true;
  if (f.faYearFrom != null || f.faYearTo != null) return true;
  if (f.climbState !== 'any') return true;
  return false;
}

/** Type guard for keys in {@link LINE_LIST_BOOL_KEYS}. */
function isLineListBoolKey(k: string): k is LineListBoolKey {
  return (LINE_LIST_BOOL_KEYS as readonly string[]).includes(k);
}

/** Type guard for drying enum values. */
function isDrying(v: unknown): v is Drying {
  return v === Drying.FAST || v === Drying.SLOW;
}

function isStartingPosition(v: unknown): v is StartingPosition {
  return (Object.values(StartingPosition) as unknown[]).includes(v);
}

/**
 * Coerces partial or persisted advanced filter JSON into a safe {@link LineListAdvancedFilters}.
 * Invalid bool keys are dropped; ratings are clamped to 0–5 and min ≤ max.
 */
export function sanitizeLineListAdvancedFilters(
  raw: Partial<LineListAdvancedFilters> | null | undefined,
): LineListAdvancedFilters {
  const d = defaultLineListAdvancedFilters();
  if (!raw || typeof raw !== 'object') return d;
  const requiredBoolKeys = Array.isArray(raw.requiredBoolKeys)
    ? raw.requiredBoolKeys.filter(
        (k): k is LineListBoolKey =>
          typeof k === 'string' && isLineListBoolKey(k),
      )
    : [];
  const startingPosition = isStartingPosition(raw.startingPosition)
    ? raw.startingPosition
    : null;
  const drying = isDrying(raw.drying) ? raw.drying : null;
  const hasVideo =
    raw.hasVideo === 'yes' || raw.hasVideo === 'no' ? raw.hasVideo : 'any';
  const climbState =
    raw.climbState === 'climbed' || raw.climbState === 'notClimbed'
      ? raw.climbState
      : 'any';
  const minRating =
    typeof raw.minRating === 'number' &&
    raw.minRating >= 0 &&
    raw.minRating <= 5
      ? raw.minRating
      : d.minRating;
  const maxRating =
    typeof raw.maxRating === 'number' &&
    raw.maxRating >= 0 &&
    raw.maxRating <= 5
      ? raw.maxRating
      : d.maxRating;
  const faYearFrom =
    typeof raw.faYearFrom === 'number' && raw.faYearFrom > 0
      ? raw.faYearFrom
      : null;
  const faYearTo =
    typeof raw.faYearTo === 'number' && raw.faYearTo > 0 ? raw.faYearTo : null;
  return {
    requiredBoolKeys,
    minRating: Math.min(minRating, maxRating),
    maxRating: Math.max(minRating, maxRating),
    startingPosition,
    drying,
    hasVideo,
    faYearFrom,
    faYearTo,
    climbState,
  };
}

export type LineListScaleSelectItem = SelectOption<
  { lineType: LineType; gradeScale: string } | undefined
>;

/**
 * Scale shown on the grade slider. A chosen scale wins. "ALL" still uses the
 * first concrete scale so the slider stays visible.
 */
export function lineListSliderScale(
  availableScales: LineListScaleSelectItem[],
  selected: LineListScaleSelectItem | undefined,
): LineListScaleSelectItem | undefined {
  if (selected?.value) {
    return selected;
  }
  return availableScales.find((scale) => !!scale.value);
}

/**
 * `availableScales` is built with index 0 = "ALL" (`value: undefined`) and 1..n = concrete scales.
 * Use the only concrete scale when there is no multi-scale dropdown; otherwise default to "ALL".
 */
export function defaultLineListScaleKey(
  availableScales: LineListScaleSelectItem[],
): LineListScaleSelectItem | undefined {
  if (availableScales.length === 0) {
    return undefined;
  }
  if (availableScales.length <= 2) {
    return availableScales[1] ?? availableScales[0];
  }
  return availableScales[0];
}

/** Payload when the user confirms the line list filters dialog. */
export interface LineListFiltersDialogResult {
  advanced: LineListAdvancedFilters;
  scaleKey: LineListScaleSelectItem;
  gradeFilterRange: (number | null)[];
  maxGradeValue: number | null;
}
