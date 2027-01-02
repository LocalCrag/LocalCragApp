import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AscentListComponent } from '../../ascent/ascent-list/ascent-list.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { TranslocoService } from '@jsverse/transloco';
import { ActivatedRoute, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { Title } from '@angular/platform-browser';
import { catchError, take } from 'rxjs/operators';
import { EMPTY, throwError } from 'rxjs';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { AreasService } from '../../../services/crud/areas.service';
import { Area } from '../../../models/area';

@Component({
  selector: 'lc-area-ascents',
  imports: [AscentListComponent, LoadErrorComponent],
  templateUrl: './area-ascents.component.html',
  styleUrl: './area-ascents.component.scss',
})
export class AreaAscentsComponent implements OnInit {
  public readonly area = signal<Area | null>(null);
  /** The area request failed, so there is nothing to show yet. */
  public readonly loadFailed = signal(false);

  private areasService = inject(AreasService);
  private translocoService = inject(TranslocoService);
  private router = inject(Router);
  private store = inject(Store);
  private title = inject(Title);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private areaSlug: string;

  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.areaSlug =
          this.route.parent.parent.snapshot.paramMap.get('area-slug');
        this.loadArea();
      });
  }

  /** Loads the area of the route. Also the retry after a failed load. */
  loadArea() {
    this.loadFailed.set(false);
    this.areasService
      .getArea(this.areaSlug)
      .pipe(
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
        this.store
          .select(selectInstanceName)
          .pipe(take(1))
          .subscribe((instanceName) => {
            this.title.setTitle(
              `${area.name} / ${this.translocoService.translate(marker('ascents'))} - ${instanceName}`,
            );
          });
      });
  }
}
