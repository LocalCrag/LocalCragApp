import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  ControversyKind,
  RatingControversyPage,
} from '../../models/rating-controversy';
import { httpGetOptions } from '../../utility/http/query-params';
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
      .get(
        this.api.ratingControversies.list(),
        httpGetOptions({ page, per_page: perPage, kind, minAscents }),
      )
      .pipe(map((payload) => RatingControversyPage.deserialize(payload)));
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
