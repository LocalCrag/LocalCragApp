import {
  Component,
  DestroyRef,
  Input,
  OnChanges,
  OnInit,
  signal,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';
import { FormDirective } from '../../shared/forms/form.directive';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { LoadingState } from '../../../enums/loading-state';
import { select, Store } from '@ngrx/store';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { LinePath } from '../../../models/line-path';
import { LinePathsService } from '../../../services/crud/line-paths.service';
import { LinesService } from '../../../services/crud/lines.service';
import { Line } from '../../../models/line';
import { TopoImagesService } from '../../../services/crud/topo-images.service';
import { EMPTY, forkJoin, Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { waitForAuthState } from '../../../guards/wait-for-auth';
import { LinePathEditorComponent } from '../line-path-editor/line-path-editor.component';
import { Title } from '@angular/platform-browser';
import {
  TRANSLOCO_SCOPE,
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import {
  selectInstanceName,
  selectGymMode,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import { ScalesService } from '../../../services/crud/scales.service';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { LineGradePipe } from '../../shared/pipes/line-grade.pipe';
import { TopoLineColorPipe } from '../../shared/pipes/topo-line-color.pipe';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { TopoImage } from '../../../models/topo-image';
import { LineNumberBadgeComponent } from '../../shared/components/line-number-badge/line-number-badge.component';
import { sortLinePathsByOrderIndex } from '../../../utility/topo/line-path-numbering';
import {
  isPersistedLinePath,
  isSingleAnchorLinePath,
  minLinePathCoordinates,
} from '../../../utility/topo/line-path-anchors';
import { DrawMode } from '../../../utility/topo/line-path-draw-mode';
import { AsyncPipe } from '@angular/common';
import {
  CdkDragDrop,
  DragDropModule,
  moveItemInArray,
} from '@angular/cdk/drag-drop';
import { ItemOrder } from '../../../interfaces/item-order.interface';
import {
  cloneTabuAreaIds,
  cloneTabuAreas,
  isCompleteTabuPolygon,
  TabuArea,
  tabuAreaIdsEqual,
  tabuAreaIdsInCatalog,
  tabuAreasEqual,
  tabuPolygonHasKinks,
} from '../../../utility/topo/tabu-holds';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import {
  lucideBan,
  lucideCheck,
  lucideChevronDown,
  lucideChevronUp,
  lucideGripVertical,
  lucideInfo,
  lucideRefreshCw,
  lucideSave,
  lucideTrash2,
} from '@ng-icons/lucide';

interface LinePathDraft {
  line: Line;
  path: number[];
  tabuAreaIds: string[];
  tabuInProgress: number[];
  linePathId?: string;
  orderIndex: number;
}

/**
 * Form for drawing and editing line paths on a topo image.
 */
@Component({
  selector: 'lc-line-path-form',
  templateUrl: './line-path-form.component.html',
  styleUrl: './line-path-form.component.scss',
  imports: [
    LoadingButtonComponent,
    TranslocoDirective,
    TranslocoPipe,
    ReactiveFormsModule,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    LineGradePipe,
    TopoLineColorPipe,
    IfErrorDirective,
    LinePathEditorComponent,
    LineNumberBadgeComponent,
    AsyncPipe,
    DragDropModule,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    HlmCheckbox,
    ...HlmSelectImports,
    HlmBadge,
    NgIcon,
    LoadErrorComponent,
  ],
  providers: [
    { provide: TRANSLOCO_SCOPE, useValue: 'linePath' },
    provideIcons({
      lucideBan,
      lucideCheck,
      lucideChevronDown,
      lucideChevronUp,
      lucideGripVertical,
      lucideRefreshCw,
      lucideInfo,
      lucideSave,
      lucideTrash2,
    }),
  ],
})
export class LinePathFormComponent implements OnInit, OnChanges {
  @ViewChild(LinePathEditorComponent) linePathEditor: LinePathEditorComponent;

  @Input() selectedTopoImageId: string;
  @Input() embedded = false;

  public linePathForm: FormGroup;
  public readonly loadingState = signal(LoadingState.DEFAULT);
  /** The lines or the topo image could not be loaded. */
  public readonly loadFailed = signal(false);
  public loadingStates = LoadingState;
  public readonly lines = signal<Line[]>([]);
  public readonly noSelectableLines = signal(false);
  public selectedTopoImage: TopoImage;
  public readonly editorTopoImage = signal<TopoImage | undefined>(undefined);
  public draftPaths: Record<string, LinePathDraft> = {};
  public readonly orderedDrafts = signal<LinePathDraft[]>([]);
  public readonly linePathNumbers = signal(new Map<string, number>());
  public isMobile$: Observable<boolean>;
  public readonly selectedLineId = signal<string | undefined>(undefined);
  public readonly allTabuAreas = signal<TabuArea[]>([]);
  public editorDrawMode: DrawMode = 'line';
  public readonly editorTabuInProgress = signal<number[]>([]);
  public readonly canOnlyDrawOwnDrafts = signal(false);
  public gymMode = false;
  public tabuAreaIdsOnSkippedPaths = new Set<string>();

  private cragSlug: string;
  private sectorSlug: string;
  private areaSlug: string;
  private originalPaths: Record<string, number[]> = {};
  private originalTabuAreaIds: Record<string, string[]> = {};
  private originalTabuAreas: TabuArea[] = [];
  private skippedTabuAreas: TabuArea[] = [];
  private originalOrder: ItemOrder = {};
  private topoImageId: string;

  private fb = inject(FormBuilder);
  private store = inject(Store);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private title = inject(Title);
  private translocoService = inject(TranslocoService);
  private linesService = inject(LinesService);
  private topoImagesService = inject(TopoImagesService);
  private linePathsService = inject(LinePathsService);
  private destroyRef = inject(DestroyRef);

  protected scalesService = inject(ScalesService);

  ngOnInit() {
    this.store
      .select(selectGymMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((gymMode) => {
        this.gymMode = gymMode;
        const pathControl = this.linePathForm?.get('path');
        if (!pathControl) {
          return;
        }
        pathControl.setValidators([
          Validators.minLength(minLinePathCoordinates(gymMode)),
        ]);
        pathControl.updateValueAndValidity({ emitEvent: false });
        this.refreshOrderedDrafts();
      });
    this.isMobile$ = this.store.pipe(select(selectIsMobile));
    this.cragSlug = this.route.snapshot.paramMap.get('crag-slug');
    this.sectorSlug = this.route.snapshot.paramMap.get('sector-slug');
    this.areaSlug = this.route.snapshot.paramMap.get('area-slug');
    this.topoImageId =
      this.selectedTopoImageId ||
      this.route.snapshot.paramMap.get('topo-image-id');
    if (this.topoImageId || (this.areaSlug && this.selectedTopoImageId)) {
      this.refreshData();
    }
    if (!this.embedded) {
      this.store
        .select(selectInstanceName)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((instanceName) => {
          this.title.setTitle(
            `${this.translocoService.translate(marker('manageLinePathsBrowserTitle'))} - ${instanceName}`,
          );
        });
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    if (
      changes['selectedTopoImageId'] &&
      this.selectedTopoImageId &&
      this.areaSlug
    ) {
      this.topoImageId = this.selectedTopoImageId;
      this.refreshData();
    }
  }

  refreshData() {
    this.loadFailed.set(false);
    this.buildForm();
    this.loadingState.set(LoadingState.INITIAL_LOADING);
    this.draftPaths = {};
    this.originalPaths = {};
    this.originalTabuAreaIds = {};
    this.originalTabuAreas = [];
    this.skippedTabuAreas = [];
    this.tabuAreaIdsOnSkippedPaths = new Set();
    this.originalOrder = {};
    this.orderedDrafts.set([]);
    this.noSelectableLines.set(false);
    this.allTabuAreas.set([]);
    this.editorDrawMode = 'line';
    this.editorTabuInProgress.set([]);
    const editorData$ = forkJoin([
      this.linesService.getLinesForLineEditor(this.areaSlug),
      this.topoImagesService.getTopoImage(this.topoImageId),
      waitForAuthState(this.store),
    ]).pipe(catchError((e) => this.failLoad(e)));
    editorData$.subscribe(([lines, topoImage, auth]) => {
      const user = auth.user;
      const isModerator = !!user?.moderator;
      const ownsDraft =
        topoImage.publicationStatus === 'draft' &&
        topoImage.createdById === user?.id;
      if (topoImage.publicationStatus === 'draft' && !ownsDraft) {
        this.loadingState.set(LoadingState.DEFAULT);
        if (isModerator) {
          void this.router.navigate(['/suggestions'], {
            queryParams: { topoImage: topoImage.id },
          });
        } else if (this.cragSlug && this.sectorSlug && this.areaSlug) {
          void this.router.navigate([
            '/topo',
            this.cragSlug,
            this.sectorSlug,
            this.areaSlug,
            'topo-images',
          ]);
        }
        return;
      }
      this.canOnlyDrawOwnDrafts.set(!isModerator);
      const editableLines = this.canOnlyDrawOwnDrafts()
        ? lines.filter(
            (line) =>
              line.publicationStatus === 'draft' &&
              line.createdById === user?.id,
          )
        : lines.filter(
            (line) =>
              line.publicationStatus !== 'draft' ||
              line.createdById === user?.id,
          );
      this.lines.set(editableLines);
      this.noSelectableLines.set(editableLines.length === 0);
      if (this.noSelectableLines()) {
        this.loadingState.set(LoadingState.DEFAULT);
        return;
      }
      const editableLineIds = new Set(editableLines.map((line) => line.id));
      this.selectedTopoImage = topoImage;
      const tabuAreas = cloneTabuAreas(topoImage.tabuAreas);
      const knownTabuAreaIds = (ids: string[] | null | undefined) =>
        tabuAreaIdsInCatalog(ids, tabuAreas);
      this.tabuAreaIdsOnSkippedPaths = new Set();
      sortLinePathsByOrderIndex(topoImage.linePaths).forEach((linePath) => {
        const tabuAreaIds = knownTabuAreaIds(linePath.tabuAreaIds);
        if (!editableLineIds.has(linePath.line.id)) {
          for (const areaId of tabuAreaIds) {
            this.tabuAreaIdsOnSkippedPaths.add(areaId);
          }
          return;
        }
        this.draftPaths[linePath.line.id] = {
          line: linePath.line,
          path: [...linePath.path],
          tabuAreaIds,
          tabuInProgress: [],
          linePathId: linePath.id,
          orderIndex: linePath.orderIndex,
        };
        this.originalPaths[linePath.line.id] = [...linePath.path];
        this.originalTabuAreaIds[linePath.line.id] =
          cloneTabuAreaIds(tabuAreaIds);
        this.originalOrder[linePath.id] = linePath.orderIndex;
      });
      this.allTabuAreas.set(tabuAreas);
      this.originalTabuAreas = cloneTabuAreas(tabuAreas);
      this.skippedTabuAreas = this.originalTabuAreas.filter((area) =>
        this.tabuAreaIdsOnSkippedPaths.has(area.id),
      );
      this.refreshOrderedDrafts();
      const requestedLineId = this.route.snapshot.queryParamMap.get('line');
      const initialLine =
        editableLines.find((line) => line.id === requestedLineId) ??
        editableLines.find((line) => !this.draftPaths[line.id]) ??
        editableLines[0];
      this.selectedLineId.set(initialLine?.id);
      this.linePathEditor?.setDrawMode('line');
      this.updateEditorTopoImage(this.selectedLineId());
      // The values come from the draft, so the path listener must not write
      // them back before tabuAreaIds is patched.
      this.linePathForm.patchValue(
        {
          line: initialLine,
          path: initialLine
            ? (this.draftPaths[initialLine.id]?.path ?? [])
            : [],
          tabuAreaIds: initialLine
            ? cloneTabuAreaIds(this.draftPaths[initialLine.id]?.tabuAreaIds)
            : [],
        },
        { emitEvent: false },
      );
      this.editorTabuInProgress.set([]);
      this.loadingState.set(LoadingState.DEFAULT);
    });
  }

  /**
   * Shows the load-error state. An ended session (401) is left to the auth
   * flow; any other error is passed on, so it is still reported.
   */
  private failLoad(e: { status?: number }): Observable<never> {
    this.loadFailed.set(true);
    this.loadingState.set(LoadingState.DEFAULT);
    return e.status === 401 ? EMPTY : throwError(() => e);
  }

  private buildForm() {
    this.linePathForm = this.fb.group({
      line: [null, [Validators.required]],
      path: [[], [Validators.minLength(minLinePathCoordinates(this.gymMode))]],
      tabuAreaIds: [[]],
    });
    this.linePathForm.get('path').valueChanges.subscribe(() => {
      this.persistCurrentLineDraft(true);
      this.refreshOrderedDrafts();
    });
  }

  onLineChange(newLine: Line) {
    if (!newLine || newLine.id === this.selectedLineId()) {
      return;
    }
    if (!this.persistCurrentLineDraft()) {
      const previousLine = this.lines().find(
        (line) => line.id === this.selectedLineId(),
      );
      this.linePathForm.patchValue(
        { line: previousLine },
        { emitEvent: false },
      );
      return;
    }
    this.refreshOrderedDrafts();
    this.selectedLineId.set(newLine.id);
    this.updateEditorTopoImage(newLine.id);
    const draft = this.draftPaths[newLine.id];
    const path = draft ? [...draft.path] : [];
    const tabuAreaIds = draft ? cloneTabuAreaIds(draft.tabuAreaIds) : [];
    this.linePathForm.patchValue({ path, tabuAreaIds }, { emitEvent: false });
    this.editorTabuInProgress.set([...(draft?.tabuInProgress ?? [])]);
  }

  selectDraft(draft: LinePathDraft) {
    if (draft.line.id === this.selectedLineId()) {
      return;
    }
    this.linePathForm.patchValue({ line: draft.line }, { emitEvent: false });
    this.onLineChange(draft.line);
  }

  sameLine = (left: Line, right: Line) => left?.id === right?.id;

  moveDraft(index: number, direction: -1 | 1) {
    const next = index + direction;
    const drafts = [...this.orderedDrafts()];
    if (this.canOnlyDrawOwnDrafts() || next < 0 || next >= drafts.length) {
      return;
    }
    const [item] = drafts.splice(index, 1);
    drafts.splice(next, 0, item);
    this.orderedDrafts.set(drafts);
    this.onDraftsReordered();
  }

  onDraftDrop(event: CdkDragDrop<LinePathDraft[]>) {
    if (
      this.canOnlyDrawOwnDrafts() ||
      event.previousIndex === event.currentIndex
    ) {
      return;
    }
    const drafts = [...this.orderedDrafts()];
    moveItemInArray(drafts, event.previousIndex, event.currentIndex);
    this.orderedDrafts.set(drafts);
    this.onDraftsReordered();
  }

  onDraftsReordered() {
    this.orderedDrafts().forEach((draft, index) => {
      draft.orderIndex = index;
      this.draftPaths[draft.line.id] = draft;
    });
    this.rebuildLinePathNumbers();
    this.updateEditorTopoImage(this.selectedLineId());
  }

  onPathChange(path: number[]) {
    this.linePathForm.get('path').setValue([...path]);
    this.linePathForm.get('path').markAsTouched();
  }

  onAllTabuAreasChange(areas: TabuArea[]) {
    const merged = this.withSkippedTabuAreas(areas);
    if (tabuAreasEqual(this.allTabuAreas(), merged)) {
      return;
    }
    this.allTabuAreas.set(merged);
    this.updateEditorTopoImage(this.selectedLineId());
  }

  canDeleteTabuArea(areaId: string): boolean {
    if (this.tabuAreaIdsOnSkippedPaths.has(areaId)) {
      return false;
    }
    if (!this.canOnlyDrawOwnDrafts()) {
      return true;
    }
    return !this.originalTabuAreas.some((area) => area.id === areaId);
  }

  private withSkippedTabuAreas(areas: TabuArea[]): TabuArea[] {
    const protectedById = new Map(
      this.skippedTabuAreas.map((area) => [area.id, area]),
    );
    const merged = cloneTabuAreas(areas).map((area) => {
      const preserved = protectedById.get(area.id);
      return preserved ? cloneTabuAreas([preserved])[0] : area;
    });
    const mergedIds = new Set(merged.map((area) => area.id));
    for (const area of this.skippedTabuAreas) {
      if (!mergedIds.has(area.id)) {
        merged.push(cloneTabuAreas([area])[0]);
      }
    }
    return merged;
  }

  onTabuAreaIdsChange(tabuAreaIds: string[]) {
    this.linePathForm
      .get('tabuAreaIds')
      .setValue(cloneTabuAreaIds(tabuAreaIds), { emitEvent: false });
    this.persistCurrentLineDraft(true, tabuAreaIds);
    this.updateEditorTopoImage(this.selectedLineId());
  }

  onEditorDrawModeChange(mode: DrawMode) {
    this.editorDrawMode = mode;
  }

  /**
   * A tabu polygon can be closed once it has enough corners and does not cross itself.
   */
  canFinishEditorTabu(): boolean {
    const vertices = this.linePathEditor?.getTabuInProgress() ?? [];
    return isCompleteTabuPolygon(vertices) && !tabuPolygonHasKinks(vertices);
  }

  onTabuCheckboxChange(areaId: string, event: { checked?: boolean } | boolean) {
    const assigned = typeof event === 'boolean' ? event : !!event?.checked;
    this.onTabuAssignmentToggle({ areaId, assigned });
  }

  onTabuAssignmentToggle(event: { areaId: string; assigned: boolean }) {
    const line = this.linePathForm?.get('line').value as Line | null;
    if (!line || !this.isSelectedLineDrawn()) {
      return;
    }
    this.ensureDraftForLine(line);
    const draft = this.draftPaths[line.id];
    if (!draft) {
      return;
    }
    const alreadyAssigned = draft.tabuAreaIds.includes(event.areaId);
    if (event.assigned === alreadyAssigned) {
      return;
    }
    if (event.assigned) {
      draft.tabuAreaIds = [
        ...cloneTabuAreaIds(draft.tabuAreaIds),
        event.areaId,
      ];
    } else {
      draft.tabuAreaIds = draft.tabuAreaIds.filter((id) => id !== event.areaId);
    }
    this.draftPaths[line.id] = draft;
    if (line.id === this.selectedLineId()) {
      this.syncSelectedLineTabuAreaIds(draft.tabuAreaIds);
    }
    this.updateEditorTopoImage(this.selectedLineId());
  }

  onTabuAreaDeleted(areaId: string) {
    Object.values(this.draftPaths).forEach((draft) => {
      draft.tabuAreaIds = draft.tabuAreaIds.filter((id) => id !== areaId);
    });
    const selectedLineId = this.selectedLineId();
    if (selectedLineId && this.draftPaths[selectedLineId]) {
      this.syncSelectedLineTabuAreaIds(
        this.draftPaths[selectedLineId].tabuAreaIds,
      );
    } else {
      this.linePathForm.get('tabuAreaIds').setValue([], { emitEvent: false });
      this.editorTabuInProgress.set(
        this.linePathEditor?.getTabuInProgress() ?? [],
      );
    }
    this.allTabuAreas.update((areas) =>
      areas.filter((area) => area.id !== areaId),
    );
    this.updateEditorTopoImage(selectedLineId);
  }

  isTabuAssignedToSelectedLine(areaId: string): boolean {
    const ids =
      this.linePathForm?.get('tabuAreaIds')?.value ??
      this.draftPaths[this.selectedLineId()]?.tabuAreaIds ??
      [];
    return cloneTabuAreaIds(ids).includes(areaId);
  }

  isSelectedLineDrawn(): boolean {
    const path = this.linePathForm?.get('path')?.value;
    return isPersistedLinePath(path, this.gymMode);
  }

  private ensureDraftForLine(line: Line) {
    if (this.draftPaths[line.id]) {
      return;
    }
    const path =
      line.id === this.selectedLineId()
        ? [...(this.linePathForm.get('path').value ?? [])]
        : [];
    this.draftPaths[line.id] = {
      line,
      path,
      tabuAreaIds: [],
      tabuInProgress: [],
      orderIndex:
        this.orderedDrafts().length > 0
          ? Math.max(...this.orderedDrafts().map((d) => d.orderIndex)) + 1
          : 0,
    };
    if (isPersistedLinePath(path, this.gymMode)) {
      this.refreshOrderedDrafts();
    }
  }

  private syncSelectedLineTabuAreaIds(tabuAreaIds: string[]) {
    const cloned = cloneTabuAreaIds(tabuAreaIds);
    this.linePathForm
      .get('tabuAreaIds')
      ?.setValue(cloned, { emitEvent: false });
  }

  private persistCurrentLineDraft(
    silent = false,
    tabuAreaIdsOverride?: string[],
  ): boolean {
    const selectedLineId = this.selectedLineId();
    if (!selectedLineId) {
      return true;
    }
    if (!silent) {
      const tabuInProgress = this.linePathEditor?.getTabuInProgress() ?? [];
      if (tabuInProgress.length > 0 && !isCompleteTabuPolygon(tabuInProgress)) {
        this.store.dispatch(toastNotification('TABU_HOLD_INCOMPLETE'));
        return false;
      }
      if (tabuPolygonHasKinks(tabuInProgress)) {
        this.store.dispatch(toastNotification('TABU_HOLD_SELF_INTERSECTING'));
        return false;
      }
      if (isCompleteTabuPolygon(tabuInProgress)) {
        this.linePathEditor.finishTabuPolygon();
      }
    }
    const line = this.lines().find((l) => l.id === selectedLineId);
    const path: number[] = this.linePathForm.get('path').value ?? [];
    if (!this.gymMode && isSingleAnchorLinePath(path)) {
      if (!silent) {
        this.store.dispatch(toastNotification('LINE_PATH_SINGLE_ANCHOR'));
      }
      return false;
    }
    const existing = this.draftPaths[selectedLineId];
    const tabuAreaIds = cloneTabuAreaIds(
      tabuAreaIdsOverride ??
        this.linePathForm.get('tabuAreaIds').value ??
        this.linePathEditor?.tabuAreaIds,
    );
    const tabuInProgress = this.linePathEditor?.getTabuInProgress() ?? [];
    if (path.length === 0) {
      if (existing && !existing.linePathId) {
        delete this.draftPaths[selectedLineId];
      } else if (existing) {
        existing.path = [];
        existing.tabuAreaIds = [];
        existing.tabuInProgress = [];
      }
      this.linePathForm.get('tabuAreaIds')?.setValue([], { emitEvent: false });
      return true;
    }
    this.draftPaths[selectedLineId] = {
      line,
      path: [...path],
      tabuAreaIds,
      tabuInProgress,
      linePathId: existing?.linePathId,
      orderIndex:
        existing?.orderIndex ??
        (this.orderedDrafts().length > 0
          ? Math.max(...this.orderedDrafts().map((d) => d.orderIndex)) + 1
          : 0),
    };
    return true;
  }

  private refreshOrderedDrafts() {
    this.orderedDrafts.set(
      Object.values(this.draftPaths)
        .filter((draft) => isPersistedLinePath(draft.path, this.gymMode))
        .sort((a, b) => a.orderIndex - b.orderIndex),
    );
    this.rebuildLinePathNumbers();
  }

  private rebuildLinePathNumbers() {
    this.linePathNumbers.set(
      new Map(
        this.orderedDrafts().map((draft, index) => [draft.line.id, index + 1]),
      ),
    );
  }

  private updateEditorTopoImage(selectedLineId?: string) {
    if (!this.selectedTopoImage) {
      return;
    }
    const backgroundPaths = this.orderedDrafts()
      .filter((draft) => draft.line.id !== selectedLineId)
      .map((draft) => {
        const linePath = new LinePath();
        linePath.path = [...draft.path];
        linePath.tabuAreaIds = cloneTabuAreaIds(draft.tabuAreaIds);
        linePath.line = draft.line;
        linePath.orderIndex = draft.orderIndex;
        return linePath;
      });
    this.editorTopoImage.set(
      Object.assign(
        Object.create(Object.getPrototypeOf(this.selectedTopoImage)),
        this.selectedTopoImage,
        {
          linePaths: sortLinePathsByOrderIndex(backgroundPaths),
          tabuAreas: cloneTabuAreas(this.allTabuAreas()),
        },
      ),
    );
  }

  getLineNumber(line: Line | null | undefined): number | null {
    if (!line) {
      return null;
    }
    return this.linePathNumbers().get(line.id) ?? null;
  }

  leaveEditor() {
    // Land on the image that was just edited, not the top of the topo list.
    this.router.navigate(
      ['/topo', this.cragSlug, this.sectorSlug, this.areaSlug, 'topo-images'],
      { fragment: this.topoImageId ?? undefined },
    );
  }

  public saveAllLinePaths() {
    if (!this.persistCurrentLineDraft()) {
      return;
    }
    this.allTabuAreas.set(this.withSkippedTabuAreas(this.allTabuAreas()));
    this.refreshOrderedDrafts();

    const singleAnchorDraft =
      !this.gymMode &&
      Object.values(this.draftPaths).some((draft) =>
        isSingleAnchorLinePath(draft.path),
      );
    if (singleAnchorDraft) {
      this.store.dispatch(toastNotification('LINE_PATH_SINGLE_ANCHOR'));
      return;
    }

    if (!this.hasLinePathChanges()) {
      this.store.dispatch(toastNotification('LINE_PATH_NOTHING_TO_SAVE'));
      return;
    }

    const linePaths = this.orderedDrafts().map((draft) => {
      const linePath = new LinePath();
      linePath.path = draft.path;
      linePath.tabuAreaIds = tabuAreaIdsInCatalog(
        draft.tabuAreaIds,
        this.allTabuAreas(),
      );
      linePath.line = draft.line;
      if (draft.linePathId) {
        linePath.id = draft.linePathId;
      }
      return linePath;
    });

    this.loadingState.set(LoadingState.LOADING);
    this.linePathsService
      .syncLinePaths(linePaths, this.topoImageId, this.allTabuAreas())
      .subscribe({
        next: (savedLinePaths) => {
          savedLinePaths.forEach((saved, index) => {
            const draft = this.draftPaths[saved.line.id];
            if (draft) {
              draft.linePathId = saved.id;
              draft.path = [...saved.path];
              draft.tabuAreaIds = cloneTabuAreaIds(saved.tabuAreaIds);
              draft.tabuInProgress = [];
              draft.orderIndex = index;
              this.draftPaths[saved.line.id] = draft;
            }
          });
          Object.keys(this.draftPaths).forEach((lineId) => {
            const draft = this.draftPaths[lineId];
            if (
              draft.linePathId &&
              !isPersistedLinePath(draft.path, this.gymMode)
            ) {
              delete this.draftPaths[lineId];
            }
          });
          this.store.dispatch(toastNotification('LINE_PATHS_SAVED'));
          this.loadingState.set(LoadingState.DEFAULT);
          this.leaveEditor();
        },
        // The error interceptor shows the toast; keep the drafts so the user can fix them and retry.
        error: () => this.loadingState.set(LoadingState.DEFAULT),
      });
  }

  private hasLinePathChanges(): boolean {
    const clearedExistingLine = Object.values(this.draftPaths).some(
      (draft) =>
        draft.linePathId && !isPersistedLinePath(draft.path, this.gymMode),
    );
    if (clearedExistingLine) {
      return true;
    }

    const currentLineIds = new Set(
      this.orderedDrafts().map((draft) => draft.line.id),
    );
    const originalLineIds = new Set(Object.keys(this.originalPaths));
    if (
      currentLineIds.size !== originalLineIds.size ||
      [...currentLineIds].some((lineId) => !originalLineIds.has(lineId)) ||
      [...originalLineIds].some((lineId) => !currentLineIds.has(lineId))
    ) {
      return true;
    }

    if (!tabuAreasEqual(this.originalTabuAreas, this.allTabuAreas())) {
      return true;
    }

    return this.orderedDrafts().some((draft) => {
      const original = this.originalPaths[draft.line.id];
      if (!original) {
        return true;
      }
      if (JSON.stringify(original) !== JSON.stringify(draft.path)) {
        return true;
      }
      if (
        !tabuAreaIdsEqual(
          this.originalTabuAreaIds[draft.line.id],
          draft.tabuAreaIds,
        )
      ) {
        return true;
      }
      if (!draft.linePathId) {
        return true;
      }
      return this.originalOrder[draft.linePathId] !== draft.orderIndex;
    });
  }
}
