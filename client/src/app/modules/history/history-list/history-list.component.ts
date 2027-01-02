import {
  Component,
  OnInit,
  ViewEncapsulation,
  inject,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { HistoryService } from '../../../services/crud/history.service';
import { HistoryItem } from '../../../models/history-item';
import { HistoryItemType } from '../../../enums/history-item-type';
import { Line } from '../../../models/line';
import { forkJoin, Observable, of } from 'rxjs';
import { LoadingState } from '../../../enums/loading-state';
import {
  beginPaginatedPageLoad,
  completePaginatedPageLoad,
  failPaginatedPageLoad,
  loadFirstPaginatedPage,
  PaginatedListView,
} from '../../../utility/paginated-list';
import { ScalesService } from '../../../services/crud/scales.service';
import { map, switchMap } from 'rxjs/operators';
import { LcInfiniteScrollDirective } from '../../shared/directives/infinite-scroll.directive';
import { DatePipe } from '../../shared/pipes/date.pipe';
import { TranslateSpecialGradesService } from '../../../services/core/translate-special-grades.service';
import { withAssumedGradeRange } from '../../../utility/grade/assumed-grade-label';
import { ObjectType } from '../../../models/object';
import { ApiQueryParams } from '../../../utility/http/query-params';
import { PageTitleService } from '../../../services/core/page-title.service';
import { TopoHierarchyBreadcrumbsComponent } from '../../shared/components/topo-hierarchy-breadcrumbs/topo-hierarchy-breadcrumbs.component';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import {
  lucideChevronsDown,
  lucideChevronsUp,
  lucideInfo,
  lucidePlus,
  lucideSettings,
} from '@ng-icons/lucide';
import {
  LineHistoryLocation,
  lineHistoryLocation,
} from '../line-history-location';

import { ListSkeletonComponent } from '../../shared/components/list-skeleton/list-skeleton.component';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  providers: [
    provideIcons({
      lucideChevronsDown,
      lucideChevronsUp,
      lucideInfo,
      lucidePlus,
      lucideSettings,
    }),
  ],
  selector: 'lc-history-list',
  imports: [
    LoadErrorComponent,
    ListSkeletonComponent,
    LoadingButtonComponent,
    ...HlmTableImports,
    TranslocoDirective,
    AsyncPipe,
    RouterLink,
    LcInfiniteScrollDirective,
    DatePipe,
    TopoHierarchyBreadcrumbsComponent,
    HlmAlert,
    HlmAlertDescription,
    NgIcon,
  ],
  templateUrl: './history-list.component.html',
  styleUrl: './history-list.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class HistoryListComponent implements OnInit, PaginatedListView {
  public loadingStates = LoadingState;
  public historyItems = signal<HistoryItem[]>([]);
  public historyItemType = HistoryItemType;

  /** Written by the paginated-list helpers; the setters notify the template. */
  private readonly loadingState = signal<LoadingState>(
    LoadingState.INITIAL_LOADING,
  );
  private readonly pageIndex = signal(0);
  private readonly morePages = signal(true);
  private readonly firstPageError = signal(false);

  private historyService = inject(HistoryService);
  private translateSpecialGradesService = inject(TranslateSpecialGradesService);
  private transloco = inject(TranslocoService);
  private scalesService = inject(ScalesService);
  private pageTitleService = inject(PageTitleService);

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

  /** The first page could not be loaded, so there is nothing to show yet. */
  get firstPageFailed(): boolean {
    return this.firstPageError();
  }
  set firstPageFailed(value: boolean) {
    this.firstPageError.set(value);
  }

  loadFirstPage() {
    loadFirstPaginatedPage(this, () => this.loadNextPage());
  }

  loadNextPage() {
    const page = beginPaginatedPageLoad(this, () => {
      this.historyItems.set([]);
    });
    if (page === null) {
      return;
    }
    const params: ApiQueryParams = {
      page: this.currentPage,
      per_page: 10,
    };
    this.historyService.getHistory(params).subscribe({
      next: (historyItems) => {
        this.historyItems.set([...this.historyItems(), ...historyItems.items]);
        completePaginatedPageLoad(this, historyItems.hasNext);
      },
      // Without this the list stays on its loading state and never asks for
      // the page again.
      error: () => failPaginatedPageLoad(this),
    });
  }

  ngOnInit() {
    this.pageTitleService.setTitle(
      this.transloco.translate(marker('history.historyTitle')),
    );
    this.loadFirstPage();
  }

  lineLocation(event: HistoryItem): LineHistoryLocation | null {
    if (event.objectType !== ObjectType.Line) {
      return null;
    }
    return lineHistoryLocation(event.object as Line);
  }

  objectLink(event: HistoryItem): string | null {
    const object = event.object as { routerLink?: string | null } | null;
    return object?.routerLink ?? null;
  }

  objectName(event: HistoryItem): string {
    const object: object = event.object;
    if ('name' in object && typeof object.name === 'string') {
      return object.name;
    }
    return '';
  }

  getHeader(event: HistoryItem): string {
    if (event.type === HistoryItemType.CREATED) {
      switch (event.objectType) {
        case ObjectType.Crag:
          /** t(history.created_crag) */
          return this.transloco.translate('history.created_crag');
        case ObjectType.Sector:
          /** t(history.created_sector) */
          return this.transloco.translate('history.created_sector');
        case ObjectType.Area:
          /** t(history.created_area) */
          return this.transloco.translate('history.created_area');
        case ObjectType.Line:
          /** t(history.created_line) */
          return this.transloco.translate('history.created_line');
        default:
          return '';
      }
    }
    if (event.type === HistoryItemType.UPDATED) {
      switch (event.objectType) {
        case ObjectType.Line:
          if (Number(event.newValue) >= 0) {
            /** t(history.grading_changed) */
            return this.transloco.translate('history.grading_changed');
          } else {
            /** t(history.project_status_changed) */
            return this.transloco.translate('history.project_status_changed');
          }
        default:
          return '';
      }
    }
    return '';
  }

  /**
   * Compact old → new grade for an update row. Creates have no grade move.
   */
  gradeChange(event: HistoryItem): Observable<string> {
    if (
      event.type !== HistoryItemType.UPDATED ||
      event.objectType !== ObjectType.Line
    ) {
      return of('');
    }
    const line = event.object as Line;

    return forkJoin([
      this.scalesService.gradeNameByValue(
        line.type,
        line.gradeScale,
        Number(event.oldValue),
      ),
      this.scalesService.gradeNameByValue(
        line.type,
        line.gradeScale,
        Number(event.newValue),
      ),
    ]).pipe(
      switchMap(([oldGrade, newGrade]) =>
        forkJoin([
          withAssumedGradeRange(
            this.scalesService,
            line,
            Number(event.oldValue),
            this.translateSpecialGradesService.translate(oldGrade),
          ),
          withAssumedGradeRange(
            this.scalesService,
            line,
            Number(event.newValue),
            this.translateSpecialGradesService.translate(newGrade),
          ),
        ]),
      ),
      map(([oldGrade, newGrade]) => `${oldGrade} → ${newGrade}`),
    );
  }

  isUpgrade(event: HistoryItem): boolean {
    return this.gradeDirection(event) === 'up';
  }

  isDowngrade(event: HistoryItem): boolean {
    return this.gradeDirection(event) === 'down';
  }

  getIcon(event: HistoryItem): string {
    if (event.type === HistoryItemType.CREATED) {
      return 'lucidePlus';
    }
    if (event.type === HistoryItemType.UPDATED) {
      const direction = this.gradeDirection(event);
      if (direction === 'up') {
        return 'lucideChevronsUp';
      }
      if (direction === 'down') {
        return 'lucideChevronsDown';
      }
      return 'lucideSettings';
    }
    return '';
  }

  /**
   * Grade moves between two real grades (value > 0). Changes from or to a project
   * status (below 0) or "ungraded" (0) stay neutral: a line that gets its first grade
   * was not graded lower before, and losing the grade is not a downgrade.
   */
  private gradeDirection(event: HistoryItem): 'up' | 'down' | null {
    if (
      event.type !== HistoryItemType.UPDATED ||
      Number(event.newValue) <= 0 ||
      Number(event.oldValue) <= 0
    ) {
      return null;
    }
    const oldValue = Number(event.oldValue);
    const newValue = Number(event.newValue);
    if (oldValue < newValue) {
      return 'up';
    }
    if (oldValue > newValue) {
      return 'down';
    }
    return null;
  }
}
