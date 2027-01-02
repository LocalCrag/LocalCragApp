import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Area } from '../../../models/area';
import { AreasService } from '../../../services/crud/areas.service';
import { EMPTY, Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { MapMarkerType } from '../../../enums/map-marker-type';
import { Coordinates } from '../../../interfaces/coordinates.interface';
import { GradeDistribution } from '../../../models/scale';
import { TranslocoDirective } from '@jsverse/transloco';
import { UpcomingClosureAlertComponent } from '../../shared/components/upcoming-closure-alert/upcoming-closure-alert.component';
import { GradeDistributionBarChartComponent } from '../../shared/components/grade-distribution-bar-chart/grade-distribution-bar-chart.component';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { CoordinatesButtonComponent } from '../../shared/components/coordinates-button/coordinates-button.component';
import { MapComponent } from '../../maps/map/map.component';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-area-info',
  templateUrl: './area-info.component.html',
  styleUrls: ['./area-info.component.scss'],
  imports: [
    TranslocoDirective,
    UpcomingClosureAlertComponent,
    GradeDistributionBarChartComponent,
    SanitizeHtmlPipe,
    CoordinatesButtonComponent,
    MapComponent,
    HlmSkeleton,
    LoadErrorComponent,
  ],
})
export class AreaInfoComponent implements OnInit {
  public gradeDiagramsSuppressed = false;
  public readonly area = signal<Area | null>(null);
  /** The area request failed, so there is nothing to show yet. */
  public readonly loadFailed = signal(false);
  public fetchAreaGrades: Observable<GradeDistribution>;
  public readonly areaCoordinates = signal<Coordinates | null>(null);

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private areasService = inject(AreasService);

  ngOnInit() {
    const areaSlug = this.route.snapshot.paramMap.get('area-slug');
    this.loadArea();
    this.fetchAreaGrades = this.areasService.getAreaGrades(areaSlug);
  }

  /** Loads the area of the route. Also the retry after a failed load. */
  loadArea() {
    const areaSlug = this.route.snapshot.paramMap.get('area-slug');
    this.loadFailed.set(false);
    this.areasService
      .getArea(areaSlug)
      .pipe(
        // A deleted area, a stale link or a hidden secret area is an expected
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
      .subscribe((area) => {
        this.area.set(area);
        area.mapMarkers.map((marker) => {
          if (marker.type === MapMarkerType.AREA) {
            this.areaCoordinates.set(marker.coordinates);
          }
        });
      });
  }
}
