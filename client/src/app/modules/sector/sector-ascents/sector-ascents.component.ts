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
import { Sector } from '../../../models/sector';
import { SectorsService } from '../../../services/crud/sectors.service';

@Component({
  selector: 'lc-sector-ascents',
  imports: [AscentListComponent, LoadErrorComponent],
  templateUrl: './sector-ascents.component.html',
  styleUrl: './sector-ascents.component.scss',
})
export class SectorAscentsComponent implements OnInit {
  public readonly sector = signal<Sector | null>(null);
  /** The sector request failed, so there is nothing to show yet. */
  public readonly loadFailed = signal(false);

  private sectorsService = inject(SectorsService);
  private translocoService = inject(TranslocoService);
  private router = inject(Router);
  private store = inject(Store);
  private title = inject(Title);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private sectorSlug: string;

  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.sectorSlug =
          this.route.parent.parent.snapshot.paramMap.get('sector-slug');
        this.loadSector();
      });
  }

  /** Loads the sector of the route. Also the retry after a failed load. */
  loadSector() {
    this.loadFailed.set(false);
    this.sectorsService
      .getSector(this.sectorSlug)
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
      .subscribe((sector) => {
        this.sector.set(sector);
        this.store
          .select(selectInstanceName)
          .pipe(take(1))
          .subscribe((instanceName) => {
            this.title.setTitle(
              `${sector.name} / ${this.translocoService.translate(marker('ascents'))} - ${instanceName}`,
            );
          });
      });
  }
}
