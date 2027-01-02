import { Component, OnInit, inject, signal } from '@angular/core';
import { Region } from '../../../models/region';
import { RegionService } from '../../../services/crud/region.service';
import { ActivatedRoute, Router } from '@angular/router';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { RulesViewMetaComponent } from '../../shared/components/rules-view-meta/rules-view-meta.component';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { EMPTY, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

/**
 * Component that displays region rules.
 */
@Component({
  selector: 'lc-region-rules',
  imports: [
    SanitizeHtmlPipe,
    RulesViewMetaComponent,
    HlmSkeleton,
    LoadErrorComponent,
  ],
  templateUrl: './region-rules.component.html',
  styleUrl: './region-rules.component.scss',
})
export class RegionRulesComponent implements OnInit {
  public readonly region = signal<Region | null>(null);
  /** The region request failed, so there is nothing to show yet. */
  public readonly loadFailed = signal(false);

  private regionsService = inject(RegionService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  ngOnInit() {
    this.loadRegion();
  }

  /** Loads the region. Also the retry after a failed load. */
  loadRegion() {
    this.region.set(null);
    this.loadFailed.set(false);
    this.regionsService
      .getRegion()
      .pipe(
        catchError((e) => {
          this.loadFailed.set(true);
          // An ended session is handled by the auth flow, so it is not
          // passed on as an unhandled error.
          if (e.status === 401) {
            return EMPTY;
          }
          return throwError(() => e);
        }),
      )
      .subscribe((region) => {
        this.region.set(region);
        if (!region.rules) {
          this.router.navigate(['../'], { relativeTo: this.route });
        }
      });
  }
}
