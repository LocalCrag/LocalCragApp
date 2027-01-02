import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { Crag } from '../../../models/crag';
import { ActivatedRoute, Router } from '@angular/router';
import { CragsService } from '../../../services/crud/crags.service';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { RulesViewMetaComponent } from '../../shared/components/rules-view-meta/rules-view-meta.component';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

/**
 * Component that shows the rules of a crag.
 */
@Component({
  selector: 'lc-crag-rules',
  imports: [
    SanitizeHtmlPipe,
    RulesViewMetaComponent,
    HlmSkeleton,
    LoadErrorComponent,
  ],
  templateUrl: './crag-rules.component.html',
  styleUrl: './crag-rules.component.scss',
})
export class CragRulesComponent implements OnInit {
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
        if (!crag.rules) {
          this.router.navigate(['../'], { relativeTo: this.route });
        }
      });
  }
}
