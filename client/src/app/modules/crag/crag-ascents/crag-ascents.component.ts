import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoService } from '@jsverse/transloco';
import { ActivatedRoute, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { Title } from '@angular/platform-browser';
import { catchError, take } from 'rxjs/operators';
import { EMPTY, throwError } from 'rxjs';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { CragsService } from '../../../services/crud/crags.service';
import { Crag } from '../../../models/crag';
import { AscentListComponent } from '../../ascent/ascent-list/ascent-list.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-crag-ascents',
  imports: [AscentListComponent, LoadErrorComponent],
  templateUrl: './crag-ascents.component.html',
  styleUrl: './crag-ascents.component.scss',
})
export class CragAscentsComponent implements OnInit {
  public readonly crag = signal<Crag | null>(null);
  /** The crag request failed, so there is nothing to show yet. */
  public readonly loadFailed = signal(false);

  private cragsService = inject(CragsService);
  private translocoService = inject(TranslocoService);
  private router = inject(Router);
  private store = inject(Store);
  private title = inject(Title);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private cragSlug: string;

  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.cragSlug =
          this.route.parent.parent.snapshot.paramMap.get('crag-slug');
        this.loadCrag();
      });
  }

  /** Loads the crag of the route. Also the retry after a failed load. */
  loadCrag() {
    this.loadFailed.set(false);
    this.cragsService
      .getCrag(this.cragSlug)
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
      .subscribe((crag) => {
        this.crag.set(crag);
        this.store
          .select(selectInstanceName)
          .pipe(take(1))
          .subscribe((instanceName) => {
            this.title.setTitle(
              `${crag.name} / ${this.translocoService.translate(marker('ascents'))} - ${instanceName}`,
            );
          });
      });
  }
}
