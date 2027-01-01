import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { finalize, map, share } from 'rxjs/operators';
import { ApiService } from '../core/api.service';
import { ClosureState } from '../../models/closure-state';

export type ClosedSpotType = 'crag' | 'sector' | 'area' | 'line';

/**
 * Loads materialized closure state for topo entities.
 */
@Injectable({
  providedIn: 'root',
})
export class ClosureStateService {
  private http = inject(HttpClient);
  private api = inject(ApiService);
  /**
   * Requests that are still running, so callers asking at the same time share one. Results are not kept: closures
   * change in the topo forms, through parents and on a schedule, and a kept result would be stale until a reload.
   */
  private pending = new Map<string, Observable<ClosureState>>();

  public getClosureState(
    spotType: ClosedSpotType,
    slug: string,
  ): Observable<ClosureState> {
    const key = `${spotType}:${slug}`;
    if (!this.pending.has(key)) {
      this.pending.set(
        key,
        this.fetchClosureState(spotType, slug).pipe(
          finalize(() => this.pending.delete(key)),
          share(),
        ),
      );
    }
    return this.pending.get(key)!;
  }

  public getCragClosureState(cragSlug: string): Observable<ClosureState> {
    return this.getClosureState('crag', cragSlug);
  }

  public getSectorClosureState(sectorSlug: string): Observable<ClosureState> {
    return this.getClosureState('sector', sectorSlug);
  }

  public getAreaClosureState(areaSlug: string): Observable<ClosureState> {
    return this.getClosureState('area', areaSlug);
  }

  public getLineClosureState(lineSlug: string): Observable<ClosureState> {
    return this.getClosureState('line', lineSlug);
  }

  private fetchClosureState(
    spotType: ClosedSpotType,
    slug: string,
  ): Observable<ClosureState> {
    const url = {
      crag: this.api.crags.getClosureState(slug),
      sector: this.api.sectors.getClosureState(slug),
      area: this.api.areas.getClosureState(slug),
      line: this.api.lines.getClosureState(slug),
    }[spotType];

    return this.http.get(url).pipe(map(ClosureState.deserialize));
  }
}
