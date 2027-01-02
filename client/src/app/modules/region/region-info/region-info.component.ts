import { Component, OnInit, inject, signal } from '@angular/core';
import { GradeDistributionBarChartComponent } from '../../shared/components/grade-distribution-bar-chart/grade-distribution-bar-chart.component';
import { EMPTY, Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { Region } from '../../../models/region';
import { RegionService } from '../../../services/crud/region.service';
import { TranslocoDirective } from '@jsverse/transloco';
import { MapComponent } from '../../maps/map/map.component';
import { GradeDistribution } from '../../../models/scale';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

/**
 * Component that shows information about a region.
 */
@Component({
  selector: 'lc-region-info',
  imports: [
    GradeDistributionBarChartComponent,
    TranslocoDirective,
    MapComponent,
    SanitizeHtmlPipe,
    HlmSkeleton,
    LoadErrorComponent,
  ],
  templateUrl: './region-info.component.html',
  styleUrl: './region-info.component.scss',
})
export class RegionInfoComponent implements OnInit {
  public gradeDiagramsSuppressed = false;
  public readonly region = signal<Region | null>(null);
  /** The region request failed, so there is nothing to show yet. */
  public readonly loadFailed = signal(false);
  public fetchRegionGrades: Observable<GradeDistribution>;

  private regionsService = inject(RegionService);

  ngOnInit() {
    this.loadRegion();
    this.fetchRegionGrades = this.regionsService.getRegionGrades();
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
      });
  }
}
