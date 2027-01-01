import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { LinesService } from '../../../services/crud/lines.service';
import { select, Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';
import { TicksService } from '../../../services/crud/ticks.service';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AscentCountComponent } from '../../ascent/ascent-count/ascent-count.component';
import { CommentCountComponent } from '../../comments/comment-count/comment-count.component';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { NgClass } from '@angular/common';
import { SecretSpotTagComponent } from '../../shared/components/secret-spot-tag/secret-spot-tag.component';
import { DraftTagComponent } from '../../shared/components/draft-tag/draft-tag.component';
import { TickButtonComponent } from '../../ascent/tick-button/tick-button.component';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import { forkJoin, Observable, of } from 'rxjs';
import { Line } from '../../../models/line';
import { LoadingState } from '../../../enums/loading-state';
import {
  beginPaginatedPageLoad,
  completePaginatedPageLoad,
  failPaginatedPageLoad,
  loadFirstPaginatedPage,
  PaginatedListView,
} from '../../../utility/paginated-list';
import { keepSelectedOption } from '../../../utility/select-option';
import { FormsModule } from '@angular/forms';
import { GradeRangeSliderComponent } from '../../shared/components/grade-range-slider/grade-range-slider.component';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { map, mergeMap, take } from 'rxjs/operators';
import { reloadAfterAscent } from '../../../ngrx/actions/ascent.actions';
import { scaleChoiceLabel } from '../../../utility/grade/scale-choice-label';
import { TodoButtonComponent } from '../../todo/todo-button/todo-button.component';
import { IsTodoService } from '../../../services/crud/is-todo.service';
import { todoAdded } from '../../../ngrx/actions/todo.actions';
import { ClosedSpotTagComponent } from '../../shared/components/closed-spot-tag/closed-spot-tag.component';
import { ArchiveButtonComponent } from '../../archive/archive-button/archive-button.component';
import { GymModeDirective } from '../../shared/directives/gym-mode.directive';
import { ScalesService } from '../../../services/crud/scales.service';
import { LineType } from '../../../enums/line-type';
import { AreasService } from '../../../services/crud/areas.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { CragsService } from '../../../services/crud/crags.service';
import { RegionService } from '../../../services/crud/region.service';
import { GradeDistribution } from '../../../models/scale';
import { LcInfiniteScrollDirective } from '../../shared/directives/infinite-scroll.directive';
import { LineListSkeletonComponent } from '../line-list-skeleton/line-list-skeleton.component';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { LineBoolPropListComponent } from '../line-bool-prop-list/line-bool-prop-list.component';
import { LineGradePipe } from '../../shared/pipes/line-grade.pipe';
import { TopoImageViewerComponent } from '../../shared/components/topo-image/topo-image-viewer.component';
import { TopoHierarchyBreadcrumbsComponent } from '../../shared/components/topo-hierarchy-breadcrumbs/topo-hierarchy-breadcrumbs.component';
import {
  selectGymMode,
  selectInstanceSettingsState,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { selectIsLoggedIn } from '../../../ngrx/selectors/auth.selectors';
import { distinctUntilChanged, skip } from 'rxjs/operators';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { LanguageService } from '../../../services/core/language.service';
import {
  LineAdvancedFiltersDialogComponent,
  type LineAdvancedFiltersDialogData,
} from '../line-advanced-filters-dialog/line-advanced-filters-dialog.component';
import {
  advancedLineListFiltersActive,
  defaultLineListAdvancedFilters,
  defaultLineListScaleKey,
  lineListSliderScale,
  omitGymHiddenLineFilters,
  omitLoggedInOnlyLineFilters,
  LineListAdvancedFilters,
  LineListFiltersDialogResult,
  LineListFiltersPersisted,
  LineListScaleSelectItem,
  sanitizeLineListAdvancedFilters,
  SelectOption,
} from '../line-list-filters/line-list-filter.logic';
import { appendLineListQueryParams } from '../line-list-filters/line-list-api-query';
import { ApiQueryParams } from '../../../utility/http/query-params';
import {
  loadLineListFilters,
  saveLineListFilters,
} from '../line-list-filters/line-list-filters.storage';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideEye,
  lucideEyeOff,
  lucideFilter,
  lucideInfo,
  lucidePlus,
  lucideStar,
  lucideVideo,
} from '@ng-icons/lucide';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';

@Component({
  selector: 'lc-line-list',
  imports: [
    LoadingButtonComponent,
    LoadErrorComponent,
    AscentCountComponent,
    CommentCountComponent,
    HasPermissionDirective,
    RouterLink,
    SecretSpotTagComponent,
    DraftTagComponent,
    TickButtonComponent,
    TranslocoDirective,
    NgClass,
    FormsModule,
    GradeRangeSliderComponent,
    TodoButtonComponent,
    ClosedSpotTagComponent,
    ArchiveButtonComponent,
    GymModeDirective,
    LcInfiniteScrollDirective,
    LineListSkeletonComponent,
    SanitizeHtmlPipe,
    LineBoolPropListComponent,
    LineGradePipe,
    TopoImageViewerComponent,
    TopoHierarchyBreadcrumbsComponent,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    ...HlmSelectImports,
    NgIcon,
  ],
  providers: [
    provideIcons({
      lucideEye,
      lucideEyeOff,
      lucideFilter,
      lucideInfo,
      lucidePlus,
      lucideStar,
      lucideVideo,
    }),
  ],
  templateUrl: './line-list.component.html',
  styleUrl: './line-list.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class LineListComponent implements OnInit, PaginatedListView {
  public loadingStates = LoadingState;
  /** Written by the paginated-list helpers; the setters notify the template. */
  private readonly loadingState = signal<LoadingState>(
    LoadingState.INITIAL_LOADING,
  );
  private readonly pageIndex = signal(0);
  private readonly morePages = signal(true);
  private readonly firstPageError = signal(false);
  public readonly lines = signal<Line[] | undefined>(undefined);
  public isMobile$: Observable<boolean>;
  public cragSlug: string;
  public sectorSlug: string;
  public areaSlug: string;
  public readonly ticks = signal<Set<string>>(new Set());
  public readonly isTodo = signal<Set<string>>(new Set());
  public readonly gymMode = toSignal(inject(Store).select(selectGymMode), {
    initialValue: false,
  });
  /** The "climbed by me" filter is only offered and applied when logged in. */
  public readonly loggedIn = toSignal(inject(Store).select(selectIsLoggedIn), {
    initialValue: false,
  });
  public readonly displayUserRating = toSignal(
    inject(Store)
      .select(selectInstanceSettingsState)
      .pipe(map((instanceSettings) => instanceSettings.displayUserRatings)),
  );

  public readonly availableScales = signal<LineListScaleSelectItem[]>([]);
  public scaleKey: LineListScaleSelectItem;

  public minGradeValue = -2;
  public readonly maxGradeValue = signal<number | null>(null);
  public readonly gradeScaleBoundsLoading = signal(false);
  public gradeFilterRange: (number | null)[] = [this.minGradeValue, null];
  public readonly orderOptions = signal<SelectOption<string>[]>([]);
  public orderKey: SelectOption<string>;
  public readonly orderDirectionOptions = signal<SelectOption<string>[]>([]);
  public orderDirectionKey: SelectOption<string>;
  public showArchive = false;
  public readonly advancedFilters = signal<LineListAdvancedFilters>(
    defaultLineListAdvancedFilters(),
  );
  public ref: BrnDialogRef<LineListFiltersDialogResult> | undefined;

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

  /** The first page could not be loaded. Kept by the paginated-list helpers. */
  get firstPageFailed(): boolean {
    return this.firstPageError();
  }
  set firstPageFailed(value: boolean) {
    this.firstPageError.set(value);
  }

  private loadedGradeFilterRange: (number | null)[] | null = null;
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private linesService = inject(LinesService);
  private areasService = inject(AreasService);
  private sectorsService = inject(SectorsService);
  private cragsService = inject(CragsService);
  private regionService = inject(RegionService);
  private store = inject(Store);
  private ticksService = inject(TicksService);
  private isTodoService = inject(IsTodoService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private actions$ = inject(Actions);
  private translocoService = inject(TranslocoService);
  private languageService = inject(LanguageService);
  private dialogService = inject(HlmDialogService);

  protected scalesService = inject(ScalesService);

  ngOnInit() {
    this.cragSlug = this.route.parent.parent.snapshot.paramMap.get('crag-slug');
    this.sectorSlug =
      this.route.parent.parent.snapshot.paramMap.get('sector-slug');
    this.areaSlug = this.route.parent.parent.snapshot.paramMap.get('area-slug');

    this.applyStoredAdvancedFilters();

    // Only offer lineType/gradeScales for filtering that are indeed available
    let gradeDistributionObserver: Observable<GradeDistribution>;
    if (this.areaSlug) {
      gradeDistributionObserver = this.areasService.getAreaGrades(
        this.areaSlug,
      );
    } else if (this.sectorSlug) {
      gradeDistributionObserver = this.sectorsService.getSectorGrades(
        this.sectorSlug,
      );
    } else if (this.cragSlug) {
      gradeDistributionObserver = this.cragsService.getCragGrades(
        this.cragSlug,
      );
    } else {
      gradeDistributionObserver = this.regionService.getRegionGrades();
    }
    gradeDistributionObserver.subscribe({
      next: (gradeDistribution) => {
        this.buildAvailableScales(gradeDistribution);
        this.applyPersistedGradeState(loadLineListFilters(), () =>
          this.loadFirstPage(),
        );
        this.cdr.markForCheck();
      },
      // The grade distribution only feeds the grade filter. Without it the
      // lines are still listed, just without that filter.
      error: () => this.loadFirstPage(),
    });

    this.isMobile$ = this.store.pipe(select(selectIsMobile));
    this.buildOrderOptions();
    this.languageService.renderedLanguage$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((rendered) => {
        if (!rendered) return;
        this.buildOrderOptions();
        this.buildAvailableScalesFromCurrent();
        this.cdr.markForCheck();
      });
    this.actions$
      .pipe(ofType(reloadAfterAscent), takeUntilDestroyed(this.destroyRef))
      .subscribe((action) => {
        this.ticks.update((current) => {
          const next = new Set(current);
          next.add(action.ascendedLineId);
          return next;
        });
        if (this.effectiveAdvancedFilters().climbState !== 'any') {
          this.loadFirstPage();
        }
      });
    // A saved climb filter starts or stops applying when the user logs in or
    // out (or when the session is restored after the first page was requested).
    this.store
      .select(selectIsLoggedIn)
      .pipe(
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        if (
          this.lines() !== undefined &&
          this.advancedFilters().climbState !== 'any'
        ) {
          this.loadFirstPage();
        }
      });
    this.actions$
      .pipe(ofType(todoAdded), takeUntilDestroyed(this.destroyRef))
      .subscribe((action) => {
        this.isTodo.update((current) => {
          const next = new Set(current);
          next.add(action.todoLineId);
          return next;
        });
      });
  }

  toggleArchive() {
    this.showArchive = !this.showArchive;
    this.loadFirstPage();
  }

  selectScale() {
    this.loadSliderBounds(() => this.loadFirstPage());
  }

  reloadOnSlideEnd() {
    if (
      !this.scaleKey?.value &&
      this.maxGradeValue() !== null &&
      (this.gradeFilterRange[0] !== this.minGradeValue ||
        this.gradeFilterRange[1] !== this.maxGradeValue())
    ) {
      const sliderScale = this.sliderScaleItem;
      if (sliderScale) {
        this.scaleKey = sliderScale;
      }
    }
    const lo = this.gradeFilterRange[0];
    const hi = this.gradeFilterRange[1];
    const prev = this.loadedGradeFilterRange;
    const changed = !prev || prev[0] !== lo || prev[1] !== hi;
    if (changed) {
      this.persistLineListFilters();
      this.loadFirstPage();
    }
  }

  filtersMayHideLines(): boolean {
    return advancedLineListFiltersActive(this.effectiveAdvancedFilters());
  }

  openAdvancedFiltersDialog() {
    const data: LineAdvancedFiltersDialogData = {
      initial: this.effectiveAdvancedFilters(),
      offerClimbFilter: this.loggedIn(),
      availableScales: this.availableScales(),
      scaleKey: this.scaleKey,
      gradeFilterRange: [...this.gradeFilterRange],
      maxGradeValue: this.maxGradeValue(),
    };
    this.ref = this.dialogService.open<LineListFiltersDialogResult>(
      LineAdvancedFiltersDialogComponent,
      {
        title: this.translocoService.translate(
          marker('line.lineList.advancedFiltersDialogTitle'),
        ),
        contentClass: 'sm:max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto',
        context: data,
      },
    );
    this.ref.closed$
      .pipe(take(1))
      .subscribe((result: LineListFiltersDialogResult | undefined) => {
        if (result) {
          this.advancedFilters.set(
            sanitizeLineListAdvancedFilters(result.advanced),
          );
          const match = this.availableScales().find(
            (s) =>
              (s.value == null && result.scaleKey?.value == null) ||
              (s.value != null &&
                result.scaleKey?.value != null &&
                s.value.lineType === result.scaleKey.value.lineType &&
                s.value.gradeScale === result.scaleKey.value.gradeScale),
          );
          this.scaleKey = match ?? result.scaleKey;
          this.gradeFilterRange = [...result.gradeFilterRange];
          this.maxGradeValue.set(result.maxGradeValue);
          if (this.sliderScaleItem?.value && this.maxGradeValue() == null) {
            this.loadSliderBounds(() => this.loadFirstPage());
          } else {
            this.gradeScaleBoundsLoading.set(false);
            this.persistLineListFilters();
            this.loadFirstPage();
          }
          this.cdr.markForCheck();
        }
      });
  }

  loadFirstPage() {
    loadFirstPaginatedPage(
      this,
      () => this.loadNextPage(),
      () => {
        this.loadedGradeFilterRange = [...this.gradeFilterRange];
      },
    );
  }

  loadNextPage() {
    const page = beginPaginatedPageLoad(this, () => {
      this.lines.set([]);
    });
    if (page === null) {
      return;
    }
    const params: ApiQueryParams = {
      page: this.currentPage,
      order_by: this.orderKey.value,
      order_direction: this.orderDirectionKey.value,
      per_page: 10,
    };
    if (this.showArchive) {
      params.archived = '1';
    }
    if (this.cragSlug) {
      params.crag_slug = this.cragSlug;
    }
    if (this.sectorSlug) {
      params.sector_slug = this.sectorSlug;
    }
    if (this.areaSlug) {
      params.area_slug = this.areaSlug;
    }
    appendLineListQueryParams(
      params,
      this.effectiveAdvancedFilters(),
      this.scaleKey,
      this.gradeFilterRange,
    );
    this.linesService
      .getLines(params)
      .pipe(
        mergeMap((lines) => {
          const line_ids = lines.items.map((line) => line.id);
          const tickRequest =
            line_ids.length > 0
              ? this.ticksService.getTicks(null, null, null, line_ids)
              : of(new Set<string>());
          const isTodoRequest =
            line_ids.length > 0
              ? this.isTodoService.getIsTodo(null, null, null, line_ids)
              : of(new Set<string>());
          return forkJoin([tickRequest, isTodoRequest]).pipe(
            map(([ticks, isTodo]) => {
              this.lines.update((current) => [
                ...(current ?? []),
                ...lines.items,
              ]);
              completePaginatedPageLoad(this, lines.hasNext);
              this.ticks.update((current) => new Set([...current, ...ticks]));
              this.isTodo.update((current) => new Set([...current, ...isTodo]));
            }),
          );
        }),
      )
      .subscribe({ error: () => failPaginatedPageLoad(this) });
  }

  openVideo(event: MouseEvent, line: Line) {
    event.preventDefault();
    event.stopPropagation();
    if (
      !line.videos?.length ||
      !line.cragSlug ||
      !line.sectorSlug ||
      !line.areaSlug
    ) {
      return;
    }
    void this.router.navigate([
      '/topo',
      line.cragSlug,
      line.sectorSlug,
      line.areaSlug,
      line.slug,
      'videos',
    ]);
  }

  private buildAvailableScales(gradeDistribution: GradeDistribution) {
    const scales: LineListScaleSelectItem[] = [
      {
        label: this.translocoService.translate('ALL'),
        value: undefined,
      },
    ];
    for (const lineType in gradeDistribution) {
      for (const gradeScale in gradeDistribution[lineType]) {
        if (gradeDistribution[lineType][gradeScale]) {
          scales.push({
            label: scaleChoiceLabel(
              this.translocoService.translate(lineType),
              gradeScale,
            ),
            value: { lineType: lineType as LineType, gradeScale },
          });
        }
      }
    }
    this.availableScales.set(scales);
    this.scaleKey = defaultLineListScaleKey(scales);
  }

  private buildAvailableScalesFromCurrent() {
    // Recompute availableScales labels in-place when language changes.
    const scales = this.availableScales().map((s) => {
      if (!s.value)
        return {
          label: this.translocoService.translate('ALL'),
          value: undefined,
        };
      const v = s.value as { lineType: LineType; gradeScale: string };
      return {
        label: scaleChoiceLabel(
          this.translocoService.translate(v.lineType),
          v.gradeScale,
        ),
        value: v,
      };
    });
    this.availableScales.set(scales);
    this.scaleKey =
      scales.find((s) => s.value === this.scaleKey?.value) ||
      defaultLineListScaleKey(scales);
  }

  private buildOrderOptions() {
    const orderOptions = [
      {
        label: this.translocoService.translate(marker('orderByGrade')),
        value: 'grade_value',
      },
      {
        label: this.translocoService.translate(marker('orderByName')),
        value: 'name',
      },
      {
        label: this.translocoService.translate(marker('orderByTopoPosition')),
        value: 'topo_position',
      },
      {
        label: this.translocoService.translate(marker('orderByRating')),
        value: 'rating',
      },
      {
        label: this.translocoService.translate(marker('orderByAscentCount')),
        value: 'ascent_count',
      },
      {
        label: this.translocoService.translate(marker('orderByTimeCreated')),
        value: 'time_created',
      },
    ];
    this.orderOptions.set(orderOptions);
    this.orderKey = keepSelectedOption(orderOptions, this.orderKey);
    const orderDirectionOptions = [
      {
        label: this.translocoService.translate(marker('orderDescending')),
        value: 'desc',
      },
      {
        label: this.translocoService.translate(marker('orderAscending')),
        value: 'asc',
      },
    ];
    this.orderDirectionOptions.set(orderDirectionOptions);
    this.orderDirectionKey = keepSelectedOption(
      orderDirectionOptions,
      this.orderDirectionKey,
    );
  }

  private applyStoredAdvancedFilters(): void {
    const persisted = loadLineListFilters();
    this.advancedFilters.set(
      sanitizeLineListAdvancedFilters(
        persisted?.advanced ?? defaultLineListAdvancedFilters(),
      ),
    );
  }

  /**
   * Applies header grade filter state after `availableScales` is built on init.
   *
   * Restores scale selection and slider range from `persisted` when still valid for
   * this list, otherwise falls back to {@link defaultLineListScaleKey}. Fetches scale
   * bounds asynchronously when a concrete scale is selected so the slider can render.
   *
   * Syncs resolved state back to localStorage and sets `loadedGradeFilterRange` so
   * later slider moves are only persisted when the range actually changes.
   *
   * @param persisted Saved filters from {@link loadLineListFilters}, or null.
   * @param onReady Called once grade state is ready (e.g. to load the first page).
   */
  private applyPersistedGradeState(
    persisted: ReturnType<typeof loadLineListFilters>,
    onReady: () => void,
  ): void {
    // Nothing to filter by when this crag/sector/area has no grade distribution.
    const defaultScale = defaultLineListScaleKey(this.availableScales());
    if (!defaultScale) {
      onReady();
      return;
    }
    this.scaleKey = defaultScale;

    // Prefer the scale from localStorage if it still exists in this list's options.
    const match = persisted?.grade?.scale
      ? this.availableScales().find(
          (s) =>
            s.value?.lineType === persisted.grade.scale.lineType &&
            s.value?.gradeScale === persisted.grade.scale.gradeScale,
        )
      : undefined;
    if (match) {
      this.scaleKey = match;
    }

    // The saved range belongs to the saved scale, so it only applies when that scale matched.
    const persistedRange =
      match?.value &&
      persisted?.grade?.range?.length === 2 &&
      typeof persisted.grade.range[0] === 'number' &&
      typeof persisted.grade.range[1] === 'number'
        ? persisted.grade.range
        : null;
    this.loadSliderBounds(onReady, persistedRange);
  }

  /** Grade scale currently drawn on the header slider. */
  get sliderScaleItem(): LineListScaleSelectItem | undefined {
    return lineListSliderScale(this.availableScales(), this.scaleKey);
  }

  /**
   * Loads min/max for the slider scale. A saved range is restored only for a
   * concrete scale. "ALL" keeps the full range and does not filter by grade.
   */
  private loadSliderBounds(
    onReady?: () => void,
    persistedRange?: (number | null)[] | null,
  ): void {
    const sliderScale = this.sliderScaleItem;
    if (!sliderScale?.value) {
      this.gradeScaleBoundsLoading.set(false);
      this.maxGradeValue.set(null);
      this.gradeFilterRange = [-2, null];
      this.loadedGradeFilterRange = [...this.gradeFilterRange];
      this.persistLineListFilters();
      this.cdr.markForCheck();
      onReady?.();
      return;
    }

    this.gradeScaleBoundsLoading.set(true);
    this.scalesService
      .getScale(sliderScale.value.lineType, sliderScale.value.gradeScale)
      .subscribe({
        next: (scale) => {
          const maxGradeValue = Math.max(
            ...scale.grades.map((grade) => grade.value),
          );
          this.maxGradeValue.set(maxGradeValue);
          if (persistedRange) {
            this.gradeFilterRange = [
              Math.max(-2, Math.min(persistedRange[0], maxGradeValue)),
              Math.max(-2, Math.min(persistedRange[1], maxGradeValue)),
            ];
          } else {
            this.gradeFilterRange = [-2, maxGradeValue];
          }
          this.loadedGradeFilterRange = [...this.gradeFilterRange];
          this.gradeScaleBoundsLoading.set(false);
          this.persistLineListFilters();
          this.cdr.markForCheck();
          onReady?.();
        },
        // Without the bounds there is no slider. The list still loads, with
        // no grade range, and the saved filters stay as they are.
        error: () => {
          this.maxGradeValue.set(null);
          this.gradeFilterRange = [-2, null];
          this.loadedGradeFilterRange = [...this.gradeFilterRange];
          this.gradeScaleBoundsLoading.set(false);
          this.cdr.markForCheck();
          onReady?.();
        },
      });
  }

  private effectiveAdvancedFilters(): LineListAdvancedFilters {
    let filters = this.advancedFilters();
    if (!this.loggedIn()) {
      filters = omitLoggedInOnlyLineFilters(filters);
    }
    return this.gymMode() ? omitGymHiddenLineFilters(filters) : filters;
  }

  private persistLineListFilters(): void {
    const lo = Number(this.gradeFilterRange[0] ?? -2);
    const hi = this.gradeFilterRange[1];
    const hiNum = typeof hi === 'number' ? hi : lo;
    const payload: LineListFiltersPersisted = {
      advanced: this.advancedFilters(),
      grade: {
        scale: this.scaleKey?.value
          ? {
              lineType: this.scaleKey.value.lineType,
              gradeScale: this.scaleKey.value.gradeScale,
            }
          : null,
        range: [lo, hiNum],
      },
    };
    saveLineListFilters(payload);
  }

  protected readonly LineType = LineType;
}
