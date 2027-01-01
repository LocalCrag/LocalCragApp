import {
  Component,
  DestroyRef,
  HostListener,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CLOSED_PROJECT_GRADE_VALUE, Line } from '../../../models/line';
import { LinesService } from '../../../services/crud/lines.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { OrderItemsComponent } from '../../shared/components/order-items/order-items.component';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LinePathsService } from '../../../services/crud/line-paths.service';
import { TicksService } from '../../../services/crud/ticks.service';
import { Actions, ofType } from '@ngrx/effects';
import { reloadAfterAscent } from '../../../ngrx/actions/ascent.actions';
import { IsTodoService } from '../../../services/crud/is-todo.service';
import { catchError, switchMap } from 'rxjs/operators';
import { EMPTY, forkJoin, of, throwError } from 'rxjs';
import { todoAdded } from '../../../ngrx/actions/todo.actions';
import { UpcomingClosureAlertComponent } from '../../shared/components/upcoming-closure-alert/upcoming-closure-alert.component';
import { TopoImageDetailsComponent } from '../../topo-images/topo-image-details/topo-image-details.component';
import { GymModeDirective } from '../../shared/directives/gym-mode.directive';
import { OutdoorModeDirective } from '../../shared/directives/outdoor-mode.directive';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { ArchiveButtonComponent } from '../../archive/archive-button/archive-button.component';
import { TodoButtonComponent } from '../../todo/todo-button/todo-button.component';
import { TickButtonComponent } from '../../ascent/tick-button/tick-button.component';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { LineBoolPropListComponent } from '../line-bool-prop-list/line-bool-prop-list.component';
import { TopoImageViewerComponent } from '../../shared/components/topo-image/topo-image-viewer.component';
import { Store } from '@ngrx/store';
import { selectInstanceSettingsState } from '../../../ngrx/selectors/instance-settings.selectors';
import { DatePipe } from '../../shared/pipes/date.pipe';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LineConsensusComponent } from '../line-consensus/line-consensus.component';
import {
  GalleryPreviewDirection,
  galleryPreviewSwipeDirection,
  stepGalleryPreview,
} from '../../../utility/gallery-preview';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowUpDown,
  lucideChevronLeft,
  lucideChevronRight,
} from '@ng-icons/lucide';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';

/**
 * Component that shows detailed information about a line.
 */
@Component({
  selector: 'lc-line-info',
  templateUrl: './line-info.component.html',
  styleUrls: ['./line-info.component.scss'],
  providers: [
    provideIcons({ lucideArrowUpDown, lucideChevronLeft, lucideChevronRight }),
  ],
  imports: [
    UpcomingClosureAlertComponent,
    TranslocoDirective,
    TopoImageDetailsComponent,
    HasPermissionDirective,
    GymModeDirective,
    OutdoorModeDirective,
    ArchiveButtonComponent,
    TodoButtonComponent,
    TickButtonComponent,
    SanitizeHtmlPipe,
    LineBoolPropListComponent,
    TopoImageViewerComponent,
    DatePipe,
    RouterLink,
    LineConsensusComponent,
    HlmButton,
    HlmSkeleton,
    LoadErrorComponent,
    ...HlmDialogImports,
    NgIcon,
  ],
})
export class LineInfoComponent implements OnInit {
  protected readonly closedProjectGrade = CLOSED_PROJECT_GRADE_VALUE;
  public readonly line = signal<Line | null>(null);
  /** The line request failed. Only shown while there is no line to show. */
  public readonly loadFailed = signal(false);
  public ref: BrnDialogRef | undefined;
  public readonly ticks = signal<Set<string> | null>(null);
  public readonly todos = signal<Set<string> | null>(null);
  public readonly displayUserRating = signal<boolean | undefined>(undefined);
  public readonly displayUserGrades = signal<boolean | undefined>(undefined);
  public topoPreviewVisible = false;
  public topoPreviewIndex = 0;

  private lineSlug: string;
  private topoPreviewTouch: { x: number; y: number } | null = null;
  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private ticksService = inject(TicksService);
  private isTodoService = inject(IsTodoService);
  private actions$ = inject(Actions);
  private translocoService = inject(TranslocoService);
  private dialogService = inject(HlmDialogService);
  private linePathsService = inject(LinePathsService);
  private linesService = inject(LinesService);
  private store = inject(Store);

  ngOnInit() {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.line.set(null);
        this.lineSlug = this.route.snapshot.paramMap.get('line-slug');
        this.refreshData();
      });
    this.actions$
      .pipe(
        ofType(reloadAfterAscent, todoAdded),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.refreshData();
      });
    this.store
      .select(selectInstanceSettingsState)
      .subscribe((instanceSettings) => {
        this.displayUserRating.set(instanceSettings.displayUserRatings);
        this.displayUserGrades.set(instanceSettings.displayUserGrades);
      });
  }

  /**
   * Loads the line data.
   */
  refreshData() {
    this.loadFailed.set(false);
    this.linesService
      .getLine(this.lineSlug)
      .pipe(
        // A deleted line, a stale link or a hidden secret line is an expected
        // answer, so it opens the not-found page instead of an unhandled error.
        catchError((e) => {
          if (e.status === 404) {
            this.router.navigate(['/not-found']);
            return EMPTY;
          }
          // An ended session (401) is left to the auth flow; any other error
          // is passed on, so it is still reported.
          this.loadFailed.set(true);
          return e.status === 401 ? EMPTY : throwError(() => e);
        }),
        switchMap((line) => {
          // Suggestor and moderators who open the project slug directly (bookmark,
          // typed address, or an old link) are sent to the suggestion. The topo
          // already links them there, so this is only that fallback.
          if (
            line.pendingProjectClimbedSuggestionSlug &&
            line.pendingProjectClimbedSuggestionSlug !== this.lineSlug
          ) {
            const cragSlug = this.route.snapshot.paramMap.get('crag-slug');
            const sectorSlug = this.route.snapshot.paramMap.get('sector-slug');
            const areaSlug = this.route.snapshot.paramMap.get('area-slug');
            void this.router.navigate(
              [
                '/topo',
                cragSlug,
                sectorSlug,
                areaSlug,
                line.pendingProjectClimbedSuggestionSlug,
              ],
              { replaceUrl: true },
            );
            return EMPTY;
          }
          this.line.set(line);
          // The line details must render even if the tick or todo state
          // cannot be loaded, so a failing request falls back to the last
          // known state (or an empty one) instead of ending the stream.
          return forkJoin({
            ticks: this.ticksService
              .getTicks(null, null, null, [line.id])
              .pipe(catchError(() => of(this.ticks() ?? new Set<string>()))),
            todos: this.isTodoService
              .getIsTodo(null, null, null, [line.id])
              .pipe(catchError(() => of(this.todos() ?? new Set<string>()))),
          });
        }),
      )
      .subscribe(({ ticks, todos }) => {
        this.ticks.set(ticks);
        this.todos.set(todos);
      });
  }

  /**
   * Opens the full-size topo preview for one of this line's images.
   * List pages do not enable the control, so their row links keep working.
   */
  openTopoPreview(index: number) {
    if (!this.line()?.topoImages?.length) {
      return;
    }
    this.topoPreviewTouch = null;
    this.topoPreviewIndex = index;
    this.topoPreviewVisible = true;
  }

  canStepTopoPreview(direction: GalleryPreviewDirection): boolean {
    return (
      stepGalleryPreview({
        index: this.topoPreviewIndex,
        count: this.line()?.topoImages?.length ?? 0,
        hasNextPage: false,
        direction,
      }) !== null
    );
  }

  stepTopoPreview(direction: GalleryPreviewDirection, event?: Event) {
    event?.preventDefault();
    event?.stopPropagation();
    const step = stepGalleryPreview({
      index: this.topoPreviewIndex,
      count: this.line()?.topoImages?.length ?? 0,
      hasNextPage: false,
      direction,
    });
    if (!step || step.type !== 'move') {
      return;
    }
    this.topoPreviewIndex = step.index;
  }

  onTopoPreviewTouchStart(event: TouchEvent) {
    if (
      event.touches.length !== 1 ||
      this.topoPreviewTouchStartedOnButton(event)
    ) {
      this.topoPreviewTouch = null;
      return;
    }
    const touch = event.touches[0];
    this.topoPreviewTouch = { x: touch.clientX, y: touch.clientY };
  }

  onTopoPreviewTouchEnd(event: TouchEvent) {
    const start = this.topoPreviewTouch;
    this.topoPreviewTouch = null;
    if (!start || event.changedTouches.length !== 1) {
      return;
    }
    const touch = event.changedTouches[0];
    const direction = galleryPreviewSwipeDirection(
      start.x,
      start.y,
      touch.clientX,
      touch.clientY,
    );
    if (!direction) {
      return;
    }
    this.stepTopoPreview(direction, event);
  }

  onTopoPreviewTouchCancel() {
    this.topoPreviewTouch = null;
  }

  @HostListener('document:keydown', ['$event'])
  onTopoPreviewKeydown(event: KeyboardEvent) {
    if (!this.topoPreviewVisible) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.topoPreviewVisible = false;
      this.topoPreviewTouch = null;
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.stepTopoPreview(1);
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.stepTopoPreview(-1);
    }
  }

  /**
   * Opens the reordering dialog for the line paths.
   */
  reorderLinePaths() {
    const line = this.line();
    if (!line) {
      return;
    }
    this.ref = this.dialogService.open(OrderItemsComponent, {
      title: this.translocoService.translate(
        marker('reorderLinePathsForLineDialogTitle'),
      ),
      contentClass: 'sm:max-w-lg',
      context: {
        items: line.topoImages,
        itemsName: this.translocoService.translate(
          marker('reorderLinePathsForLineDialogItemsName'),
        ),
        callback: this.linePathsService.updateLinePathOrderForLines.bind(
          this.linePathsService,
        ),
        slugParameter: line.slug,
        showImage: true,
        idAccessor: (item: any) => item.linePaths[0].id,
      },
    });
    this.ref.closed$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.refreshData();
    });
  }

  private topoPreviewTouchStartedOnButton(event: TouchEvent): boolean {
    const target = event.target;
    return target instanceof Element && !!target.closest('button');
  }
}
