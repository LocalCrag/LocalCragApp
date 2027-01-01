import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { Crag } from '../../../models/crag';
import { ActivatedRoute, Router } from '@angular/router';
import { CragsService } from '../../../services/crud/crags.service';

import { RankingListComponent } from '../../ranking/ranking-list/ranking-list.component';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

@Component({
  selector: 'lc-crag-ranking',
  imports: [RankingListComponent],
  templateUrl: './crag-ranking.component.html',
  styleUrl: './crag-ranking.component.scss',
})
export class CragRankingComponent implements OnInit {
  public readonly crag = signal<Crag | null>(null);

  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cragsService = inject(CragsService);

  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.crag.set(null);
        const cragSlug = params.get('crag-slug');
        this.cragsService
          .getCrag(cragSlug)
          .pipe(
            // A deleted crag, a stale link or a hidden secret crag is an expected
            // answer, so it opens the not-found page instead of an unhandled error.
            catchError((e) => {
              if (e.status === 404 || e.status === 401) {
                this.router.navigate(['/not-found']);
                return EMPTY;
              }
              return throwError(() => e);
            }),
          )
          .subscribe((crag) => {
            this.crag.set(crag);
          });
      });
  }
}
