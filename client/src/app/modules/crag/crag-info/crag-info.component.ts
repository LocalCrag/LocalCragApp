import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CragsService } from '../../../services/crud/crags.service';
import { Crag } from '../../../models/crag';
import { EMPTY, Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { GradeDistribution } from '../../../models/scale';
import { Coordinates } from '../../../interfaces/coordinates.interface';
import { MapMarkerType } from '../../../enums/map-marker-type';
import { Season } from '../../../models/season';
import { TranslocoDirective } from '@jsverse/transloco';
import { UpcomingClosureAlertComponent } from '../../shared/components/upcoming-closure-alert/upcoming-closure-alert.component';
import { GradeDistributionBarChartComponent } from '../../shared/components/grade-distribution-bar-chart/grade-distribution-bar-chart.component';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { CoordinatesButtonComponent } from '../../shared/components/coordinates-button/coordinates-button.component';
import { MapComponent } from '../../maps/map/map.component';
import { SeasonChartComponent } from '../../shared/components/season-chart/season-chart.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { OutdoorModeDirective } from '../../shared/directives/outdoor-mode.directive';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

/**
 * Component that shows information about a crag.
 */
@Component({
  selector: 'lc-crag-info',
  templateUrl: './crag-info.component.html',
  styleUrls: ['./crag-info.component.scss'],
  imports: [
    TranslocoDirective,
    UpcomingClosureAlertComponent,
    GradeDistributionBarChartComponent,
    SanitizeHtmlPipe,
    CoordinatesButtonComponent,
    MapComponent,
    SeasonChartComponent,
    OutdoorModeDirective,
    HlmSkeleton,
    LoadErrorComponent,
  ],
})
export class CragInfoComponent implements OnInit {
  public gradeDiagramsSuppressed = false;
  public readonly crag = signal<Crag | null>(null);
  /** The crag request failed, so there is nothing to show yet. */
  public readonly loadFailed = signal(false);
  public fetchCragGrades: Observable<GradeDistribution>;
  public readonly cragCoordinates = signal<Coordinates | null>(null);
  public readonly season = signal<Season | null>(null);

  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cragsService = inject(CragsService);
  private cragSlug: string;

  ngOnInit() {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.season.set(null);
        const cragSlug = params.get('crag-slug');
        this.cragSlug = cragSlug;
        this.loadCrag();
        this.fetchCragGrades = this.cragsService.getCragGrades(cragSlug);
        this.cragsService
          .getSeason(cragSlug)
          .pipe(
            // The crag request already opens the not-found page, or shows
            // that loading failed when the session has ended.
            catchError((e) => {
              if (e.status === 404 || e.status === 401) {
                return EMPTY;
              }
              return throwError(() => e);
            }),
          )
          .subscribe((season) => {
            this.season.set(season);
          });
      });
  }

  /** Loads the crag of the route. Also the retry after a failed load. */
  loadCrag() {
    this.crag.set(null);
    this.cragCoordinates.set(null);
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
        crag.mapMarkers.map((marker) => {
          if (marker.type === MapMarkerType.CRAG) {
            this.cragCoordinates.set(marker.coordinates);
          }
        });
      });
  }
}
