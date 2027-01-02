import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { Store } from '@ngrx/store';
import { LcInfiniteScrollDirective } from '../../shared/directives/infinite-scroll.directive';
import { forkJoin, of } from 'rxjs';
import { map, switchMap, take } from 'rxjs/operators';
import { LoadingState } from '../../../enums/loading-state';
import {
  ControversyKind,
  RatingControversy,
} from '../../../models/rating-controversy';
import { selectAuthState } from '../../../ngrx/selectors/auth.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { TranslateSpecialGradesService } from '../../../services/core/translate-special-grades.service';
import { RatingControversiesService } from '../../../services/crud/rating-controversies.service';
import { ScalesService } from '../../../services/crud/scales.service';
import {
  appendNewPaginatedItems,
  beginPaginatedPageLoad,
  completePaginatedPageLoad,
  failPaginatedPageLoad,
  loadFirstPaginatedPage,
  PaginatedListView,
  rewindPaginatedListAfterRemoval,
} from '../../../utility/paginated-list';
import { TopoHierarchyBreadcrumbsComponent } from '../../shared/components/topo-hierarchy-breadcrumbs/topo-hierarchy-breadcrumbs.component';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import {
  lucideArrowRight,
  lucideCircleX,
  lucideInfo,
  lucideStar,
} from '@ng-icons/lucide';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

interface ControversyRow extends RatingControversy {
  authorGradeName: string;
  userGradeName: string;
}

@Component({
  providers: [
    provideIcons({ lucideArrowRight, lucideCircleX, lucideInfo, lucideStar }),
  ],
  selector: 'lc-rating-controversies-page',
  imports: [
    LoadingButtonComponent,
    DatePipe,
    NgTemplateOutlet,
    TranslocoDirective,
    RouterLink,
    FormsModule,
    LcInfiniteScrollDirective,
    TopoHierarchyBreadcrumbsComponent,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    ...HlmSelectImports,
    HlmInput,
    ...HlmToggleGroupImports,
    HlmSkeleton,
    NgIcon,
    LoadErrorComponent,
  ],
  templateUrl: './rating-controversies-page.component.html',
  styleUrl: './rating-controversies-page.component.scss',
})
export class RatingControversiesPageComponent
  implements OnInit, PaginatedListView
{
  readonly loadingStates = LoadingState;
  rows = signal<ControversyRow[]>([]);
  kind = signal<ControversyKind | null>(null);
  kindOptions: { label: string; value: ControversyKind }[] = [];
  readonly skeletonRows = [1, 2, 3, 4, 5, 6];
  readonly minAscentOptions = [1, 2, 3, 5, 10, 20, 50].map((value) => ({
    label: String(value),
    value,
  }));
  minAscents = 5;
  compareGrades = signal(false);
  compareRatings = signal(false);
  compareFa = signal(false);
  loaded = signal(false);
  failed = signal(false);
  canReset = signal(false);
  /** Banana-box target for the reset confirmation field. */
  resetConfirmation = '';
  resetFailed = signal(false);
  dismissingId = signal<string | null>(null);
  dismissFailedId = signal<string | null>(null);

  private readonly pageSize = 20;

  /** Written by the paginated-list helpers; the setters notify the template. */
  private readonly loadingState = signal<LoadingState>(LoadingState.DEFAULT);
  private readonly pageIndex = signal(0);
  private readonly morePages = signal(true);

  private controversiesService = inject(RatingControversiesService);
  private cdr = inject(ChangeDetectorRef);
  private store = inject(Store);
  private scalesService = inject(ScalesService);
  private translateGrades = inject(TranslateSpecialGradesService);
  private pageTitleService = inject(PageTitleService);
  private transloco = inject(TranslocoService);
  private destroyRef = inject(DestroyRef);

  get loading(): LoadingState {
    return this.loadingState();
  }
  set loading(value: LoadingState) {
    this.loadingState.set(value);
  }

  get currentPage(): number {
    return this.pageIndex();
  }
  set currentPage(value: number) {
    this.pageIndex.set(value);
  }

  get hasNextPage(): boolean {
    return this.morePages();
  }
  set hasNextPage(value: boolean) {
    this.morePages.set(value);
  }

  ngOnInit(): void {
    this.pageTitleService.setTitle(
      this.transloco.translate(marker('ratingControversies.title')),
    );
    this.store
      .select(selectAuthState)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((auth) => {
        this.canReset.set(!!(auth.user?.admin || auth.user?.superadmin));
      });
    this.loadFirstPage();
  }

  selectKind(kind: ControversyKind | ControversyKind[] | null): void {
    if (
      kind == null ||
      Array.isArray(kind) ||
      kind === this.kind() ||
      this.loading === LoadingState.LOADING
    ) {
      return;
    }
    this.kind.set(kind);
    this.loadFirstPage();
  }

  selectMinAscents(minAscents: number): void {
    if (
      minAscents === this.minAscents ||
      this.loading === LoadingState.LOADING
    ) {
      return;
    }
    this.minAscents = minAscents;
    this.loadFirstPage();
  }

  get loadingFirstPage(): boolean {
    return this.loading === LoadingState.LOADING && this.currentPage === 1;
  }

  get unavailable(): boolean {
    return (
      this.loaded() &&
      !this.failed() &&
      !this.compareGrades() &&
      !this.compareRatings() &&
      !this.compareFa()
    );
  }

  dismiss(row: ControversyRow): void {
    const kind = this.kind();
    if (!kind || this.dismissingId()) {
      return;
    }
    this.dismissingId.set(row.id);
    this.dismissFailedId.set(null);
    this.controversiesService
      .dismiss(row.id, kind)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.rows.set(this.rows().filter((item) => item.id !== row.id));
          rewindPaginatedListAfterRemoval(
            this,
            this.rows().length,
            this.pageSize,
          );
          this.dismissingId.set(null);
        },
        error: () => {
          this.dismissingId.set(null);
          this.dismissFailedId.set(row.id);
        },
      });
  }

  resetDismissals(): void {
    this.resetFailed.set(false);
    this.controversiesService
      .reset(this.resetConfirmation)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.resetConfirmation = '';
          this.cdr.markForCheck();
          this.loadFirstPage();
        },
        error: () => {
          this.resetFailed.set(true);
        },
      });
  }

  loadFirstPage(): void {
    loadFirstPaginatedPage(this, () => this.loadNextPage());
  }

  loadNextPage(): void {
    const page = beginPaginatedPageLoad(this, () => {
      this.rows.set([]);
    });
    if (page === null) {
      return;
    }
    this.failed.set(false);
    this.controversiesService
      .list(page, this.pageSize, this.kind(), this.minAscents)
      .pipe(
        switchMap((payload) => {
          const items$ =
            payload.kind === 'fa' || payload.kind === 'fa-date'
              ? of(payload.items)
              : this.withGradeNames(payload.items);
          return items$.pipe(map((items) => ({ ...payload, items })));
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (payload) => {
          this.compareGrades.set(payload.compareGrades);
          this.compareRatings.set(payload.compareRatings);
          this.compareFa.set(payload.compareFa);
          this.syncKindOptions();
          this.kind.set(payload.kind);
          this.rows.set(
            appendNewPaginatedItems(
              this.rows(),
              payload.items as ControversyRow[],
            ),
          );
          this.loaded.set(true);
          completePaginatedPageLoad(this, payload.hasNext);
        },
        error: () => {
          failPaginatedPageLoad(this);
          // `loaded` stays as it is: after a failed first load nothing is
          // known yet, so a retry shows the skeleton and not "unavailable".
          this.failed.set(true);
        },
      });
  }

  private syncKindOptions(): void {
    const options: { label: string; value: ControversyKind }[] = [];
    if (this.compareGrades()) {
      options.push({
        label: this.transloco.translate(marker('ratingControversies.grade')),
        value: 'grade',
      });
    }
    if (this.compareRatings()) {
      options.push({
        label: this.transloco.translate(marker('ratingControversies.rating')),
        value: 'rating',
      });
    }
    if (this.compareFa()) {
      options.push({
        label: this.transloco.translate(marker('ratingControversies.fa')),
        value: 'fa',
      });
      options.push({
        label: this.transloco.translate(marker('ratingControversies.faDate')),
        value: 'fa-date',
      });
    }
    this.kindOptions = options;
  }

  private withGradeNames(items: RatingControversy[]) {
    if (!items.length) {
      return of(items);
    }
    const scales = new Map<
      string,
      { type: RatingControversy['type']; name: string }
    >();
    for (const item of items) {
      scales.set(`${item.type}:${item.gradeScale}`, {
        type: item.type,
        name: item.gradeScale,
      });
    }
    return forkJoin(
      [...scales.entries()].map(([key, scale]) =>
        this.scalesService
          .gradeNameByValueMap(scale.type, scale.name)
          .pipe(map((names) => ({ key, names }))),
      ),
    ).pipe(
      map((results) => {
        const namesByScale = new Map(
          results.map((result) => [result.key, result.names]),
        );
        return items.map((item) => {
          const names =
            namesByScale.get(`${item.type}:${item.gradeScale}`) ?? {};
          return {
            ...item,
            authorGradeName: this.gradeLabel(names, item.authorGradeValue),
            userGradeName: this.gradeLabel(names, item.userGradeValue),
          };
        });
      }),
    );
  }

  private gradeLabel(names: Record<number, string>, value: number): string {
    const name = names[value];
    if (!name) {
      return String(value);
    }
    return this.translateGrades.translate(name);
  }
}
