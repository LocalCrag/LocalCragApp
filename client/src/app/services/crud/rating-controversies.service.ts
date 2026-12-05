import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  ControversyFaLog,
  ControversyKind,
  RatingControversy,
  RatingControversyPage,
} from '../../models/rating-controversy';
import { httpGetOptions } from '../../utility/http/query-params';
import { parseLocalCalendarDate } from '../../utility/local-calendar-date';
import { ApiService } from '../core/api.service';

@Injectable({
  providedIn: 'root',
})
export class RatingControversiesService {
  private http = inject(HttpClient);
  private api = inject(ApiService);

  list(
    page: number,
    perPage: number,
    kind: ControversyKind | null,
    minAscents: number,
  ): Observable<RatingControversyPage> {
    return this.http
      .get<RatingControversyPage>(
        this.api.ratingControversies.list(),
        httpGetOptions({ page, per_page: perPage, kind, minAscents }),
      )
      .pipe(map((payload) => deserializePage(payload)));
  }

  dismiss(
    lineId: string,
    kind: ControversyKind,
  ): Observable<{ dismissed: boolean }> {
    return this.http.post<{ dismissed: boolean }>(
      this.api.ratingControversies.dismiss(lineId),
      { kind },
    );
  }

  reset(confirmation: string): Observable<{ restarted: boolean }> {
    return this.http.post<{ restarted: boolean }>(
      this.api.ratingControversies.reset(),
      { confirmation },
    );
  }
}

function deserializePage(
  payload: RatingControversyPage,
): RatingControversyPage {
  return {
    items: (payload?.items ?? []).map(deserializeItem),
    hasNext: !!payload?.hasNext,
    kind: controversyKind(payload?.kind),
    compareGrades: !!payload?.compareGrades,
    compareRatings: !!payload?.compareRatings,
    compareFa: !!payload?.compareFa,
  };
}

function controversyKind(
  value: string | null | undefined,
): ControversyKind | null {
  return value === 'grade' || value === 'rating' || value === 'fa'
    ? value
    : null;
}

interface ControversyFaLogPayload {
  id: string;
  slug: string;
  firstname?: string | null;
  lastname?: string | null;
  year?: number | null;
  date?: string | null;
}

function deserializeItem(raw: RatingControversy): RatingControversy {
  const crag = raw.crag;
  const sector = raw.sector;
  const area = raw.area;
  const logs = (raw.faLogs ?? []) as unknown as ControversyFaLogPayload[];
  return {
    ...raw,
    authorRating: raw.authorRating ?? null,
    userRating: raw.userRating ?? null,
    faLogs: logs.map(deserializeFaLog),
    routerLink: `/topo/${crag.slug}/${sector.slug}/${area.slug}/${raw.slug}`,
  };
}

function deserializeFaLog(raw: ControversyFaLogPayload): ControversyFaLog {
  const firstname = raw.firstname ?? '';
  const lastname = raw.lastname ?? '';
  return {
    id: raw.id,
    slug: raw.slug,
    fullname: `${firstname} ${lastname}`.trim(),
    routerLink: `/users/${raw.slug}`,
    year: raw.year ?? null,
    date: raw.date ? parseLocalCalendarDate(raw.date) : null,
  };
}
