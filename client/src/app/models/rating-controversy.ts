import { LineType } from '../enums/line-type';
import { parseLocalCalendarDate } from '../utility/local-calendar-date';

/** A crag, sector, or area named on a controversy row. */
export interface RatingControversySpot {
  name: string;
  slug: string;
}

/**
 * A line whose author grade, rating, or first ascent disagrees with logged ascents.
 */
export class RatingControversy {
  id: string;
  name: string;
  slug: string;
  type: LineType;
  gradeScale: string;
  authorGradeValue: number;
  userGradeValue: number;
  authorRating: number | null;
  userRating: number | null;
  ascentCount: number;
  gradeDiffers: boolean;
  ratingDiffers: boolean;
  faLogs: ControversyFaLog[];
  authorFaDate: Date | null;
  authorFaYear: number | null;
  authorFaName: string | null;
  earliestFaDate: Date | null;
  earliestFaYear: number | null;
  crag: RatingControversySpot;
  sector: RatingControversySpot;
  area: RatingControversySpot;
  routerLink: string;

  public static deserialize(payload: any): RatingControversy {
    const line = new RatingControversy();
    line.id = payload.id;
    line.name = payload.name;
    line.slug = payload.slug;
    line.type = payload.type;
    line.gradeScale = payload.gradeScale;
    line.authorGradeValue = payload.authorGradeValue;
    line.userGradeValue = payload.userGradeValue;
    line.authorRating = payload.authorRating ?? null;
    line.userRating = payload.userRating ?? null;
    line.ascentCount = payload.ascentCount;
    line.gradeDiffers = payload.gradeDiffers;
    line.ratingDiffers = payload.ratingDiffers;
    line.faLogs = (payload.faLogs ?? []).map(ControversyFaLog.deserialize);
    line.authorFaDate = payload.authorFaDate
      ? parseLocalCalendarDate(payload.authorFaDate)
      : null;
    line.authorFaYear = payload.authorFaYear ?? null;
    line.authorFaName = payload.authorFaName ?? null;
    line.earliestFaDate = payload.earliestFaDate
      ? parseLocalCalendarDate(payload.earliestFaDate)
      : null;
    line.earliestFaYear = payload.earliestFaYear ?? null;
    line.crag = payload.crag;
    line.sector = payload.sector;
    line.area = payload.area;
    line.routerLink = `/topo/${payload.crag.slug}/${payload.sector.slug}/${payload.area.slug}/${payload.slug}`;
    return line;
  }
}

/** One logged first ascent on a line that has more than one. */
export class ControversyFaLog {
  id: string;
  slug: string;
  fullname: string;
  routerLink: string;
  year: number | null;
  date: Date | null;

  public static deserialize(payload: any): ControversyFaLog {
    const log = new ControversyFaLog();
    const firstname = payload.firstname ?? '';
    const lastname = payload.lastname ?? '';
    log.id = payload.id;
    log.slug = payload.slug;
    log.fullname = `${firstname} ${lastname}`.trim();
    log.routerLink = `/users/${payload.slug}`;
    log.year = payload.year ?? null;
    log.date = payload.date ? parseLocalCalendarDate(payload.date) : null;
    return log;
  }
}

export type ControversyKind = 'grade' | 'rating' | 'fa' | 'fa-date';

export class RatingControversyPage {
  items: RatingControversy[];
  hasNext: boolean;
  kind: ControversyKind | null;
  compareGrades: boolean;
  compareRatings: boolean;
  compareFa: boolean;

  public static deserialize(payload: any): RatingControversyPage {
    const page = new RatingControversyPage();
    page.items = (payload?.items ?? []).map(RatingControversy.deserialize);
    page.hasNext = !!payload?.hasNext;
    page.kind = controversyKind(payload?.kind);
    page.compareGrades = !!payload?.compareGrades;
    page.compareRatings = !!payload?.compareRatings;
    page.compareFa = !!payload?.compareFa;
    return page;
  }
}

function controversyKind(
  value: string | null | undefined,
): ControversyKind | null {
  return value === 'grade' ||
    value === 'rating' ||
    value === 'fa' ||
    value === 'fa-date'
    ? value
    : null;
}
