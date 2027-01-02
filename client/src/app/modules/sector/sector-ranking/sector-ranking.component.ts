import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { Sector } from '../../../models/sector';
import { SectorsService } from '../../../services/crud/sectors.service';

import { RankingListComponent } from '../../ranking/ranking-list/ranking-list.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

@Component({
  selector: 'lc-sector-ranking',
  imports: [RankingListComponent, LoadErrorComponent],
  templateUrl: './sector-ranking.component.html',
  styleUrl: './sector-ranking.component.scss',
})
export class SectorRankingComponent implements OnInit {
  public readonly sector = signal<Sector | null>(null);
  /** The sector request failed, so there is nothing to show yet. */
  public readonly loadFailed = signal(false);

  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private sectorsService = inject(SectorsService);
  private sectorSlug: string;

  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.sectorSlug = params.get('sector-slug');
        this.loadSector();
      });
  }

  /** Loads the sector of the route. Also the retry after a failed load. */
  loadSector() {
    this.sector.set(null);
    this.loadFailed.set(false);
    this.sectorsService
      .getSector(this.sectorSlug)
      .pipe(
        // A deleted sector, a stale link or a hidden secret sector is an expected
        // answer, so it opens the not-found page instead of an unhandled error.
        catchError((e) => {
          if (e.status === 404) {
            this.router.navigate(['/not-found']);
            return EMPTY;
          }
          this.loadFailed.set(true);
          // An ended session is handled by the auth flow, so it is not
          // passed on as an unhandled error.
          if (e.status === 401) {
            return EMPTY;
          }
          return throwError(() => e);
        }),
      )
      .subscribe((sector) => {
        this.sector.set(sector);
      });
  }
}
