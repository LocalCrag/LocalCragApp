import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  Input,
  OnChanges,
  OnInit,
  signal,
  SimpleChanges,
  ViewEncapsulation,
} from '@angular/core';
import { AsyncPipe, NgClass } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AscentsService } from '../../../services/crud/ascents.service';
import { ApiQueryParams } from '../../../utility/http/query-params';
import { Ascent } from '../../../models/ascent';
import { Video } from '../../../models/video';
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
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { UpgradePipe } from '../pipes/upgrade.pipe';
import { DowngradePipe } from '../pipes/downgrade.pipe';
import { ConsensusGradePipe } from '../pipes/consensus-grade.pipe';
import { Store } from '@ngrx/store';
import { scaleChoiceLabel } from '../../../utility/grade/scale-choice-label';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { selectGymMode } from '../../../ngrx/selectors/instance-settings.selectors';
import { AscentFormComponent } from '../ascent-form/ascent-form.component';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { reloadAfterAscent } from '../../../ngrx/actions/ascent.actions';
import { Actions, ofType } from '@ngrx/effects';

import { User } from '../../../models/user';
import { GradeRangeSliderComponent } from '../../shared/components/grade-range-slider/grade-range-slider.component';
import { TopoHierarchyBreadcrumbsComponent } from '../../shared/components/topo-hierarchy-breadcrumbs/topo-hierarchy-breadcrumbs.component';
import { ScalesService } from '../../../services/crud/scales.service';
import { LineType } from '../../../enums/line-type';
import { RegionService } from '../../../services/crud/region.service';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LcInfiniteScrollDirective } from '../../shared/directives/infinite-scroll.directive';
import { AscentListSkeletonComponent } from '../ascent-list-skeleton/ascent-list-skeleton.component';
import { DatePipe } from '../../shared/pipes/date.pipe';
import { TranslateSpecialGradesPipe } from '../../shared/pipes/translate-special-grades.pipe';
import { LineGradePipe } from '../../shared/pipes/line-grade.pipe';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { take } from 'rxjs/operators';
import { LanguageService } from '../../../services/core/language.service';
import { SocialInteractionWrapperComponent } from '../../reactions/social-interaction-wrapper/social-interaction-wrapper.component';
import { CommentsDialogComponent } from '../../comments/comments-dialog/comments-dialog.component';
import { AscentVideoMarksComponent } from './ascent-video-marks/ascent-video-marks.component';
import {
  openAscentVideoModerationDialog,
  openAscentVideoRemovalDialog,
} from '../../line/ascent-video-moderation-dialog/ascent-video-moderation-dialog.component';
import { RemoveFaDialogComponent } from '../remove-fa-dialog/remove-fa-dialog.component';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { MenuItem } from '../../shared/models/menu-item';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import {
  lucideCalendar,
  lucideCheck,
  lucideChevronsDown,
  lucideChevronsUp,
  lucideEllipsisVertical,
  lucideInfo,
  lucidePencil,
  lucideStar,
  lucideTrash,
  lucideVideo,
} from '@ng-icons/lucide';
import { lucideNameFromPrimeIcon } from '../../shared/utils/prime-icon';

interface SelectItem<T = any> {
  label?: string;
  value?: T;
  [key: string]: any;
}

import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmToggle } from '@spartan-ng/helm/toggle';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-ascent-list',
  imports: [
    LoadingButtonComponent,
    ...HlmSelectImports,
    HlmToggle,
    ...HlmDropdownMenuImports,
    TranslocoDirective,
    FormsModule,
    NgClass,
    AsyncPipe,
    UserAvatarComponent,
    UpgradePipe,
    DowngradePipe,
    ConsensusGradePipe,
    GradeRangeSliderComponent,
    RouterLink,
    LcInfiniteScrollDirective,
    AscentListSkeletonComponent,
    DatePipe,
    TranslateSpecialGradesPipe,
    LineGradePipe,
    SocialInteractionWrapperComponent,
    TopoHierarchyBreadcrumbsComponent,
    AscentVideoMarksComponent,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    HlmBadge,
    NgIcon,
    LoadErrorComponent,
  ],
  templateUrl: './ascent-list.component.html',
  styleUrl: './ascent-list.component.scss',
  encapsulation: ViewEncapsulation.None,
  providers: [
    provideIcons({
      lucideCalendar,
      lucideCheck,
      lucideChevronsDown,
      lucideChevronsUp,
      lucideEllipsisVertical,
      lucideInfo,
      lucidePencil,
      lucideStar,
      lucideTrash,
      lucideVideo,
    }),
  ],
})
export class AscentListComponent
  implements OnInit, OnChanges, PaginatedListView
{
  private confirmDialog = inject(ConfirmDialogService);
  readonly menuIcon = lucideNameFromPrimeIcon;

  @Input() user: User;
  @Input() cragId: string;
  @Input() sectorId: string;
  @Input() areaId: string;
  @Input() lineId: string;
  @Input() disableGradeOrderAndFiltering = false;
  /**
   * If true, the component will not start loading ascents until the parent component
   * sets the loading state to false. This is necessary as the parent needs to load e.g. the line to
   * pass the id to the ascent list component.
   */
  @Input() parentLoading = false;

  public loadingStates = LoadingState;
  public readonly ascents = signal<Ascent[] | undefined>(undefined);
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

  public minGradeValue = 0; // Skip project grades
  public readonly maxGradeValue = signal<number | null>(null);
  public gradeFilterRange = [this.minGradeValue, this.maxGradeValue()];
  public readonly orderOptions = signal<SelectItem[]>([]);
  public orderKey: SelectItem;
  public readonly orderDirectionOptions = signal<SelectItem[]>([]);
  public orderDirectionKey: SelectItem;
  public readonly gymMode = toSignal(inject(Store).select(selectGymMode), {
    initialValue: false,
  });
  public filterFlash = false;
  public filterFa = false;
  public filterWithKneepad = false;
  public toggleButtonDt = {
    checkedBackground: '{primary.500}',
    contentCheckedBackground: '{primary.500}',
    checkedColor: '{surface.0}',
  };
  public ascentActionItems: MenuItem[] = [];
  public clickedAscentForAction: Ascent;
  private readonly currentUser = signal<User | null>(null);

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

  private loadedGradeFilterRange: number[] = null;
  private regionGradesLoaded = false;
  private initialLoadStarted = false;
  private reloadWhenReady = false;
  /** From `?ascent=` mail/notification deep links; opens comments dialog when found. */
  private pendingAscentDeepLinkId: string | null = null;
  private deepLinkDialogOpened = false;
  private destroyRef = inject(DestroyRef);
  private ascentsService = inject(AscentsService);
  private dialogService = inject(HlmDialogService);
  private store = inject(Store);
  private actions$ = inject(Actions);
  private translocoService = inject(TranslocoService);
  private languageService = inject(LanguageService);
  protected scalesService = inject(ScalesService);
  private regionService = inject(RegionService);
  private cdr = inject(ChangeDetectorRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private gradeDistribution: any = null;

  ngOnChanges(changes: SimpleChanges) {
    const parentBecameReady =
      !!changes['parentLoading'] &&
      changes['parentLoading'].previousValue === true &&
      changes['parentLoading'].currentValue === false;

    if (changes['parentLoading']) {
      if (changes['parentLoading'].currentValue === true) {
        // Parent is reloading scope (e.g. line slug changed). Allow a fresh
        // bootstrap and show the built-in skeleton while waiting.
        this.initialLoadStarted = false;
        this.reloadWhenReady = false;
        this.ascents.set(undefined);
      }
      this.tryBootstrapList();
    }

    // Parent ascent routes reuse this component across param-only navigations (e.g. clicking a
    // notification jumps from one line’s ascents to another). Refetch when scope identity
    // changes. Skip the undefined→id hydration that shares a CD cycle with parentBecameReady
    // (bootstrap already fetched with the new id in that case).
    const scopeKeys = [
      'lineId',
      'cragId',
      'sectorId',
      'areaId',
      'user',
    ] as const;
    const scopeChanged = scopeKeys.some((key) => {
      const ch = changes[key];
      return ch && !ch.firstChange && ch.currentValue !== ch.previousValue;
    });
    if (scopeChanged) {
      const alreadyStarted = this.initialLoadStarted;
      this.tryBootstrapList();
      if (alreadyStarted && this.canBootstrap() && !parentBecameReady) {
        this.loadFirstPage();
      }
    }
  }

  ngOnInit() {
    this.buildOrderOptions();
    this.buildDirectionOptions();

    if (this.disableGradeOrderAndFiltering) {
      this.tryBootstrapList();
    } else {
      this.regionService.getRegionGrades().subscribe({
        next: (gradeDistribution) => {
          this.gradeDistribution = gradeDistribution;
          this.buildAvailableScales(gradeDistribution);
          this.regionGradesLoaded = true;
          this.tryBootstrapList();
          this.cdr.markForCheck();
        },
        error: () => {
          // The grades only feed the scale filter: list the ascents without
          // it instead of staying on the skeleton.
          this.regionGradesLoaded = true;
          this.tryBootstrapList();
          this.cdr.markForCheck();
        },
      });
    }

    this.store
      .select(selectCurrentUser)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => {
        this.currentUser.set(user);
      });

    this.languageService.renderedLanguage$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((rendered) => {
        if (!rendered) return;
        this.buildOrderOptions();
        this.buildDirectionOptions();
        if (this.gradeDistribution) {
          this.buildAvailableScalesFromCurrent();
        }
        this.cdr.markForCheck();
      });

    this.actions$
      .pipe(ofType(reloadAfterAscent), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loadFirstPage();
      });

    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const ascentId = params.get('ascent');
        if (ascentId !== this.pendingAscentDeepLinkId) {
          this.deepLinkDialogOpened = false;
        }
        this.pendingAscentDeepLinkId = ascentId;
        this.tryOpenAscentCommentsDeepLink();
      });
  }

  private canBootstrap(): boolean {
    if (this.parentLoading) {
      return false;
    }
    // Line ascents disable grade filters and must not fetch until lineId is set.
    // Without this, a race can bootstrap an unscoped first page before the parent
    // finishes loading the line.
    if (this.disableGradeOrderAndFiltering && !this.lineId) {
      return false;
    }
    return this.disableGradeOrderAndFiltering || this.regionGradesLoaded;
  }

  /** Fetch the first page once parent scope (and grade filters when used) are ready. */
  private tryBootstrapList(): void {
    if (this.initialLoadStarted || !this.canBootstrap()) {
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

  /** User changed the scale filter. */
  selectScale() {
    this.applyScaleBounds(() => {
      this.loadedGradeFilterRange = [...this.gradeFilterRange];
      this.loadFirstPage();
    });
  }

  private applyScaleBounds(onReady: () => void): void {
    if (this.disableGradeOrderAndFiltering || !this.scaleKey?.value) {
      this.maxGradeValue.set(null);
      this.gradeFilterRange = [0, null];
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
          this.gradeFilterRange = [0, this.maxGradeValue()];
          this.cdr.markForCheck();
          onReady();
        },
        error: () => {
          // Without the scale there is no grade range to filter by; the list
          // still loads for the selected scale.
          this.maxGradeValue.set(null);
          this.gradeFilterRange = [0, null];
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
    if (this.loading === this.loadingStates.LOADING) {
      this.reloadWhenReady = true;
      return;
    }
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
      this.ascents.set([]);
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
    if (
      !this.disableGradeOrderAndFiltering &&
      this.gradeFilterRange[1] !== null
    ) {
      params.min_grade = this.gradeFilterRange[0];
      params.max_grade = this.gradeFilterRange[1];
    }
    if (!this.disableGradeOrderAndFiltering && this.scaleKey?.value) {
      params.line_type = this.scaleKey.value.lineType;
      params.grade_scale = this.scaleKey.value.gradeScale;
    }
    if (this.filterFlash) {
      params.flash = true;
    }
    if (this.filterFa && !this.gymMode()) {
      params.fa = true;
    }
    if (this.filterWithKneepad) {
      params.with_kneepad = true;
    }
    if (this.user) {
      params.user_id = this.user.id;
    }
    if (this.cragId) {
      params.crag_id = this.cragId;
    }
    if (this.sectorId) {
      params.sector_id = this.sectorId;
    }
    if (this.areaId) {
      params.area_id = this.areaId;
    }
    if (this.lineId) {
      params.line_id = this.lineId;
    }
    this.ascentsService.getAscents(params).subscribe({
      next: (ascents) => {
        this.ascents.update((items) => [...(items ?? []), ...ascents.items]);
        completePaginatedPageLoad(this, ascents.hasNext);
        if (this.reloadWhenReady) {
          this.reloadWhenReady = false;
          this.loadFirstPage();
          return;
        }
        this.tryOpenAscentCommentsDeepLink();
      },
      error: () => {
        failPaginatedPageLoad(this);
        if (this.reloadWhenReady) {
          this.reloadWhenReady = false;
          this.loadFirstPage();
        }
      },
    });
  }

  editAscent(ascent: Ascent) {
    this.ref = this.dialogService.open(AscentFormComponent, {
      contentClass: 'sm:max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto',
      context: {
        ascent,
      },
    });
  }

  openAscentComments(ascent: Ascent) {
    this.ref = this.dialogService.open(CommentsDialogComponent, {
      title: this.translocoService.translate(
        marker('comments.ascentDialogTitle'),
      ),
      // max-w-none drops the shell's percentage cap, which otherwise stacks
      // with w-[calc(100vw-2rem)] and shrinks the composer on a phone.
      contentClass:
        'max-w-none sm:max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto',
      context: {
        object: ascent,
        commentCount: ascent.commentCount,
        onCountChange: (count: number) => {
          ascent.commentCount = count;
          const ascents = this.ascents();
          if (ascents) {
            this.ascents.set([...ascents]);
          }
        },
      },
    });
  }

  /**
   * Mail/notification deep links use `?ascent=<id>#<commentId>` on the line
   * ascents route. Open the comments dialog once that ascent is in the list.
   */
  private tryOpenAscentCommentsDeepLink(): void {
    if (!this.pendingAscentDeepLinkId || this.deepLinkDialogOpened) {
      return;
    }
    if (this.loading === this.loadingStates.LOADING) {
      return;
    }
    const ascents = this.ascents();
    if (!ascents) {
      return;
    }

    const ascent = ascents.find(
      (item) => item.id === this.pendingAscentDeepLinkId,
    );
    if (ascent) {
      this.deepLinkDialogOpened = true;
      this.openAscentComments(ascent);
      this.clearAscentDeepLinkQuery();
      return;
    }

    if (this.hasNextPage) {
      this.loadNextPage();
      return;
    }

    // Ascent not in this list (wrong scope / deleted) — drop the query param.
    this.pendingAscentDeepLinkId = null;
    this.clearAscentDeepLinkQuery();
  }

  private clearAscentDeepLinkQuery(): void {
    if (!this.route.snapshot.queryParamMap.has('ascent')) {
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ascent: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
      preserveFragment: true,
    });
  }

  confirmDeleteAscent(ascent: Ascent) {
    this.confirmDialog.open({
      message: this.translocoService.translate(
        marker('ascent.askReallyWantToDeleteAscent'),
      ),
      acceptLabel: this.translocoService.translate(marker('ascent.yesDelete')),
      rejectLabel: this.translocoService.translate(
        marker('ascent.noDontDelete'),
      ),
      destructive: true,
      accept: () => {
        this.deleteAscent(ascent);
      },
    });
  }

  public deleteAscent(ascent: Ascent) {
    this.ascentsService.deleteAscent(ascent).subscribe(() => {
      this.store.dispatch(toastNotification('ASCENT_DELETED'));
      this.store.dispatch(
        reloadAfterAscent({ ascendedLineId: ascent.line.id }),
      );
    });
  }

  public canShowAscentActions(ascent: Ascent): boolean {
    const currentUser = this.currentUser();
    if (!currentUser || !ascent.createdBy) {
      return false;
    }
    if (currentUser.id === ascent.createdBy.id) {
      return true;
    }
    if (currentUser.moderator && ascent.video) {
      return true;
    }
    return !!(currentUser.moderator && ascent.fa && !this.gymMode());
  }

  public openAscentActionsMenu(event: Event, ascent: Ascent): void {
    event.stopPropagation();
    this.clickedAscentForAction = ascent;
    this.ascentActionItems = this.buildAscentActionItemsFor(ascent);
  }

  public openAscentVideoDialog(ascent: Ascent): void {
    this.openAscentVideoChange(ascent, openAscentVideoModerationDialog);
  }

  public openRemoveAscentVideoDialog(ascent: Ascent): void {
    this.openAscentVideoChange(ascent, openAscentVideoRemovalDialog);
  }

  private openAscentVideoChange(
    ascent: Ascent,
    open: typeof openAscentVideoModerationDialog,
  ): void {
    const ref = open(this.dialogService, this.translocoService, {
      ascentId: ascent.id,
      video: ascent.video,
    });
    ref?.closed$.pipe(take(1)).subscribe((video: Video | null | undefined) => {
      if (video === undefined) {
        return;
      }
      ascent.video = video;
      const ascents = this.ascents();
      if (ascents) {
        this.ascents.set([...ascents]);
      }
    });
  }

  public openRemoveFaDialog(ascent: Ascent) {
    this.ref = this.dialogService.open(RemoveFaDialogComponent, {
      title: this.translocoService.translate(marker('ascent.removeFaTag')),
      contentClass: 'sm:max-w-lg',
      context: { ascent },
    });
  }

  private buildAscentActionItemsFor(ascent: Ascent): MenuItem[] {
    const items: MenuItem[] = [];
    const currentUser = this.currentUser();
    if (currentUser && ascent.createdBy?.id === currentUser.id) {
      items.push(
        {
          label: this.translocoService.translate('ascent.editAscent'),
          icon: 'pi pi-pencil',
          id: 'edit-ascent',
          command: () => {
            this.editAscent(this.clickedAscentForAction);
          },
        },
        {
          label: this.translocoService.translate('ascent.deleteAscent'),
          icon: 'pi pi-trash',
          id: 'delete-ascent',
          command: () => {
            this.confirmDeleteAscent(this.clickedAscentForAction);
          },
        },
      );
    }
    if (
      currentUser?.moderator &&
      ascent.video &&
      ascent.createdBy?.id !== currentUser.id
    ) {
      items.push(
        {
          label: this.translocoService.translate(
            marker('line.line.editAscentVideos'),
          ),
          icon: 'pi pi-video',
          id: 'edit-ascent-video',
          command: () => {
            this.openAscentVideoDialog(this.clickedAscentForAction);
          },
        },
        {
          label: this.translocoService.translate(
            marker('line.line.removeAscentVideo'),
          ),
          icon: 'pi pi-trash',
          id: 'remove-ascent-video',
          command: () => {
            this.openRemoveAscentVideoDialog(this.clickedAscentForAction);
          },
        },
      );
    }
    if (
      currentUser?.moderator &&
      ascent.fa &&
      !this.gymMode() &&
      ascent.createdBy?.id !== currentUser.id
    ) {
      items.push({
        label: this.translocoService.translate(marker('ascent.removeFaTag')),
        icon: 'pi pi-star',
        id: 'remove-fa-tag',
        command: () => {
          this.openRemoveFaDialog(this.clickedAscentForAction);
        },
      });
    }
    return items;
  }

  private buildOrderOptions() {
    const orderOptions: SelectItem[] = [
      {
        label: this.translocoService.translate(marker('orderByTimeCreated')),
        value: 'time_created',
      },
      {
        label: this.translocoService.translate(marker('orderByAscentDate')),
        value: 'ascent_date',
      },
    ];
    if (!this.disableGradeOrderAndFiltering) {
      orderOptions.push({
        label: this.translocoService.translate(marker('orderByGrade')),
        value: 'grade_value',
      });
    }
    this.orderOptions.set(orderOptions);
    this.orderKey = keepSelectedOption(orderOptions, this.orderKey);
  }

  private buildDirectionOptions() {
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

  protected readonly LineType = LineType;
}
