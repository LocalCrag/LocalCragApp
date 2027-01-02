import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  Input,
  OnInit,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { LoadingState } from '../../../enums/loading-state';
import {
  appendNewPaginatedItems,
  beginPaginatedPageLoad,
  completePaginatedPageLoad,
  failPaginatedPageLoad,
  loadFirstPaginatedPage,
  PaginatedListView,
  rewindPaginatedListAfterRemoval,
} from '../../../utility/paginated-list';
import { keepSelectedOption } from '../../../utility/select-option';
import { Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { scaleChoiceLabel } from '../../../utility/grade/scale-choice-label';

import { Todo } from '../../../models/todo';
import { TodosService } from '../../../services/crud/todos.service';
import { ApiQueryParams } from '../../../utility/http/query-params';
import { NgClass } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { GradeRangeSliderComponent } from '../../shared/components/grade-range-slider/grade-range-slider.component';
import { TodoPriorityButtonComponent } from '../todo-priority-button/todo-priority-button.component';
import { TickButtonComponent } from '../../ascent/tick-button/tick-button.component';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { Crag } from '../../../models/crag';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { reloadAfterAscent } from '../../../ngrx/actions/ascent.actions';
import { todoAdded } from '../../../ngrx/actions/todo.actions';
import { ScalesService } from '../../../services/crud/scales.service';
import { LineType } from '../../../enums/line-type';
import { RegionService } from '../../../services/crud/region.service';
import { LcInfiniteScrollDirective } from '../../shared/directives/infinite-scroll.directive';
import { LineListSkeletonComponent } from '../../line/line-list-skeleton/line-list-skeleton.component';
import { LineGradePipe } from '../../shared/pipes/line-grade.pipe';
import { TopoHierarchyBreadcrumbsComponent } from '../../shared/components/topo-hierarchy-breadcrumbs/topo-hierarchy-breadcrumbs.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import { lucideInfo, lucideTrash2 } from '@ng-icons/lucide';

interface SelectItem<T = any> {
  label?: string;
  value?: T;
  [key: string]: any;
}

import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  providers: [provideIcons({ lucideInfo, lucideTrash2 })],
  selector: 'lc-todo-list',
  imports: [
    LoadingButtonComponent,
    HlmButton,
    ...HlmSelectImports,
    RouterLink,
    GradeRangeSliderComponent,
    TranslocoDirective,
    FormsModule,
    NgClass,
    TodoPriorityButtonComponent,
    TickButtonComponent,
    LcInfiniteScrollDirective,
    LineListSkeletonComponent,
    LineGradePipe,
    TopoHierarchyBreadcrumbsComponent,
    HlmAlert,
    HlmAlertDescription,
    NgIcon,
    LoadErrorComponent,
  ],
  templateUrl: './todo-list.component.html',
  styleUrl: './todo-list.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class TodoListComponent implements OnInit, PaginatedListView {
  @Input() userSlug: string | null = null;
  @Input() readOnly = false;

  public loadingStates = LoadingState;
  public readonly listPrivate = signal(false);
  public readonly todos = signal<Todo[] | undefined>(undefined);
  public ref: BrnDialogRef | undefined;

  /** Written by the paginated-list helpers; the setters notify the template. */
  private readonly loadingState = signal<LoadingState>(
    LoadingState.INITIAL_LOADING,
  );
  private readonly pageIndex = signal(0);
  private readonly morePages = signal(true);
  /** Written by the paginated-list helpers: the first page failed to load. */
  private readonly firstPageFailedState = signal(false);

  public readonly availableScales = signal<
    SelectItem<{ lineType: LineType; gradeScale: string } | undefined>[]
  >([]);
  public scaleKey: SelectItem<
    { lineType: LineType; gradeScale: string } | undefined
  >;

  public minGradeValue = -2;
  public readonly maxGradeValue = signal<number | null>(null);
  public gradeFilterRange = [this.minGradeValue, this.maxGradeValue()];
  public readonly orderOptions = signal<SelectItem[]>([]);
  public orderKey: SelectItem;
  public readonly orderDirectionOptions = signal<SelectItem[]>([]);
  public orderDirectionKey: SelectItem;
  public readonly priorityFilterOptions = signal<SelectItem[]>([]);
  public priorityFilterKey: SelectItem;
  public readonly cragFilterOptions = signal<SelectItem[] | null>(null);
  public cragFilterKey: SelectItem;
  public readonly sectorFilterOptions = signal<SelectItem[] | null>(null);
  public sectorFilterKey: SelectItem;
  public readonly areaFilterOptions = signal<SelectItem[] | null>(null);
  public areaFilterKey: SelectItem;
  public crags: Crag[] = [];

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

  get firstPageFailed(): boolean {
    return this.firstPageFailedState();
  }
  set firstPageFailed(value: boolean) {
    this.firstPageFailedState.set(value);
  }

  private readonly pageSize = 10;
  private loadedGradeFilterRange: number[] = null;
  private regionGradesLoaded = false;
  private initialLoadStarted = false;
  private destroyRef = inject(DestroyRef);
  private todosService = inject(TodosService);
  private store = inject(Store);
  private menuItemsService = inject(MenuItemsService);
  private actions$ = inject(Actions);
  private translocoService = inject(TranslocoService);
  private languageService = inject(LanguageService);
  private regionService = inject(RegionService);
  private cdr = inject(ChangeDetectorRef);
  private pageTitleService = inject(PageTitleService);

  protected scalesService = inject(ScalesService);

  ngOnInit() {
    this.setPageTitle();
    this.languageService.renderedLanguage$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((rendered) => {
        if (!rendered) return;
        this.setPageTitle();
      });

    // Only offer lineType/gradeScales for filtering that are indeed available
    this.regionService.getRegionGrades().subscribe({
      next: (gradeDistribution) => {
        this.buildAvailableScales(gradeDistribution);
        this.regionGradesLoaded = true;
        this.tryBootstrapList();
        this.cdr.markForCheck();
        // Rebuild labels on language change
        this.languageService.renderedLanguage$
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((rendered) => {
            if (!rendered) return;
            this.buildAvailableScalesFromCurrent();
            this.buildPriorityFilterOptions();
            this.buildOrderOptions();
            this.buildCragFilterOptions();
            this.cdr.markForCheck();
          });
      },
      error: () => {
        // The grades only feed the scale filter: list the todos without it
        // instead of staying on the skeleton.
        this.regionGradesLoaded = true;
        this.tryBootstrapList();
        this.cdr.markForCheck();
      },
    });

    this.buildOrderOptions();
    this.buildPriorityFilterOptions();

    this.menuItemsService.getCragMenuStructure().subscribe((crags) => {
      this.crags = crags;
      this.buildCragFilterOptions();
      this.cdr.markForCheck();
      // Recompute crag/sector/area filter labels when language changes
      this.languageService.renderedLanguage$
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((rendered) => {
          if (!rendered) return;
          this.buildCragFilterOptions();
          if (this.cragFilterKey?.value) this.buildSectorFilterOptions();
          if (this.sectorFilterKey?.value) this.buildAreaFilterOptions();
          this.cdr.markForCheck();
        });
    });

    // Reload the list when relevant actions occur
    this.actions$
      .pipe(
        ofType(todoAdded, reloadAfterAscent),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.loadFirstPage();
      });
  }

  private setPageTitle(): void {
    if (this.userSlug) {
      return;
    }
    this.pageTitleService.setTitle(
      this.translocoService.translate(marker('todos.todoList.todos')),
    );
  }

  buildCragFilterOptions() {
    this.cragFilterOptions.set([
      {
        label: this.translocoService.translate(marker('allCrags')),
        value: null,
      },
      ...this.crags.map((crag) => {
        return { label: crag.name, value: crag.id };
      }),
    ]);
    this.cragFilterKey = keepSelectedOption(
      this.cragFilterOptions(),
      this.cragFilterKey,
    );
  }

  private buildAvailableScales(gradeDistribution: any) {
    const availableScales: SelectItem<
      { lineType: LineType; gradeScale: string } | undefined
    >[] = [
      {
        label: this.translocoService.translate('ALL'),
        value: undefined,
      },
    ];
    for (const lineType in gradeDistribution) {
      for (const gradeScale in gradeDistribution[lineType]) {
        if (gradeDistribution[lineType][gradeScale]) {
          availableScales.push({
            label: scaleChoiceLabel(
              this.translocoService.translate(lineType),
              gradeScale,
            ),
            value: { lineType: lineType as LineType, gradeScale },
          });
        }
      }
    }
    this.availableScales.set(availableScales);
    if (availableScales.length <= 2) {
      this.scaleKey = availableScales[1]; // Default: Select first scale, so range slider is available
    } else {
      this.scaleKey = availableScales[0]; // Default: Select "ALL" if multiple scales are available
    }
  }

  private buildAvailableScalesFromCurrent() {
    this.availableScales.set(
      this.availableScales().map((s) => {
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
      }),
    );
    this.scaleKey =
      this.availableScales().find((s) => s.value === this.scaleKey?.value) ||
      this.availableScales()[0];
  }

  private buildOrderOptions() {
    this.orderOptions.set([
      {
        label: this.translocoService.translate(marker('orderByGrade')),
        value: 'grade_value',
      },
      {
        label: this.translocoService.translate(marker('orderByTimeCreated')),
        value: 'time_created',
      },
    ]);
    this.orderKey = keepSelectedOption(this.orderOptions(), this.orderKey);
    this.orderDirectionOptions.set([
      {
        label: this.translocoService.translate(marker('orderDescending')),
        value: 'desc',
      },
      {
        label: this.translocoService.translate(marker('orderAscending')),
        value: 'asc',
      },
    ]);
    this.orderDirectionKey = keepSelectedOption(
      this.orderDirectionOptions(),
      this.orderDirectionKey,
    );
  }

  private buildPriorityFilterOptions() {
    this.priorityFilterOptions.set([
      {
        label: this.translocoService.translate(marker('allPriorities')),
        value: null,
      },
      {
        label: this.translocoService.translate(marker('highPriority')),
        value: 'HIGH',
      },
      {
        label: this.translocoService.translate(marker('mediumPriority')),
        value: 'MEDIUM',
      },
      {
        label: this.translocoService.translate(marker('lowPriority')),
        value: 'LOW',
      },
    ]);
    this.priorityFilterKey = keepSelectedOption(
      this.priorityFilterOptions(),
      this.priorityFilterKey,
    );
  }

  buildSectorFilterOptions() {
    if (this.cragFilterKey.value) {
      this.sectorFilterOptions.set([
        {
          label: this.translocoService.translate(marker('allSectors')),
          value: null,
        },
        ...this.crags
          .find((crag) => crag.id === this.cragFilterKey.value)
          .sectors.map((sector) => {
            return { label: sector.name, value: sector.id };
          }),
      ]);
      // A sector of another crag is not among the options and falls back to
      // "all sectors".
      this.sectorFilterKey = keepSelectedOption(
        this.sectorFilterOptions(),
        this.sectorFilterKey,
      );
    } else {
      this.sectorFilterOptions.set(null);
      this.sectorFilterKey = null;
    }
    // The sector selection was reset, so the area filter of the old sector
    // must go too.
    this.buildAreaFilterOptions();
  }

  buildAreaFilterOptions() {
    if (this.sectorFilterKey?.value) {
      this.areaFilterOptions.set([
        {
          label: this.translocoService.translate(marker('allAreas')),
          value: null,
        },
        ...this.crags
          .find((crag) => crag.id === this.cragFilterKey.value)
          .sectors.find((sector) => sector.id === this.sectorFilterKey.value)
          .areas.map((area) => {
            return { label: area.name, value: area.id };
          }),
      ]);
      this.areaFilterKey = keepSelectedOption(
        this.areaFilterOptions(),
        this.areaFilterKey,
      );
    } else {
      this.areaFilterOptions.set(null);
      this.areaFilterKey = null;
    }
  }

  deleteTodo(todo: Todo) {
    this.todosService.deleteTodo(todo).subscribe(() => {
      this.store.dispatch(toastNotification('TODO_DELETED'));
      this.todos.update((todos) =>
        (todos ?? []).filter((t) => t.id !== todo.id),
      );
      rewindPaginatedListAfterRemoval(this, this.todos().length, this.pageSize);
    });
  }

  private tryBootstrapList(): void {
    if (this.initialLoadStarted || !this.regionGradesLoaded) {
      return;
    }
    this.initialLoadStarted = true;
    this.bootstrapList();
  }

  private bootstrapList(): void {
    this.applyScaleBounds(() => {
      this.loadedGradeFilterRange = [...this.gradeFilterRange];
      this.loadFirstPage();
    });
  }

  selectScale() {
    this.applyScaleBounds(() => {
      this.loadedGradeFilterRange = [...this.gradeFilterRange];
      this.loadFirstPage();
    });
  }

  private applyScaleBounds(onReady: () => void): void {
    if (!this.scaleKey?.value) {
      this.maxGradeValue.set(null);
      this.gradeFilterRange = [-2, null];
      this.cdr.markForCheck();
      onReady();
      return;
    }
    this.scalesService
      .getScale(this.scaleKey.value.lineType, this.scaleKey.value.gradeScale)
      .subscribe({
        next: (scale) => {
          this.maxGradeValue.set(
            Math.max(...scale.grades.map((grade) => grade.value)),
          );
          this.gradeFilterRange = [-2, this.maxGradeValue()];
          this.cdr.markForCheck();
          onReady();
        },
        error: () => {
          // Without the scale there is no grade range to filter by; the list
          // still loads for the selected scale.
          this.maxGradeValue.set(null);
          this.gradeFilterRange = [-2, null];
          this.cdr.markForCheck();
          onReady();
        },
      });
  }

  reloadOnSlideEnd() {
    if (
      !this.loadedGradeFilterRange ||
      this.gradeFilterRange[0] !== this.loadedGradeFilterRange[0] ||
      this.gradeFilterRange[1] !== this.loadedGradeFilterRange[1]
    ) {
      this.loadFirstPage();
    }
  }

  loadFirstPage() {
    this.listPrivate.set(false);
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
      this.todos.set([]);
    });
    if (page === null) {
      return;
    }
    const params: ApiQueryParams = {
      page: this.currentPage,
      order_by: this.orderKey.value,
      order_direction: this.orderDirectionKey.value,
      per_page: this.pageSize,
    };
    if (this.gradeFilterRange[1] !== null) {
      params.min_grade = this.gradeFilterRange[0];
      params.max_grade = this.gradeFilterRange[1];
    }
    if (this.scaleKey?.value) {
      params.line_type = this.scaleKey.value.lineType;
      params.grade_scale = this.scaleKey.value.gradeScale;
    }
    if (this.cragFilterKey?.value) {
      params.crag_id = this.cragFilterKey.value;
    }
    if (this.sectorFilterKey?.value) {
      params.sector_id = this.sectorFilterKey.value;
    }
    if (this.areaFilterKey?.value) {
      params.area_id = this.areaFilterKey.value;
    }
    if (this.priorityFilterKey.value !== null) {
      params.priority = this.priorityFilterKey.value;
    }
    if (this.userSlug) {
      params.user_slug = this.userSlug;
    }
    this.todosService.getTodos(params).subscribe({
      next: (todos) => {
        this.todos.update((items) =>
          appendNewPaginatedItems(items ?? [], todos.items),
        );
        completePaginatedPageLoad(this, todos.hasNext);
      },
      error: (err) => {
        failPaginatedPageLoad(this);
        this.hasNextPage = false;
        this.listPrivate.set(err?.status === 401);
        if (this.listPrivate()) {
          this.todos.set([]);
        }
      },
    });
  }

  protected readonly LineType = LineType;
}
