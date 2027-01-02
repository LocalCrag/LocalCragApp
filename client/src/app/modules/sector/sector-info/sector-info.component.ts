import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Sector } from '../../../models/sector';
import { SectorsService } from '../../../services/crud/sectors.service';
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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-sector-info',
  templateUrl: './sector-info.component.html',
  styleUrls: ['./sector-info.component.scss'],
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
export class SectorInfoComponent implements OnInit {
  public gradeDiagramsSuppressed = false;
  public readonly sector = signal<Sector | null>(null);
  /** The sector request failed, so there is nothing to show yet. */
  public readonly loadFailed = signal(false);
  public fetchSectorGrades: Observable<GradeDistribution>;
  public readonly sectorCoordinates = signal<Coordinates | null>(null);

  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private sectorsService = inject(SectorsService);

  ngOnInit() {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        const sectorSlug = this.route.snapshot.paramMap.get('sector-slug');
        this.loadSector();
        this.fetchSectorGrades =
          this.sectorsService.getSectorGrades(sectorSlug);
      });
  }

  /** Loads the sector of the route. Also the retry after a failed load. */
  loadSector() {
    const sectorSlug = this.route.snapshot.paramMap.get('sector-slug');
    this.sector.set(null);
    this.sectorCoordinates.set(null);
    this.loadFailed.set(false);
    this.sectorsService
      .getSector(sectorSlug)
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
        sector.mapMarkers.map((marker) => {
          if (marker.type === MapMarkerType.SECTOR) {
            this.sectorCoordinates.set(marker.coordinates);
          }
        });
      });
  }
}
