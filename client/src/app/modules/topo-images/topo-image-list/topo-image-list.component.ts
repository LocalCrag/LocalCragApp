import {
  Component,
  DestroyRef,
  inject,
  OnInit,
  ViewChild,
  ViewEncapsulation,
  ChangeDetectorRef,
  signal,
} from '@angular/core';
import { LoadingState } from '../../../enums/loading-state';
import { forkJoin, mergeMap, Observable } from 'rxjs';
import { select, Store } from '@ngrx/store';
import { ActivatedRoute, Router, RouterLink, Scroll } from '@angular/router';
import {
  TRANSLOCO_SCOPE,
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { TopoImage } from '../../../models/topo-image';
import { TopoImagesService } from '../../../services/crud/topo-images.service';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { LinePath } from '../../../models/line-path';
import { LinePathsService } from '../../../services/crud/line-paths.service';
import { OrderItemsComponent } from '../../shared/components/order-items/order-items.component';
import {
  Location,
  NgClass,
  NgTemplateOutlet,
  ViewportScroller,
} from '@angular/common';
import { filter, map, take } from 'rxjs/operators';
import { Line } from '../../../models/line';
import {
  selectCanContributeTopo,
  selectInstanceSettingsState,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { TicksService } from '../../../services/crud/ticks.service';
import { IsTodoService } from '../../../services/crud/is-todo.service';
import { TodosService } from '../../../services/crud/todos.service';
import { AreasService } from '../../../services/crud/areas.service';
import { Actions, ofType } from '@ngrx/effects';
import { reloadAfterAscent } from '../../../ngrx/actions/ascent.actions';
import { todoAdded } from '../../../ngrx/actions/todo.actions';
import { highlightColor } from '../../../utility/misc/color';
import { topoLinePaint$ } from '../../../utility/scale/topo-line-color';
import { ScalesService } from '../../../services/crud/scales.service';
import { FormsModule } from '@angular/forms';
import { GymModeDirective } from '../../shared/directives/gym-mode.directive';
import { OutdoorModeDirective } from '../../shared/directives/outdoor-mode.directive';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { TopoImageListSkeletonComponent } from '../topo-image-list-skeleton/topo-image-list-skeleton.component';
import { TopoImageDetailsComponent } from '../topo-image-details/topo-image-details.component';
import { ApiQueryParams } from '../../../utility/http/query-params';
import { ArchiveService } from '../../../services/crud/archive.service';
import {
  openTickDialog,
  TickButtonComponent,
} from '../../ascent/tick-button/tick-button.component';
import { LcInfiniteScrollDirective } from '../../shared/directives/infinite-scroll.directive';
import { LineBoolPropListComponent } from '../../line/line-bool-prop-list/line-bool-prop-list.component';
import { LineGradePipe } from '../../shared/pipes/line-grade.pipe';
import { TopoLineColorPipe } from '../../shared/pipes/topo-line-color.pipe';
import { TopoImageViewerComponent } from '../../shared/components/topo-image/topo-image-viewer.component';
import { LineNumberBadgeComponent } from '../../shared/components/line-number-badge/line-number-badge.component';
import { DraftTagComponent } from '../../shared/components/draft-tag/draft-tag.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  primaryTopoLinePaths,
  topoImageCanHideVariants,
  topoLinePathDisplayNumbers,
  variantTopoLinePaths,
} from '../../../utility/topo/line-path-variants';
import {
  beginPaginatedPageLoad,
  completePaginatedPageLoad,
  failPaginatedPageLoad,
  PaginatedListView,
  resetPaginatedList,
} from '../../../utility/paginated-list';
import { TodoPriority } from '../../../enums/todo-priority';
import {
  buildLineContextMenuItems,
  LineContextMenuLabels,
} from '../../../utility/topo/line-context-menu';
import { openContextMenuAt } from '../../../utility/menu/open-context-menu';
import { isLineHoverPointer } from '../../../utility/topo/line-hover-highlight';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmContextMenuTrigger } from '@spartan-ng/helm/context-menu';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArchive,
  lucideArrowUpDown,
  lucideBan,
  lucideCheck,
  lucideChevronDown,
  lucideChevronRight,
  lucideChevronUp,
  lucideEllipsisVertical,
  lucideExternalLink,
  lucideEye,
  lucideEyeOff,
  lucideImage,
  lucideImages,
  lucideInfo,
  lucideMessageSquare,
  lucidePencil,
  lucidePlus,
  lucideShare2,
  lucideStar,
  lucideTrash2,
  lucideUndo2,
  lucideVideo,
} from '@ng-icons/lucide';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { CdkContextMenuTrigger } from '@angular/cdk/menu';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';

interface ActionMenuItem {
  id?: string;
  label?: string;
  icon?: string;
  separator?: boolean;
  disabled?: boolean;
  styleClass?: string;
  items?: ActionMenuItem[];
  command?: (event?: { originalEvent?: Event }) => void;
  [key: string]: unknown;
}

interface TopoSortOption {
  label: string;
  value: string;
}

/**
 * Component that lists all topo images in an area.
 */
@Component({
  selector: 'lc-topo-image-list',
  templateUrl: './topo-image-list.component.html',
  styleUrls: ['./topo-image-list.component.scss'],
  providers: [
    { provide: TRANSLOCO_SCOPE, useValue: 'topoImage' },
    provideIcons({
      lucideArchive,
      lucideArrowUpDown,
      lucideBan,
      lucideCheck,
      lucideChevronDown,
      lucideChevronRight,
      lucideChevronUp,
      lucideEllipsisVertical,
      lucideExternalLink,
      lucideEye,
      lucideEyeOff,
      lucideImage,
      lucideImages,
      lucideInfo,
      lucideMessageSquare,
      lucidePencil,
      lucidePlus,
      lucideShare2,
      lucideStar,
      lucideTrash2,
      lucideUndo2,
      lucideVideo,
    }),
  ],
  encapsulation: ViewEncapsulation.None,
  imports: [
    LoadingButtonComponent,
    TranslocoDirective,
    TranslocoPipe,
    FormsModule,
    GymModeDirective,
    OutdoorModeDirective,
    HasPermissionDirective,
    RouterLink,
    TopoImageListSkeletonComponent,
    NgClass,
    NgTemplateOutlet,
    TopoImageDetailsComponent,
    TickButtonComponent,
    LineBoolPropListComponent,
    LineGradePipe,
    TopoLineColorPipe,
    TopoImageViewerComponent,
    LineNumberBadgeComponent,
    DraftTagComponent,
    LcInfiniteScrollDirective,
    HlmButton,
    HlmTooltip,
    HlmAlert,
    HlmAlertDescription,
    ...HlmSelectImports,
    ...HlmDropdownMenuImports,
    HlmContextMenuTrigger,
    NgIcon,
    LoadErrorComponent,
  ],
})
export class TopoImageListComponent implements OnInit, PaginatedListView {
  private confirmDialog = inject(ConfirmDialogService);
  @ViewChild('lineMenuHost', { read: CdkContextMenuTrigger })
  lineMenuTrigger?: CdkContextMenuTrigger;

  public topoImages = signal<TopoImage[]>([]);
  public topoImageActionItems: ActionMenuItem[] = [];
  public lineActionItems: ActionMenuItem[] = [];
  public loadingStates = LoadingState;
  public sortOptions = signal<TopoSortOption[] | undefined>(undefined);
  /** Banana-box target for the sort select. */
  public sortKey: TopoSortOption;
  public sortOrder = 1;
  public sortField: string;
  public isMobile$: Observable<boolean>;
  public cragSlug: string;
  public sectorSlug: string;
  public areaSlug: string;
  public ref: BrnDialogRef | undefined;
  public ticks = signal<Set<string>>(new Set());
  public isTodo: Set<string> = new Set();
  public showArchive = false;
  /** Area whose live wall `topoImages` holds; null for the archive or before the first load. */
  private liveWallArea: string | null = null;
  public displayUserRating = signal(false);
  public currentUserId = signal<string | null>(null);
  public viewerIsModerator = signal(false);
  public canContributeTopo = signal(false);
  public gymMode = false;
  public displayUserGrades = false;

  /** Written by the paginated-list helpers; the setters notify the template. */
  private readonly loadingState = signal(LoadingState.LOADING);
  private readonly pageIndex = signal(0);
  private readonly morePages = signal(false);
  private readonly firstLoadError = signal(false);
  private cdr = inject(ChangeDetectorRef);

  get loading(): LoadingState {
    return this.loadingState();
  }
  set loading(value: LoadingState) {
    this.loadingState.set(value);
  }

  /**
   * The live wall or the first archive page could not be loaded and there is
   * nothing to show. The paginated-list helpers keep it for the archive.
   */
  get firstPageFailed(): boolean {
    return this.firstLoadError();
  }
  set firstPageFailed(value: boolean) {
    this.firstLoadError.set(value);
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
  public softGating = false;
  /** Topo image ids whose variant lines are expanded in the list and drawing. */
  private expandedVariantImageIds = new Set<string>();
  /** Line kept highlighted after the pointer leaves the row. */
  private pinnedHighlight: { linePath: LinePath; topoImage: TopoImage } | null =
    null;
  private hoveredLinePath: LinePath | null = null;
  /** Ignores the click that can follow a long-press on a touch screen. */
  private suppressLineNavigationUntil = 0;
  /** Stays on screen after the menu closes, so confirm popups can anchor to it. */
  private actionAnchor: EventTarget | null = null;
  /** Drops responses from a list load that a newer load has replaced. */
  private loadGeneration = 0;
  private readonly archivePageSize = 8;

  private scrollTarget: Scroll;
  private stopAnchorScroll: (() => void) | null = null;

  private destroyRef = inject(DestroyRef);
  private topoImagesService = inject(TopoImagesService);
  private store = inject(Store);
  private ticksService = inject(TicksService);
  private isTodoService = inject(IsTodoService);
  private todosService = inject(TodosService);
  private location = inject(Location);
  private areasService = inject(AreasService);
  private actions$ = inject(Actions);
  private dialogService = inject(HlmDialogService);
  private linePathsService = inject(LinePathsService);
  private archiveService = inject(ArchiveService);
  private route = inject(ActivatedRoute);
  private translocoService = inject(TranslocoService);
  private router = inject(Router);
  private viewportScroller = inject(ViewportScroller);

  protected scalesService = inject(ScalesService);

  constructor() {
    this.destroyRef.onDestroy(() => this.stopAnchorScroll?.());
    this.router.events
      .pipe(
        filter((event): event is Scroll => event instanceof Scroll),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((e) => {
        if (e.position) {
          this.scrollTarget = e;
          this.restoreScrollPosition();
        } else {
          this.scrollTarget = null;
        }
      });
  }

  /**
   * Loads the lines on initialization.
   */
  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.cragSlug =
          this.route.parent.parent.snapshot.paramMap.get('crag-slug');
        this.sectorSlug =
          this.route.parent.parent.snapshot.paramMap.get('sector-slug');
        this.areaSlug =
          this.route.parent.parent.snapshot.paramMap.get('area-slug');
        this.refreshData();
      });
    this.isMobile$ = this.store.pipe(select(selectIsMobile));
    this.actions$
      .pipe(ofType(reloadAfterAscent), takeUntilDestroyed(this.destroyRef))
      .subscribe((action) => {
        const ticks = new Set(this.ticks());
        ticks.add(action.ascendedLineId);
        this.ticks.set(ticks);
      });
    this.actions$
      .pipe(ofType(todoAdded), takeUntilDestroyed(this.destroyRef))
      .subscribe((action) => {
        this.isTodo.add(action.todoLineId);
      });
    this.store
      .select(selectInstanceSettingsState)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((instanceSettings) => {
        this.displayUserRating.set(instanceSettings.displayUserRatings);
        this.gymMode = instanceSettings.gymMode;
        this.displayUserGrades = instanceSettings.displayUserGrades;
        this.softGating = instanceSettings.softGating;
      });
    this.store
      .select(selectCurrentUser)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => {
        this.currentUserId.set(user?.id ?? null);
        this.viewerIsModerator.set(!!user?.moderator);
      });
    this.store
      .select(selectCanContributeTopo)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((canContribute) => {
        this.canContributeTopo.set(canContribute);
      });
  }

  /**
   * The overflow menu is shown when this viewer can do something with the image.
   */
  showTopoImageActions(topoImage: TopoImage): boolean {
    return (
      this.canDrawLines(topoImage) ||
      this.canReorderLines(topoImage) ||
      this.canAcceptDraft(topoImage) ||
      this.canManage(topoImage) ||
      this.canDelete(topoImage) ||
      this.canArchive(topoImage)
    );
  }

  /**
   * Owners edit their drafts. Moderators edit published images, and review someone else's draft instead of editing it.
   */
  canManage(topoImage: TopoImage): boolean {
    if (topoImage.publicationStatus === 'draft') {
      return topoImage.createdById === this.currentUserId();
    }
    return this.viewerIsModerator();
  }

  /** Create and draw stay with the draft owner. Moderators and suggesters keep them on published images. */
  private canDrawLines(topoImage: TopoImage): boolean {
    if (topoImage.publicationStatus === 'draft') {
      return topoImage.createdById === this.currentUserId();
    }
    return this.canContributeTopo();
  }

  /** Reorder stays with the draft owner. On a published image it stays a moderator action. */
  private canReorderLines(topoImage: TopoImage): boolean {
    if (topoImage.publicationStatus === 'draft') {
      return topoImage.createdById === this.currentUserId();
    }
    return this.viewerIsModerator();
  }

  /** A moderator reviewing someone else's draft can open it for acceptance. */
  private canAcceptDraft(topoImage: TopoImage): boolean {
    return (
      this.viewerIsModerator() &&
      topoImage.publicationStatus === 'draft' &&
      topoImage.createdById !== this.currentUserId()
    );
  }

  /**
   * Owners delete their drafts. Moderators delete published images, not someone else's draft.
   */
  canDelete(topoImage: TopoImage): boolean {
    if (topoImage.publicationStatus === 'draft') {
      return topoImage.createdById === this.currentUserId();
    }
    return this.viewerIsModerator();
  }

  editTopoImage(topoImage: TopoImage) {
    if (
      this.viewerIsModerator() &&
      topoImage.publicationStatus === 'draft' &&
      topoImage.createdById !== this.currentUserId()
    ) {
      this.router.navigate(['/suggestions']);
      return;
    }
    this.router.navigate([
      '/topo',
      this.cragSlug,
      this.sectorSlug,
      this.areaSlug,
      'topo-images',
      topoImage.id,
      'edit',
    ]);
  }

  toggleArchive() {
    this.showArchive = !this.showArchive;
    this.refreshData();
  }

  /**
   * Loads the live wall in one request, or the first archive page.
   */
  refreshData() {
    if (this.showArchive) {
      this.liveWallArea = null;
      this.loadFirstPage();
      return;
    }
    if (this.liveWallArea !== this.areaSlug) {
      // The images on screen belong to the archive or to another area. They
      // must not stay when this load fails.
      this.liveWallArea = null;
      this.topoImages.set([]);
    }
    this.loadGeneration += 1;
    const generation = this.loadGeneration;
    this.currentPage = 1;
    this.hasNextPage = false;
    this.firstPageFailed = false;
    this.loading = LoadingState.LOADING;
    this.clearPinnedHighlight();
    this.areasService
      .getArea(this.areaSlug)
      .pipe(
        mergeMap((area) => {
          return forkJoin([
            this.topoImagesService.getTopoImages(this.areaSlug),
            this.ticksService.getTicks(null, null, area.id),
            this.isTodoService.getIsTodo(null, null, area.id),
          ]);
        }),
      )
      .subscribe({
        next: ([topoImages, ticks, isTodo]) => {
          if (generation !== this.loadGeneration) {
            return;
          }
          this.ticks.set(ticks);
          this.isTodo = isTodo;
          this.topoImages.set(topoImages);
          this.liveWallArea = this.areaSlug;
          this.sortTopoImages();
          this.loading = LoadingState.DEFAULT;
          this.ensureSortOptions();
          if (this.scrollTarget) {
            this.restoreScrollPosition();
          } else {
            this.scrollToAnchor();
          }
        },
        // Leave the loading state, or the skeleton and the disabled toolbar
        // stay for good.
        error: () => {
          if (generation !== this.loadGeneration) {
            return;
          }
          // Images of an earlier load stay on screen when a reload fails.
          this.firstPageFailed = !this.topoImages().length;
          this.loading = LoadingState.DEFAULT;
        },
      });
  }

  loadFirstPage() {
    // Restart even when a previous request is still in flight (archive toggle, area change).
    resetPaginatedList(this);
    this.loadNextPage();
  }

  /**
   * Loads the next page of archived topo images.
   */
  loadNextPage() {
    const page = beginPaginatedPageLoad(this, () => {
      this.topoImages.set([]);
    });
    if (page === null) {
      return;
    }
    if (page === 1) {
      this.loadGeneration += 1;
      this.clearPinnedHighlight();
    }
    const generation = this.loadGeneration;
    const params: ApiQueryParams = {
      archived: '1',
      page: this.currentPage,
      per_page: this.archivePageSize,
      order_direction: this.sortOrder === -1 ? 'desc' : 'asc',
    };
    const images$ = this.topoImagesService.getTopoImagesPaginated(
      this.areaSlug,
      params,
    );
    const request$ =
      page === 1
        ? this.areasService.getArea(this.areaSlug).pipe(
            mergeMap((area) =>
              forkJoin([
                images$,
                this.ticksService.getTicks(null, null, area.id),
                this.isTodoService.getIsTodo(null, null, area.id),
              ]),
            ),
            map(([images, ticks, isTodo]) => ({ images, ticks, isTodo })),
          )
        : images$.pipe(
            map((images) => ({ images, ticks: null, isTodo: null })),
          );

    request$.subscribe({
      next: ({ images, ticks, isTodo }) => {
        if (generation !== this.loadGeneration) {
          return;
        }
        this.topoImages.set([...this.topoImages(), ...images.items]);
        if (ticks) {
          this.ticks.set(ticks);
        }
        if (isTodo) {
          this.isTodo = isTodo;
        }
        completePaginatedPageLoad(this, images.hasNext);
        this.ensureSortOptions();
        if (page === 1) {
          if (this.scrollTarget) {
            this.restoreScrollPosition();
          } else {
            this.scrollToAnchor();
          }
        }
      },
      error: () => {
        if (generation !== this.loadGeneration) {
          return;
        }
        failPaginatedPageLoad(this);
      },
    });
  }

  restoreScrollPosition() {
    if (this.scrollTarget && this.loading === LoadingState.DEFAULT) {
      // CDR not working as expected here because topo image is using setTimeout because of konva bug...
      // So I have to use setTimeout too
      setTimeout(() => {
        this.viewportScroller.scrollToPosition(this.scrollTarget.position);
        this.scrollTarget = null;
      });
    }
  }

  /**
   * Scrolls the topo image identified by the URL fragment to the top.
   *
   * Canvases grow after the first paint and again when the photo decodes,
   * which pushes the target down. Keep pulling it back until that settles,
   * unless the user starts scrolling.
   */
  scrollToAnchor() {
    this.stopAnchorScroll?.();
    this.stopAnchorScroll = null;

    if (this.showArchive) {
      return;
    }

    const fragment = this.route.snapshot.fragment;
    if (!fragment) {
      return;
    }

    let timer = 0;
    let attempts = 0;
    const stop = () => {
      window.clearInterval(timer);
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      if (this.stopAnchorScroll === stop) {
        this.stopAnchorScroll = null;
      }
    };
    timer = window.setInterval(() => {
      attempts += 1;
      const element = document.getElementById(fragment);
      if (!element || attempts > 25) {
        stop();
        return;
      }
      const top = element.getBoundingClientRect().top;
      if (Math.abs(top) > 2) {
        window.scrollBy(0, top);
      }
    }, 200);
    this.stopAnchorScroll = stop;

    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
  }

  openVideo(event: MouseEvent, line: Line) {
    event.preventDefault();
    event.stopPropagation();
    if (!line.videos?.length) {
      return;
    }
    void this.router.navigateByUrl(
      `/topo/${this.cragSlug}/${this.sectorSlug}/${this.areaSlug}/${line.slug}/videos`,
    );
  }

  openComments(event: MouseEvent, line: Line) {
    event.preventDefault();
    event.stopPropagation();
    void this.router.navigateByUrl(
      `/topo/${this.cragSlug}/${this.sectorSlug}/${this.areaSlug}/${line.slug}/comments`,
    );
  }

  /**
   * Sets the sort field and order.
   * @param event Sort change event.
   */
  onSortChange(option: { value: string }) {
    const value = option?.value ?? '';
    if (value.indexOf('!') === 0) {
      this.sortOrder = 1;
      this.sortField = value.substring(1, value.length);
    } else {
      this.sortOrder = -1;
      this.sortField = value;
    }
    if (this.showArchive) {
      this.loadFirstPage();
    } else {
      this.sortTopoImages();
    }
  }

  private sortTopoImages() {
    if (!this.topoImages() || !this.sortField || this.showArchive) {
      return;
    }
    const field = this.sortField as keyof TopoImage;
    const order = this.sortOrder;
    this.topoImages.set(
      [...this.topoImages()].sort((left, right) => {
        const leftValue = left[field];
        const rightValue = right[field];
        const result =
          typeof leftValue === 'string' || typeof rightValue === 'string'
            ? String(leftValue ?? '').localeCompare(String(rightValue ?? ''))
            : (Number(leftValue) || 0) - (Number(rightValue) || 0);
        return result * order;
      }),
    );
  }

  private ensureSortOptions() {
    if (this.sortOptions()?.length) {
      return;
    }
    this.sortOptions.set([
      {
        label: this.translocoService.translate(marker('sortAscending')),
        value: '!orderIndex',
      },
      {
        label: this.translocoService.translate(marker('sortDescending')),
        value: 'orderIndex',
      },
    ]);
    this.sortKey = this.sortOptions()[0];
    this.cdr.markForCheck();
  }

  /**
   * Opens the overflow menu for one topo image.
   */
  prepareTopoImageActions(event: Event, topoImage: TopoImage) {
    this.actionAnchor = event.currentTarget ?? event.target;
    this.topoImageActionItems = this.buildTopoImageActionItems(topoImage);
  }

  runMenuCommand(
    item: { command?: (event?: { originalEvent?: Event }) => void },
    event?: Event | void,
  ) {
    item.command?.({
      originalEvent: event instanceof Event ? event : undefined,
    });
  }

  menuIcon(icon?: string): string {
    const value = icon ?? '';
    if (value.includes('trash')) return 'lucideTrash2';
    if (value.includes('external-link')) return 'lucideExternalLink';
    if (value.includes('angle-up')) return 'lucideChevronUp';
    if (value.includes('angle-down')) return 'lucideChevronDown';
    if (value.includes('angle-right')) return 'lucideChevronRight';
    if (value.includes('plus')) return 'lucidePlus';
    if (value.includes('share')) return 'lucideShare2';
    if (value.includes('sort')) return 'lucideArrowUpDown';
    if (value.includes('check')) return 'lucideCheck';
    if (value.includes('pencil')) return 'lucidePencil';
    if (value.includes('undo')) return 'lucideUndo2';
    if (value.includes('hammer')) return 'lucideArchive';
    return 'lucideEllipsisVertical';
  }

  private buildTopoImageActionItems(topoImage: TopoImage): ActionMenuItem[] {
    const archived = topoImage.publicationStatus === 'archived';
    const items: ActionMenuItem[] = [];

    if (this.canDrawLines(topoImage)) {
      items.push(
        {
          id: 'edit-line-paths',
          label: this.translocoService.translate(
            this.viewerIsModerator()
              ? marker('topoImage.topoImageList.editLinePathsButtonLabel')
              : marker('topoImage.topoImageList.suggestLinePathsButtonLabel'),
          ),
          icon: 'pi pi-fw pi-share-alt',
          command: () => {
            void this.router.navigate([
              '/topo',
              this.cragSlug,
              this.sectorSlug,
              this.areaSlug,
              'topo-images',
              topoImage.id,
              'edit-line-paths',
            ]);
          },
        },
        {
          id: 'create-line',
          label: this.translocoService.translate(
            this.viewerIsModerator()
              ? marker('topoImage.topoImageList.createLineButtonLabel')
              : marker('topoImage.topoImageList.suggestLineButtonLabel'),
          ),
          icon: 'pi pi-fw pi-plus',
          command: () => {
            void this.router.navigate(
              [
                '/topo',
                this.cragSlug,
                this.sectorSlug,
                this.areaSlug,
                'create-line',
              ],
              { queryParams: { drawOnTopoImage: topoImage.id } },
            );
          },
        },
      );
    }

    if (this.canReorderLines(topoImage)) {
      items.push({
        id: 'reorder-line-paths',
        label: this.translocoService.translate(
          marker('topoImage.topoImageList.reorderLinePathsButtonLabel'),
        ),
        icon: 'pi pi-fw pi-sort',
        disabled: (topoImage.linePaths?.length ?? 0) < 2,
        command: () => {
          this.reorderLinePaths(topoImage);
        },
      });
    }

    if (this.canAcceptDraft(topoImage)) {
      items.push({
        id: 'accept-draft',
        label: this.translocoService.translate(marker('suggestions.review')),
        icon: 'pi pi-fw pi-check',
        command: () => {
          this.editTopoImage(topoImage);
        },
      });
    }

    if (this.canManage(topoImage)) {
      items.push({
        id: 'edit-topo-image',
        label: this.translocoService.translate(
          marker('topoImage.topoImageList.editTopoImageButtonLabel'),
        ),
        icon: 'pi pi-fw pi-pencil',
        command: () => {
          this.editTopoImage(topoImage);
        },
      });
    }

    const destructive: ActionMenuItem[] = [];
    if (this.canArchive(topoImage)) {
      destructive.push({
        id: 'archive-topo-image',
        label: this.translocoService.translate(
          archived
            ? marker('archiveButton.unarchive')
            : marker('archiveButton.archive'),
        ),
        icon: archived ? 'pi pi-fw pi-undo' : 'pi pi-fw pi-hammer',
        command: (menuEvent) => {
          this.confirmArchiveTopoImage(
            this.actionConfirmEvent(menuEvent.originalEvent),
            topoImage,
          );
        },
      });
    }
    if (this.canDelete(topoImage)) {
      destructive.push({
        id: 'delete-topo-image',
        label: this.translocoService.translate(
          marker('topoImage.topoImageList.deleteTopoImageButtonLabel'),
        ),
        icon: 'pi pi-fw pi-trash',
        styleClass: 'topo-image-menu-danger',
        command: (menuEvent) => {
          this.confirmDeleteTopoImage(
            this.actionConfirmEvent(menuEvent.originalEvent),
            topoImage,
          );
        },
      });
    }
    if (items.length > 0 && destructive.length > 0) {
      items.push({ separator: true });
    }
    items.push(...destructive);
    return items;
  }

  /** Archive is a gym-mode moderator action, and drafts cannot be archived. */
  private canArchive(topoImage: TopoImage): boolean {
    return (
      this.viewerIsModerator() &&
      this.gymMode &&
      (topoImage.publicationStatus === 'published' ||
        topoImage.publicationStatus === 'archived')
    );
  }

  private actionConfirmEvent(fallback: Event | undefined): Event {
    if (this.actionAnchor) {
      return { target: this.actionAnchor } as Event;
    }
    return fallback ?? new Event('click');
  }

  /**
   * Asks whether linked lines should be archived together with the image.
   */
  confirmArchiveTopoImage(event: Event, topoImage: TopoImage) {
    this.confirmDialog.open({
      title: this.translocoService.translate(marker('archive.confirmTitle')),
      message: this.translocoService.translate(
        topoImage.publicationStatus === 'archived'
          ? marker('archive.askAlsoUnArchiveLines')
          : marker('archive.askAlsoArchiveLines'),
      ),
      acceptLabel: this.translocoService.translate(
        marker('archive.yesWithLines'),
      ),
      rejectLabel: this.translocoService.translate(
        marker('archive.noWithoutLines'),
      ),
      accept: () => {
        this.archiveTopoImage(topoImage, true);
      },
      reject: () => {
        this.archiveTopoImage(topoImage, false);
      },
      destructive: false,
    });
  }

  private archiveTopoImage(topoImage: TopoImage, cascadeToLines: boolean) {
    const previous = topoImage.publicationStatus;
    const nextArchived = previous !== 'archived';
    topoImage.publicationStatus = nextArchived ? 'archived' : 'published';
    this.archiveService
      .changeTopoImageArchived(topoImage, cascadeToLines)
      .subscribe({
        next: () => {
          this.store.dispatch(
            toastNotification(nextArchived ? 'ARCHIVED' : 'UNARCHIVED'),
          );
        },
        error: () => {
          topoImage.publicationStatus = previous;
          this.store.dispatch(
            toastNotification(
              nextArchived ? 'ARCHIVED_ERROR' : 'UNARCHIVED_ERROR',
            ),
          );
        },
      });
  }

  /**
   * Asks if the line should really get deleted.
   * @param event Click event.
   * @param topoImage Topo image to delete.
   */
  confirmDeleteTopoImage(event: Event, topoImage: TopoImage) {
    this.confirmDialog.open({
      message: this.translocoService.translate(
        marker('topoImage.askReallyWantToDeleteTopoImage'),
      ),
      acceptLabel: this.translocoService.translate(
        marker('topoImage.yesDelete'),
      ),
      rejectLabel: this.translocoService.translate(
        marker('topoImage.noDontDelete'),
      ),
      accept: () => {
        this.deleteTopoImage(topoImage);
      },
      destructive: true,
    });
  }

  /**
   * Deletes the line.
   * @param topoImage The topo image that is deleted.
   */
  public deleteTopoImage(topoImage: TopoImage) {
    topoImage.loadingState = LoadingState.LOADING;
    this.topoImages.set([...this.topoImages()]);
    this.topoImagesService.deleteTopoImage(this.areaSlug, topoImage).subscribe({
      next: () => {
        this.store.dispatch(toastNotification('TOPO_IMAGE_DELETED'));
        this.topoImages().splice(this.topoImages().indexOf(topoImage), 1);
        this.topoImages.set([...this.topoImages()]);
        topoImage.loadingState = LoadingState.DEFAULT;
      },
      // The image is still there, so its menu must work again.
      error: () => {
        topoImage.loadingState = LoadingState.DEFAULT;
        this.topoImages.set([...this.topoImages()]);
      },
    });
  }

  /**
   * Asks if the line path should really get deleted.
   * @param event Click event.
   * @param linePath Line path to delete.
   * @param topoImage that the line path was assigned to.
   */
  confirmDeleteLinePath(
    event: Event,
    linePath: LinePath,
    topoImage: TopoImage,
  ) {
    event.stopPropagation();
    event.preventDefault();
    this.confirmDialog.open({
      message: this.translocoService.translate(
        marker('topoImage.askReallyWantToDeleteLinePath'),
      ),
      acceptLabel: this.translocoService.translate(
        marker('topoImage.yesDelete'),
      ),
      rejectLabel: this.translocoService.translate(
        marker('topoImage.noDontDelete'),
      ),
      accept: () => {
        this.deleteLinePath(linePath, topoImage);
      },
      destructive: true,
    });
  }

  /**
   * Deletes the line path.
   * @param linePath The line path that is deleted.
   * @param topoImage The topo image the line path belonged to.
   */
  public deleteLinePath(linePath: LinePath, topoImage: TopoImage) {
    linePath.loadingState = LoadingState.LOADING;
    this.topoImages.set([...this.topoImages()]);
    this.linePathsService.deleteLinePath(linePath).subscribe({
      next: () => {
        this.store.dispatch(toastNotification('LINE_PATH_DELETED'));
        topoImage.linePaths.splice(topoImage.linePaths.indexOf(linePath), 1);
        this.topoImages.set([...this.topoImages()]);
        linePath.konvaLine?.destroy();
        linePath.konvaTabuShapes?.forEach((shape) => shape.destroy());
        linePath.konvaRect?.destroy();
        linePath.konvaText?.destroy();
        linePath.konvaNumberGroup?.destroy();
        linePath.loadingState = LoadingState.DEFAULT;
      },
      // The line path is still there, so its button must work again.
      error: () => {
        linePath.loadingState = LoadingState.DEFAULT;
        this.topoImages.set([...this.topoImages()]);
      },
    });
  }

  primaryLinePaths(topoImage: TopoImage): LinePath[] {
    return primaryTopoLinePaths(topoImage.linePaths);
  }

  variantLinePaths(topoImage: TopoImage): LinePath[] {
    return variantTopoLinePaths(topoImage.linePaths);
  }

  variantCount(topoImage: TopoImage): number {
    return variantTopoLinePaths(topoImage.linePaths).length;
  }

  /** Mixed images can collapse variants. An image of only variants cannot. */
  canHideVariants(topoImage: TopoImage): boolean {
    return topoImageCanHideVariants(topoImage.linePaths);
  }

  variantsExpanded(topoImage: TopoImage): boolean {
    return this.expandedVariantImageIds.has(topoImage.id);
  }

  /** Variants are listed when opened, or when the image has nothing else to show. */
  variantsShown(topoImage: TopoImage): boolean {
    return (
      this.variantCount(topoImage) > 0 &&
      (!this.canHideVariants(topoImage) || this.variantsExpanded(topoImage))
    );
  }

  toggleVariants(topoImage: TopoImage): void {
    if (this.variantsExpanded(topoImage)) {
      this.expandedVariantImageIds.delete(topoImage.id);
      return;
    }
    this.expandedVariantImageIds.add(topoImage.id);
  }

  /** Same label as on the image: 1, 2, 3… for lines and V1, V2… for variants. */
  lineNumber(linePath: LinePath, topoImage: TopoImage): string {
    return topoLinePathDisplayNumbers(topoImage.linePaths).get(linePath) ?? '1';
  }

  lineHref(linePath: LinePath): string {
    const url = this.router.serializeUrl(
      this.router.createUrlTree([
        '/topo',
        this.cragSlug,
        this.sectorSlug,
        this.areaSlug,
        linePath.line.slug,
      ]),
    );
    return this.location.prepareExternalUrl(url);
  }

  /**
   * Follows the line link. Modified clicks keep the browser's new-tab behavior.
   * A click right after a long-press is ignored.
   */
  openLine(event: MouseEvent, linePath: LinePath) {
    if (Date.now() < this.suppressLineNavigationUntil) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    void this.router.navigate([
      '/topo',
      this.cragSlug,
      this.sectorSlug,
      this.areaSlug,
      linePath.line.slug,
    ]);
  }

  openLineMenu(event: MouseEvent, linePath: LinePath, topoImage: TopoImage) {
    event.preventDefault();
    event.stopPropagation();
    if (window.matchMedia('(pointer: coarse)').matches) {
      this.suppressLineNavigationUntil = Date.now() + 400;
      this.swallowFollowingClick();
    }
    this.lineActionItems = buildLineContextMenuItems(
      {
        loggedIn: this.currentUserId() !== null,
        softGating: this.softGating,
        isTodo: this.isTodo.has(linePath.line.id),
        ticked: this.ticks().has(linePath.line.id),
        highlighted: this.isLinePinned(linePath),
        publicationStatus: linePath.line.publicationStatus,
        gymMode: this.gymMode,
        gradeValue: this.displayUserGrades
          ? linePath.line.userGradeValue
          : linePath.line.authorGradeValue,
      },
      this.lineMenuLabels(),
      {
        openInNewTab: () => {
          window.open(this.lineHref(linePath), '_blank', 'noopener');
        },
        addTodo: (priority) => this.addLineTodo(linePath.line, priority),
        openTodoList: () => {
          void this.router.navigate(['/todos']);
        },
        tick: () =>
          openTickDialog(
            this.dialogService,
            this.store,
            this.translocoService,
            this.router,
            linePath.line,
          ),
        toggleHighlight: () => this.togglePinnedHighlight(linePath, topoImage),
      },
    );
    openContextMenuAt(
      this.lineMenuTrigger,
      event,
      this.contextMenuPoint(event),
    );
  }

  onLineEnter(event: PointerEvent, linePath: LinePath, topoImage: TopoImage) {
    if (!isLineHoverPointer(event.pointerType)) {
      return;
    }
    if (this.hoveredLinePath && this.hoveredLinePath !== linePath) {
      if (this.pinnedHighlight?.linePath !== this.hoveredLinePath) {
        this.unhighlightLinePath(this.hoveredLinePath);
      }
    }
    if (this.pinnedHighlight && this.pinnedHighlight.linePath !== linePath) {
      this.unhighlightLinePath(this.pinnedHighlight.linePath);
    }
    this.hoveredLinePath = linePath;
    this.highlightLinePath(linePath, topoImage);
  }

  onLineLeave(event: PointerEvent, linePath: LinePath) {
    if (!isLineHoverPointer(event.pointerType)) {
      return;
    }
    if (this.hoveredLinePath === linePath) {
      this.hoveredLinePath = null;
    }
    if (this.pinnedHighlight?.linePath !== linePath) {
      this.unhighlightLinePath(linePath);
    }
    if (this.pinnedHighlight && this.pinnedHighlight.linePath !== linePath) {
      this.highlightLinePath(
        this.pinnedHighlight.linePath,
        this.pinnedHighlight.topoImage,
      );
    }
  }

  isLinePinned(linePath: LinePath): boolean {
    return this.pinnedHighlight?.linePath === linePath;
  }

  /**
   * Highlights the passes line path on the topo image.
   * @param linePath Line path to highlight.
   * @param topoImage Topo image that the path is a part of. Needed for getting the correct z-index.
   */
  highlightLinePath(linePath: LinePath, topoImage: TopoImage) {
    if (
      !linePath.konvaLine &&
      !linePath.konvaNumberGroup &&
      !linePath.konvaTabuShapes?.length
    ) {
      return;
    }
    topoLinePaint$(this.store, this.scalesService, linePath.line)
      .pipe(take(1))
      .subscribe((paint) => {
        if (linePath.konvaLine) {
          linePath.konvaLine.fill(paint.highlight);
          linePath.konvaLine.stroke(paint.highlight);
          linePath.konvaLine.zIndex(topoImage.linePaths.length);
          linePath.konvaFocusLayer.add(linePath.konvaLine);
        }
        linePath.konvaRect?.fill(paint.highlight);
        linePath.konvaText?.fill(paint.highlightText);
        if (linePath.konvaNumberGroup) {
          linePath.konvaFocusLayer.add(linePath.konvaNumberGroup);
        }
        linePath.konvaTabuShapes?.forEach((shape) => {
          shape.visible(true);
          linePath.konvaFocusLayer.add(shape);
          shape.moveToBottom();
        });
      });
  }

  /**
   * Un-highlights the passed line path.
   * @param linePath Line path to un-highlight.
   */
  unhighlightLinePath(linePath: LinePath) {
    if (
      !linePath.konvaLine &&
      !linePath.konvaNumberGroup &&
      !linePath.konvaTabuShapes?.length
    ) {
      return;
    }
    topoLinePaint$(this.store, this.scalesService, linePath.line)
      .pipe(take(1))
      .subscribe((paint) => {
        if (linePath.konvaLine) {
          linePath.konvaLine.fill(paint.color);
          linePath.konvaLine.stroke(paint.color);
          linePath.konvaLine.zIndex(1); // 0 is the BG image
          linePath.konvaLineLayer.add(linePath.konvaLine);
        }
        linePath.konvaRect?.fill(paint.color);
        linePath.konvaText?.fill(paint.text);
        if (linePath.konvaNumberGroup) {
          linePath.konvaNumberLayer.add(linePath.konvaNumberGroup);
        }
        linePath.konvaTabuShapes?.forEach((shape) => {
          linePath.konvaLineLayer.add(shape);
          shape.moveToBottom();
          shape.moveUp();
          if (linePath.tabuHoldsHiddenUntilHover) {
            shape.visible(false);
          }
        });
      });
  }

  /**
   * Opens the reordering dialog for the topo images.
   */
  reorderTopoImages() {
    this.ref = this.dialogService.open(OrderItemsComponent, {
      title: this.translocoService.translate(
        marker('reorderTopoImagesDialogTitle'),
      ),
      contentClass: 'sm:max-w-lg',
      context: {
        items: this.topoImages(),
        itemsName: this.translocoService.translate(
          marker('reorderTopoImagesDialogItemsName'),
        ),
        callback: this.topoImagesService.updateTopoImageOrder.bind(
          this.topoImagesService,
        ),
        slugParameter: this.areaSlug,
        showImage: true,
      },
    });
    this.ref.closed$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.refreshData();
    });
  }

  /**
   * Opens the reordering dialog for the line paths.
   *
   * @param topoImage Topo image for which to order the lines.
   */
  reorderLinePaths(topoImage: TopoImage) {
    this.ref = this.dialogService.open(OrderItemsComponent, {
      title: this.translocoService.translate(
        marker('reorderLinePathsDialogTitle'),
      ),
      contentClass: 'sm:max-w-lg',
      context: {
        items: topoImage.linePaths,
        itemsName: this.translocoService.translate(
          marker('reorderLinePathsDialogItemsName'),
        ),
        callback: this.linePathsService.updateLinePathOrder.bind(
          this.linePathsService,
        ),
        slugParameter: topoImage.id,
        showLinePathLineName: true,
      },
    });
    this.ref.closed$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.refreshData();
    });
  }

  private togglePinnedHighlight(linePath: LinePath, topoImage: TopoImage) {
    if (this.pinnedHighlight?.linePath === linePath) {
      this.pinnedHighlight = null;
      if (this.hoveredLinePath !== linePath) {
        this.unhighlightLinePath(linePath);
      }
      return;
    }
    if (
      this.pinnedHighlight &&
      this.pinnedHighlight.linePath !== this.hoveredLinePath
    ) {
      this.unhighlightLinePath(this.pinnedHighlight.linePath);
    }
    this.pinnedHighlight = { linePath, topoImage };
    this.highlightLinePath(linePath, topoImage);
    document
      .getElementById(`topo-image-${topoImage.id}`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  private addLineTodo(line: Line, priority: TodoPriority) {
    this.todosService.createTodo(line, priority).subscribe({
      next: () => {
        this.store.dispatch(todoAdded({ todoLineId: line.id }));
        this.store.dispatch(toastNotification('TODO_ADDED'));
      },
      error: () => {
        this.store.dispatch(toastNotification('TODO_ADD_ERROR'));
      },
    });
  }

  private lineMenuLabels(): LineContextMenuLabels {
    const translate = (key: string) => this.translocoService.translate(key);
    return {
      openInNewTab: translate(marker('topoImage.topoImageList.openInNewTab')),
      addTodo: translate(marker('todoButton.addTodo')),
      onTodoList: translate(marker('todoButton.onTodoList')),
      highPriority: translate(marker('todos.priorityButton.highPriority')),
      mediumPriority: translate(marker('todos.priorityButton.mediumPriority')),
      lowPriority: translate(marker('todos.priorityButton.lowPriority')),
      addAscent: translate(marker('tickButton.addAscent')),
      lineClimbed: translate(marker('tickButton.lineClimbed')),
      highlightOnImage: translate(
        marker('topoImage.topoImageList.highlightOnImage'),
      ),
      removeHighlight: translate(
        marker('topoImage.topoImageList.removeHighlight'),
      ),
    };
  }

  private clearPinnedHighlight() {
    this.pinnedHighlight = null;
    this.hoveredLinePath = null;
  }

  /**
   * Drops the click that a long-press can emit on the menu item under the finger.
   */
  private swallowFollowingClick() {
    const until = this.suppressLineNavigationUntil;
    const stop = (event: Event) => {
      document.removeEventListener('click', stop, true);
      if (Date.now() < until) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('click', stop, true);
  }

  /**
   * The menu is placed at client coordinates. A touch context menu sometimes
   * only has the touch point.
   */
  private contextMenuPoint(event: MouseEvent): { x: number; y: number } {
    if (event.clientX || event.clientY) {
      return { x: event.clientX, y: event.clientY };
    }
    const touchEvent = event as MouseEvent & {
      touches?: TouchList;
      changedTouches?: TouchList;
    };
    const touch = touchEvent.touches?.[0] ?? touchEvent.changedTouches?.[0];
    return { x: touch?.clientX ?? 0, y: touch?.clientY ?? 0 };
  }

  protected readonly highlightColor = highlightColor;
}
