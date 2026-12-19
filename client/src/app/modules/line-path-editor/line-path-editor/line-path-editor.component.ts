import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  ViewChild,
  ViewEncapsulation,
  DestroyRef,
  inject,
} from '@angular/core';
import { TopoImage } from '../../../models/topo-image';
import { LinePath } from '../../../models/line-path';
import { Line } from '../../../models/line';
import { TopoImageEditorComponent } from '../../shared/components/topo-image/topo-image-editor.component';
import { TranslocoDirective } from '@jsverse/transloco';
import { FormsModule } from '@angular/forms';
import { Store } from '@ngrx/store';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { selectGymMode } from '../../../ngrx/selectors/instance-settings.selectors';
import { getAbsoluteCoordinates } from '../../shared/components/topo-image/topo-image-canvas.utils';
import { DrawMode } from '../../../utility/topo/line-path-draw-mode';
import { minLinePathCoordinates } from '../../../utility/topo/line-path-anchors';
import {
  linePathEditorAvailableHeight,
  linePathEditorCanvasWidth,
} from './line-path-editor-canvas-size';
import {
  cloneTabuAreaIds,
  cloneTabuAreas,
  createTabuArea,
  isCompleteTabuPolygon,
  TabuArea,
  tabuCornerLimitError,
  tabuPolygonHasKinks,
} from '../../../utility/topo/tabu-holds';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmContextMenuTrigger } from '@spartan-ng/helm/context-menu';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTrash2 } from '@ng-icons/lucide';
import { CdkContextMenuTrigger } from '@angular/cdk/menu';
import { openContextMenuAt } from '../../../utility/menu/open-context-menu';

/**
 * Interactive canvas for drawing and editing a line path and tabu areas on a topo image.
 * Parent state is bound with path, tabuAreaIds, and allTabuAreas inputs/outputs.
 */
@Component({
  selector: 'lc-line-path-editor',
  templateUrl: './line-path-editor.component.html',
  styleUrls: ['./line-path-editor.component.scss'],
  encapsulation: ViewEncapsulation.None,
  imports: [
    TranslocoDirective,
    TopoImageEditorComponent,
    FormsModule,
    ...HlmSelectImports,
    ...HlmDropdownMenuImports,
    HlmContextMenuTrigger,
    NgIcon,
  ],
  providers: [provideIcons({ lucideTrash2 })],
})
export class LinePathEditorComponent
  implements OnInit, OnChanges, AfterViewInit, OnDestroy
{
  @ViewChild(TopoImageEditorComponent)
  topoImageComponent: TopoImageEditorComponent;
  @ViewChild('canvas') canvasRef?: ElementRef<HTMLElement>;
  @ViewChild('anchorMenuHost', { read: CdkContextMenuTrigger })
  anchorMenu?: CdkContextMenuTrigger;

  @Input() color?: string;
  @Input() topoImage: TopoImage;
  @Input() selectedLine?: Line;
  @Input() linePathDisplayNumber: number | null = null;
  @Input() path: number[] = [];
  @Input() tabuAreaIds: string[] = [];
  @Input() allTabuAreas: TabuArea[] = [];
  @Input() tabuInProgress: number[] = [];
  @Input() isDisabled = false;
  @Output() pathChange = new EventEmitter<number[]>();
  @Output() tabuAreaIdsChange = new EventEmitter<string[]>();
  @Output() allTabuAreasChange = new EventEmitter<TabuArea[]>();
  @Output() drawModeChange = new EventEmitter<DrawMode>();

  public linePath: LinePath;
  public drawMode: DrawMode = 'line';
  public inProgressVertices: number[] = [];
  public gymMode = false;

  private cdr = inject(ChangeDetectorRef);
  private host = inject(ElementRef<HTMLElement>);
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);
  private pendingAnchorIndex: number;
  private rowResizeObserver: ResizeObserver | null = null;
  private appliedCanvasWidth: number | null = null;
  private appliedCanvasHeight: number | null = null;

  /**
   * Initializes the anchor context menu and local editor state.
   */
  ngOnInit() {
    this.store
      .select(selectGymMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((gymMode) => {
        this.gymMode = gymMode;
      });
    this.refreshData();
  }

  deletePendingAnchor() {
    this.handleAnchorDelete(this.pendingAnchorIndex);
  }

  ngAfterViewInit() {
    this.updateCanvasWidth();
    const row = this.host.nativeElement.parentElement;
    if (row && typeof ResizeObserver !== 'undefined') {
      this.rowResizeObserver = new ResizeObserver(() =>
        this.updateCanvasWidth(),
      );
      this.rowResizeObserver.observe(row);
    }
  }

  ngOnDestroy() {
    this.rowResizeObserver?.disconnect();
  }

  @HostListener('window:resize')
  onWindowResize() {
    this.updateCanvasWidth();
  }

  /**
   * Rebuilds editor state when the topo image or bound path/tabu state changes.
   * @param changes Angular input changes.
   */
  ngOnChanges(changes: SimpleChanges) {
    if (changes['topoImage'] && changes['topoImage'].firstChange) {
      this.refreshData(true);
      this.updateCanvasWidth();
      return;
    }
    if (changes['topoImage']) {
      this.updateCanvasWidth();
    }
    if (changes['path'] || changes['tabuAreaIds'] || changes['selectedLine']) {
      this.syncLinePathFromInputs();
      this.topoImageComponent?.redrawLinePathInProgress();
    }
    if (changes['tabuInProgress'] && !changes['tabuInProgress'].firstChange) {
      this.setTabuInProgress([...(this.tabuInProgress ?? [])]);
    }
  }

  /**
   * Resets the in-progress line path while optionally forcing the topo image to re-render.
   * @param clear When true, briefly unmounts the topo image to work around sizing race conditions.
   */
  refreshData(clear = false) {
    const topoImageCache = this.topoImage;
    if (clear) {
      this.topoImage = null;
      this.cdr.detectChanges();
    }
    this.topoImage = topoImageCache;
    this.cdr.detectChanges();
    this.syncLinePathFromInputs();
    this.setTabuInProgress([...(this.tabuInProgress ?? [])]);
  }

  setDrawMode(mode: DrawMode) {
    if (this.drawMode === mode) {
      return;
    }
    this.drawMode = mode;
    if (this.topoImageComponent) {
      this.topoImageComponent.drawMode = mode;
      this.topoImageComponent.redrawLinePathInProgress();
    }
    this.drawModeChange.emit(mode);
  }

  getTabuInProgress(): number[] {
    return [...this.inProgressVertices];
  }

  /**
   * Appends a new anchor at the clicked image position.
   * @param point Absolute click coordinates on the topo canvas.
   */
  handleClick(point: number[]) {
    if (this.isDisabled) {
      return;
    }
    if (this.drawMode === 'tabu') {
      this.handleTabuClick(point);
      return;
    }
    this.linePath.path.push((point[0] / this.topoImageComponent.width) * 100);
    this.linePath.path.push((point[1] / this.topoImageComponent.height) * 100);
    this.topoImageComponent.redrawLinePathInProgress();
    this.emitPath();
  }

  /**
   * Inserts a new anchor on the clicked segment of the active path or tabu polygon.
   * @param event Segment hit with projected point and insertion index.
   */
  handleLineSegmentClick(event: { point: number[]; insertAfterIndex: number }) {
    if (this.isDisabled) {
      return;
    }
    if (this.drawMode === 'tabu') {
      return;
    }
    const insertAt = (event.insertAfterIndex + 1) * 2;
    this.linePath.path.splice(
      insertAt,
      0,
      (event.point[0] / this.topoImageComponent.width) * 100,
      (event.point[1] / this.topoImageComponent.height) * 100,
    );
    this.topoImageComponent.redrawLinePathInProgress();
    this.emitPath();
  }

  /**
   * Moves an anchor to a new position, or merges it with another anchor on the same line.
   * @param event Drag result with anchor index, new point, and optional merge target.
   */
  handleAnchorDrag(event: {
    index: number;
    point: number[];
    mergeWithIndex?: number;
  }) {
    if (this.isDisabled) {
      return;
    }
    if (this.drawMode === 'tabu') {
      const next = [...this.inProgressVertices];
      next[event.index * 2] =
        (event.point[0] / this.topoImageComponent.width) * 100;
      next[event.index * 2 + 1] =
        (event.point[1] / this.topoImageComponent.height) * 100;
      this.setTabuInProgress(next);
      return;
    }
    if (
      event.mergeWithIndex != null &&
      this.linePath.path.length > minLinePathCoordinates(this.gymMode)
    ) {
      // Merge into the other same-line anchor by removing the dragged one.
      this.linePath.path.splice(event.index * 2, 2);
    } else {
      this.linePath.path[event.index * 2] =
        (event.point[0] / this.topoImageComponent.width) * 100;
      this.linePath.path[event.index * 2 + 1] =
        (event.point[1] / this.topoImageComponent.height) * 100;
    }
    this.topoImageComponent.redrawLinePathInProgress();
    this.emitPath();
  }

  /**
   * Opens the anchor delete menu when the path still has more anchors than the minimum.
   * Gym mode can delete down to one anchor. Outdoor mode keeps two.
   * @param event Anchor index and originating pointer event.
   */
  handleAnchorContextMenu(event: { index: number; originalEvent: MouseEvent }) {
    const minValues =
      this.drawMode === 'tabu' ? 6 : minLinePathCoordinates(this.gymMode);
    const values =
      this.drawMode === 'tabu' ? this.inProgressVertices : this.linePath.path;
    if (this.isDisabled || values.length <= minValues) {
      return;
    }
    this.pendingAnchorIndex = event.index;
    openContextMenuAt(this.anchorMenu, event.originalEvent);
  }

  /**
   * Removes an anchor from the active line path or tabu polygon.
   * @param index Zero-based anchor index.
   */
  handleAnchorDelete(index: number) {
    if (this.isDisabled) {
      return;
    }
    if (this.drawMode === 'tabu') {
      if (this.inProgressVertices.length > 6) {
        const next = [...this.inProgressVertices];
        next.splice(index * 2, 2);
        this.setTabuInProgress(next);
      }
      return;
    }
    if (this.linePath.path.length > minLinePathCoordinates(this.gymMode)) {
      this.linePath.path.splice(index * 2, 2);
      this.topoImageComponent.redrawLinePathInProgress();
      this.emitPath();
    }
  }

  finishTabuPolygon() {
    if (this.isDisabled || !isCompleteTabuPolygon(this.inProgressVertices)) {
      return;
    }
    if (tabuPolygonHasKinks(this.inProgressVertices)) {
      this.store.dispatch(toastNotification('TABU_HOLD_SELF_INTERSECTING'));
      return;
    }
    const area = createTabuArea(this.inProgressVertices);
    const nextAreas = [...cloneTabuAreas(this.allTabuAreas), area];
    this.setTabuInProgress([]);
    this.allTabuAreasChange.emit(nextAreas);
    if ((this.path?.length ?? 0) >= minLinePathCoordinates(this.gymMode)) {
      const nextIds = [...cloneTabuAreaIds(this.linePath.tabuAreaIds), area.id];
      this.linePath.tabuAreaIds = nextIds;
      this.tabuAreaIdsChange.emit(nextIds);
    }
  }

  canFinishTabuPolygon(): boolean {
    return (
      isCompleteTabuPolygon(this.inProgressVertices) &&
      !tabuPolygonHasKinks(this.inProgressVertices)
    );
  }

  /**
   * Removes the last anchor from the active line path or tabu polygon.
   */
  undo() {
    if (this.drawMode === 'tabu') {
      if (this.inProgressVertices.length >= 2) {
        this.setTabuInProgress(this.inProgressVertices.slice(0, -2));
      }
      return;
    }
    if (this.linePath.path.length >= 2) {
      this.linePath.path.pop();
      this.linePath.path.pop();
      this.topoImageComponent.redrawLinePathInProgress();
      this.emitPath();
    }
  }

  /**
   * Clears all anchors from the active line path.
   */
  restart() {
    if (this.drawMode !== 'line') {
      return;
    }
    this.linePath.path = [];
    this.topoImageComponent.redrawLinePathInProgress();
    this.emitPath();
  }

  private syncLinePathFromInputs() {
    if (!this.linePath) {
      this.linePath = new LinePath();
    }
    this.linePath.path = [...(this.path ?? [])];
    this.linePath.tabuAreaIds = cloneTabuAreaIds(this.tabuAreaIds);
    this.linePath.line = this.selectedLine;
  }

  private emitPath() {
    this.pathChange.emit([...(this.linePath.path ?? [])]);
  }

  private handleTabuClick(point: number[]) {
    if (this.shouldCloseTabuPolygon(point)) {
      this.finishTabuPolygon();
      return;
    }
    const limitError = tabuCornerLimitError(
      this.inProgressVertices,
      this.allTabuAreas?.length ?? 0,
    );
    if (limitError) {
      this.store.dispatch(toastNotification(limitError));
      return;
    }
    this.setTabuInProgress([
      ...this.inProgressVertices,
      (point[0] / this.topoImageComponent.width) * 100,
      (point[1] / this.topoImageComponent.height) * 100,
    ]);
  }

  /**
   * Updates in-progress tabu vertices and redraws immediately.
   * The canvas child only receives `[tabuInProgress]` on the next change-
   * detection pass, so we assign the input before redrawing or the new point
   * would appear one click late.
   */
  private setTabuInProgress(values: number[]) {
    this.inProgressVertices = values;
    if (!this.topoImageComponent) {
      return;
    }
    this.topoImageComponent.tabuInProgress = this.inProgressVertices;
    this.topoImageComponent.redrawLinePathInProgress();
  }

  private shouldCloseTabuPolygon(point: number[]): boolean {
    if (!isCompleteTabuPolygon(this.inProgressVertices)) {
      return false;
    }
    const first = getAbsoluteCoordinates(
      [this.inProgressVertices[0], this.inProgressVertices[1]],
      this.topoImageComponent.width,
      this.topoImageComponent.height,
    );
    const closeRadius = 14 * this.topoImageComponent.lineSizeMultiplicator;
    return Math.hypot(point[0] - first[0], point[1] - first[1]) <= closeRadius;
  }

  /**
   * Sizes the drawing surface to the free column width and viewport height.
   * The topo canvas scales from its parent width, so the limit is applied on the canvas box.
   * The side column is locked to that same height and scrolls internally.
   */
  private updateCanvasWidth() {
    const canvas = this.canvasRef?.nativeElement;
    const row = this.host.nativeElement.parentElement;
    if (!canvas || !row?.classList.contains('line-path-editor-layout')) {
      return;
    }
    if (window.innerWidth <= 800 || row.classList.contains('mobile')) {
      this.clearCanvasWidth(canvas, row);
      return;
    }
    if (row.clientWidth <= 0) {
      return;
    }

    const image = this.topoImage?.image;
    const box = {
      rowWidth: row.clientWidth,
      sidePanelSpace: this.sidePanelSpace(row),
      viewportHeight: window.innerHeight,
      canvasTop: Math.max(canvas.getBoundingClientRect().top, 0),
      spaceBelow: this.spaceBelowCanvas(row),
      imageWidth: image?.width ?? 0,
      imageHeight: image?.height ?? 0,
    };
    const width = linePathEditorCanvasWidth(box);
    if (width == null) {
      this.clearCanvasWidth(canvas, row);
      return;
    }

    const rounded = Math.round(width);
    const availableHeight = linePathEditorAvailableHeight(box);
    const height = availableHeight >= 360 ? Math.round(availableHeight) : null;
    if (
      rounded === this.appliedCanvasWidth &&
      height === this.appliedCanvasHeight
    ) {
      return;
    }
    this.appliedCanvasWidth = rounded;
    this.appliedCanvasHeight = height;
    canvas.style.width = `${rounded}px`;
    if (height == null) {
      row.style.removeProperty('--editor-canvas-height');
    } else {
      row.style.setProperty('--editor-canvas-height', `${height}px`);
    }
    this.topoImageComponent?.relayout();
  }

  private clearCanvasWidth(canvas: HTMLElement, row: HTMLElement) {
    if (
      this.appliedCanvasWidth == null &&
      this.appliedCanvasHeight == null &&
      !canvas.style.width &&
      !row.style.getPropertyValue('--editor-canvas-height')
    ) {
      return;
    }
    this.appliedCanvasWidth = null;
    this.appliedCanvasHeight = null;
    canvas.style.width = '';
    row.style.removeProperty('--editor-canvas-height');
    this.topoImageComponent?.relayout();
  }

  private sidePanelSpace(row: HTMLElement): number {
    const panel = row.querySelector('.side-line') as HTMLElement | null;
    const rawGap = parseFloat(getComputedStyle(row).columnGap);
    const gap = Number.isFinite(rawGap) ? rawGap : 0;
    if (panel && panel.offsetWidth > 0) {
      return panel.offsetWidth + gap;
    }
    const rootFont =
      parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return 19.75 * rootFont;
  }

  /**
   * Chrome under the editor row: content padding, the card border, and the
   * page gutter. The footer stays below the fold so the photo can use the viewport.
   */
  private spaceBelowCanvas(row: HTMLElement): number {
    let below = 0;
    let node: HTMLElement | null = row;
    while (node) {
      const parent = node.parentElement;
      if (!parent) {
        break;
      }
      let sibling = node.nextElementSibling;
      while (sibling) {
        if (sibling instanceof HTMLElement) {
          const style = getComputedStyle(sibling);
          if (style.display !== 'none' && style.position !== 'fixed') {
            below += sibling.getBoundingClientRect().height;
            below += parseFloat(style.marginTop) || 0;
            below += parseFloat(style.marginBottom) || 0;
          }
        }
        sibling = sibling.nextElementSibling;
      }
      const parentStyle = getComputedStyle(parent);
      below += parseFloat(parentStyle.paddingBottom) || 0;
      below += parseFloat(parentStyle.borderBottomWidth) || 0;
      if (parent.classList.contains('body-row')) {
        break;
      }
      node = parent;
    }
    return below;
  }
}
