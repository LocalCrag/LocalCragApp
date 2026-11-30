import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Area } from '../../../models/area';
import { AreasService } from '../../../services/crud/areas.service';
import { Observable } from 'rxjs';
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
  ],
})
export class AreaInfoComponent implements OnInit {
  public gradeDiagramsSuppressed = false;
  public readonly area = signal<Area | null>(null);
  public fetchAreaGrades: Observable<GradeDistribution>;
  public readonly areaCoordinates = signal<Coordinates | null>(null);

  private route = inject(ActivatedRoute);
  private areasService = inject(AreasService);

  ngOnInit() {
    const areaSlug = this.route.snapshot.paramMap.get('area-slug');
    this.areasService.getArea(areaSlug).subscribe((area) => {
      this.area.set(area);
      area.mapMarkers.map((marker) => {
        if (marker.type === MapMarkerType.AREA) {
          this.areaCoordinates.set(marker.coordinates);
        }
      });
    });
    this.fetchAreaGrades = this.areasService.getAreaGrades(areaSlug);
  }
}
