import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { Crag } from '../../../models/crag';
import { ActivatedRoute, Router } from '@angular/router';
import { CragsService } from '../../../services/crud/crags.service';

import { RankingListComponent } from '../../ranking/ranking-list/ranking-list.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

@Component({
  selector: 'lc-crag-ranking',
  imports: [RankingListComponent, LoadErrorComponent],
  templateUrl: './crag-ranking.component.html',
  styleUrl: './crag-ranking.component.scss',
})
export class CragRankingComponent implements OnInit {
  public readonly crag = signal<Crag | null>(null);
  /** The crag request failed, so there is nothing to show yet. */
  public readonly loadFailed = signal(false);

  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cragsService = inject(CragsService);
  private cragSlug: string;

  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.cragSlug = params.get('crag-slug');
        this.loadCrag();
      });
  }

  /** Loads the crag of the route. Also the retry after a failed load. */
  loadCrag() {
    this.crag.set(null);
    this.loadFailed.set(false);
    this.cragsService
      .getCrag(this.cragSlug)
      .pipe(
        // A deleted crag, a stale link or a hidden secret crag is an expected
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
      .subscribe((crag) => {
        this.crag.set(crag);
      });
  }
}
