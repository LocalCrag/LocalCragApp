import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { Sector } from '../../../models/sector';
import { SectorsService } from '../../../services/crud/sectors.service';

import { RankingListComponent } from '../../ranking/ranking-list/ranking-list.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

@Component({
  selector: 'lc-sector-ranking',
  imports: [RankingListComponent],
  templateUrl: './sector-ranking.component.html',
  styleUrl: './sector-ranking.component.scss',
})
export class SectorRankingComponent implements OnInit {
  public readonly sector = signal<Sector | null>(null);

  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private sectorsService = inject(SectorsService);

  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.sector.set(null);
        const sectorSlug = params.get('sector-slug');
        this.sectorsService
          .getSector(sectorSlug)
          .pipe(
            // A deleted sector, a stale link or a hidden secret sector is an expected
            // answer, so it opens the not-found page instead of an unhandled error.
            catchError((e) => {
              if (e.status === 404 || e.status === 401) {
                this.router.navigate(['/not-found']);
                return EMPTY;
              }
              return throwError(() => e);
            }),
          )
          .subscribe((sector) => {
            this.sector.set(sector);
          });
      });
  }
}
