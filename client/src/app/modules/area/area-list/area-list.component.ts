import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { LoadingState } from '../../../enums/loading-state';
import { EMPTY, forkJoin, Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { select, Store } from '@ngrx/store';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import { Area } from '../../../models/area';
import { AreasService } from '../../../services/crud/areas.service';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { OrderItemsComponent } from '../../shared/components/order-items/order-items.component';
import {
  buildTopoListOrderDirectionOptions,
  buildTopoListOrderOptions,
  topoListSortFieldAndOrder,
  TopoListSortSelectOption,
} from '../../../utility/topo-list-sort';
import { FormsModule } from '@angular/forms';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { NgClass } from '@angular/common';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { TopoDataviewSkeletonComponent } from '../../shared/components/topo-dataview-skeleton/topo-dataview-skeleton.component';
import { ArchiveButtonComponent } from '../../archive/archive-button/archive-button.component';
import { AscentCountComponent } from '../../ascent/ascent-count/ascent-count.component';
import { ClosedSpotTagComponent } from '../../shared/components/closed-spot-tag/closed-spot-tag.component';
import { SecretSpotTagComponent } from '../../shared/components/secret-spot-tag/secret-spot-tag.component';
import { CondiScoreChipComponent } from '../../shared/components/condi-score-chip/condi-score-chip.component';
import { OutdoorModeDirective } from '../../shared/directives/outdoor-mode.directive';
import { LeveledGradeDistributionComponent } from '../../shared/components/leveled-grade-distribution/leveled-grade-distribution.component';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowUpDown, lucideInfo, lucidePlus } from '@ng-icons/lucide';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';

/**
 * Component that lists all areas in a sector.
 */
@Component({
  selector: 'lc-area-list',
  templateUrl: './area-list.component.html',
  styleUrls: ['./area-list.component.scss'],
  providers: [provideIcons({ lucideArrowUpDown, lucideInfo, lucidePlus })],
  imports: [
    TranslocoDirective,
    FormsModule,
    RouterLink,
    HasPermissionDirective,
    TopoDataviewSkeletonComponent,
    LoadErrorComponent,
    NgClass,
    ArchiveButtonComponent,
    AscentCountComponent,
    ClosedSpotTagComponent,
    SecretSpotTagComponent,
    CondiScoreChipComponent,
    OutdoorModeDirective,
    LeveledGradeDistributionComponent,
    SanitizeHtmlPipe,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    ...HlmSelectImports,
    NgIcon,
  ],
})
export class AreaListComponent implements OnInit {
  public areasService = inject(AreasService);

  public readonly areas = signal<Area[] | null>(null);
  public readonly loading = signal(LoadingState.LOADING);
  /** The first request for the list failed, so there is nothing to show yet. */
  public readonly loadFailed = signal(false);
  public loadingStates = LoadingState;
  public orderOptions: TopoListSortSelectOption[];
  public orderKey: TopoListSortSelectOption;
  public orderDirectionOptions: TopoListSortSelectOption[];
  public orderDirectionKey: TopoListSortSelectOption;
  public sortOrder: number;
  public sortField: string;
  public isMobile$: Observable<boolean>;
  public readonly cragSlug = signal<string | null>(null);
  public readonly sectorSlug = signal<string | null>(null);
  public ref: BrnDialogRef | undefined;

  private destroyRef = inject(DestroyRef);
  private store = inject(Store);
  private dialogService = inject(HlmDialogService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private translocoService = inject(TranslocoService);

  /**
   * Loads the areas on initialization.
   */
  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.cragSlug.set(
          this.route.parent.parent.snapshot.paramMap.get('crag-slug'),
        );
        this.sectorSlug.set(
          this.route.parent.parent.snapshot.paramMap.get('sector-slug'),
        );
        this.refreshData();
      });
    this.isMobile$ = this.store.pipe(select(selectIsMobile));
  }

  /**
   * Loads new data.
   */
  refreshData() {
    const sectorSlug = this.sectorSlug();
    if (!sectorSlug) {
      return;
    }
    this.loadFailed.set(false);
    forkJoin([this.areasService.getAreas(sectorSlug)])
      .pipe(
        // The parent sector is gone or a hidden secret spot: an expected answer, so
        // it opens the not-found page instead of an unhandled error.
        catchError((e) => {
          if (e.status === 404) {
            this.router.navigate(['/not-found']);
            return EMPTY;
          }
          // A failed refresh keeps the list that is already shown.
          if (this.areas() === null) {
            this.loadFailed.set(true);
          }
          // An ended session is handled by the auth flow, so it is not
          // passed on as an unhandled error.
          if (e.status === 401) {
            return EMPTY;
          }
          return throwError(() => e);
        }),
      )
      .subscribe(([areas]) => {
        this.areas.set(areas);
        this.loading.set(LoadingState.DEFAULT);
        this.initSortControls();
      });
  }

  onSortControlsChange() {
    this.applySort();
  }

  /**
   * Opens the reordering dialog for the areas.
   */
  reorderAreas() {
    this.ref = this.dialogService.open(OrderItemsComponent, {
      title: this.translocoService.translate(marker('reorderAreasDialogTitle')),
      contentClass: 'sm:max-w-lg',
      context: {
        items: [...(this.areas() ?? [])].sort(
          (left, right) => (left.orderIndex ?? 0) - (right.orderIndex ?? 0),
        ),
        itemsName: this.translocoService.translate(
          marker('reorderAreasDialogItemsName'),
        ),
        callback: this.areasService.updateAreaOrder.bind(this.areasService),
        slugParameter: this.sectorSlug() ?? '',
      },
    });
    this.ref.closed$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.refreshData();
    });
  }

  private initSortControls() {
    this.orderOptions = buildTopoListOrderOptions(this.translocoService);
    this.orderDirectionOptions = buildTopoListOrderDirectionOptions(
      this.translocoService,
    );
    this.orderKey = this.orderOptions[0];
    this.orderDirectionKey = this.orderDirectionOptions[1];
    this.applySort();
  }

  private applySort() {
    if (!this.orderKey || !this.orderDirectionKey) {
      return;
    }
    const { sortField, sortOrder } = topoListSortFieldAndOrder(
      this.orderKey,
      this.orderDirectionKey,
    );
    this.sortField = sortField;
    this.sortOrder = sortOrder;
    const areas = this.areas();
    if (!areas) {
      return;
    }
    this.areas.set(
      [...areas].sort((left, right) => {
        const leftValue = left[sortField as keyof typeof left];
        const rightValue = right[sortField as keyof typeof right];
        const result =
          typeof leftValue === 'string' || typeof rightValue === 'string'
            ? String(leftValue ?? '').localeCompare(String(rightValue ?? ''))
            : (Number(leftValue) || 0) - (Number(rightValue) || 0);
        return result * sortOrder;
      }),
    );
  }
}
