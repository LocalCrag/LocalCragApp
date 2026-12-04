import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ViewEncapsulation,
} from '@angular/core';
import { LinePath } from '../../../../models/line-path';
import { Label } from './point-feature-label-placement';
import Konva from 'konva';
import { selectInstanceSettingsState } from '../../../../ngrx/selectors/instance-settings.selectors';
import { take } from 'rxjs/operators';
import { TopoLinePaint } from '../../../../utility/scale/topo-line-color';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEye } from '@ng-icons/lucide';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import {
  sortLinePathsByOrderIndex,
  getLinePathDisplayNumber,
} from '../../../../utility/topo/line-path-numbering';
import {
  getAbsoluteCoordinates,
  getClosestSegmentHit,
  createTabuPolygon,
} from './topo-image-canvas.utils';
import { TopoImageCanvasBase } from './topo-image-canvas.base';
import { DrawMode } from '../../../../utility/topo/line-path-draw-mode';
import {
  isCompleteTabuPolygon,
  subtractTabuAreas,
  TABU_HOLD_UNASSIGNED_OPACITY,
  TabuArea,
} from '../../../../utility/topo/tabu-holds';
import { menuMouseEventFrom } from '../../../../utility/menu/open-context-menu';
import {
  linePathShowsCanvasPath,
  minLinePathCoordinates,
} from '../../../../utility/topo/line-path-anchors';

/**
 * Interactive topo image canvas for drawing and editing line paths.
 */
@Component({
  selector: 'lc-topo-image-editor',
  templateUrl: './topo-image.component.html',
  styleUrls: ['./topo-image.component.scss'],
  encapsulation: ViewEncapsulation.None,
  imports: [HlmSkeleton, NgIcon],
  providers: [provideIcons({ lucideEye })],
})
export class TopoImageEditorComponent
  extends TopoImageCanvasBase
  implements OnChanges
{
  @Input() linePathInProgress: LinePath = null;
  /** 1-based display number for the line path currently being edited. */
  @Input() linePathInProgressNumber: number | null = null;
  @Input() drawMode: DrawMode = 'line';
  @Input() tabuInProgress: number[] = [];
  @Input() allTabuAreas: TabuArea[] = [];

  @Output() anchorClick = new EventEmitter<number[]>();
  @Output() anchorDrag = new EventEmitter<{
    index: number;
    point: number[];
    mergeWithIndex?: number;
  }>();
  @Output() anchorContextMenu = new EventEmitter<{
    index: number;
    originalEvent: MouseEvent;
  }>();
  @Output() lineSegmentClick = new EventEmitter<{
    point: number[];
    insertAfterIndex: number;
  }>();
  @Output() imageClick = new EventEmitter<number[]>();
  @Output() closeShapeClick = new EventEmitter<void>();

  private focusLayer: Konva.Layer;
  private anchorLayer: Konva.Layer;
  /** Invalidates a redraw that loses the race with a full canvas rebuild. */
  private inProgressDrawToken = 0;
  private editableAnchors: Konva.Circle[] = [];
  private magneticAnchorHighlight: Konva.Circle | null = null;
  private tabuInProgressShape: Konva.Line | null = null;
  private unassignedTabuShapes: Konva.Line[] = [];

  /**
   * Re-renders the canvas when the topo image or active line path changes.
   * @param changes Angular input changes.
   */
  ngOnChanges(changes: SimpleChanges) {
    if (!this.topoImage) {
      return;
    }
    if (changes['drawMode'] && !changes['drawMode'].firstChange) {
      this.redrawLinePathInProgress();
    }
    const shouldRender =
      (changes['topoImage'] && !changes['topoImage'].firstChange) ||
      (changes['linePathInProgress'] &&
        !changes['linePathInProgress'].firstChange) ||
      changes['linePathInProgressNumber'] ||
      changes['allTabuAreas'];
    if (shouldRender) {
      setTimeout(() => this.render());
    }
  }

  /**
   * Builds the full editor canvas: existing paths (dimmed), number labels,
   * the in-progress path on the focus layer, magnetic anchors, and draggable anchors.
   */
  protected drawLinesAndLabels() {
    this.editableAnchors = [];
    this.clearMagneticAnchorHighlight();
    this.syncCanvasDimensionsFromImage();
    this.createKonvaStageAndLayer();

    const stage = this.stage;
    const orderedLinePaths = sortLinePathsByOrderIndex(
      this.topoImage.linePaths,
    );
    const lines = orderedLinePaths.map((linePath) => linePath.line);
    if (this.linePathInProgress) {
      lines.push(this.linePathInProgress.line);
    }
    this.paintsFor(lines).subscribe((paints) => {
      if (this.stage !== stage) {
        return;
      }
      this.inProgressDrawToken++;
      const labels: Label[] = [];
      const backgroundOpacity = this.linePathInProgress ? 0.2 : 1;
      orderedLinePaths.forEach((linePath, index) => {
        this.drawLine(
          linePath,
          backgroundOpacity,
          false,
          undefined,
          paints[index],
        );
        labels.push(
          this.getLineLabel(
            linePath,
            this.canvasLabelText(
              linePath,
              getLinePathDisplayNumber(linePath, index),
            ),
          ),
        );
      });

      this.placeLineLabels(
        orderedLinePaths,
        labels,
        true,
        paints.slice(0, orderedLinePaths.length),
      );

      this.drawUnassignedTabuHolds();
      if (this.linePathInProgress) {
        this.drawTabuHolds(this.linePathInProgress, {
          visible: true,
          targetLayer: this.focusLayer,
        });
      }

      const editingLine = this.drawMode === 'line';
      const inProgressPaint = this.linePathInProgress
        ? paints[orderedLinePaths.length]
        : undefined;
      if (
        this.linePathInProgress &&
        this.linePathInProgress.path.length >= 2 &&
        inProgressPaint
      ) {
        this.drawLine(
          this.linePathInProgress,
          1,
          editingLine,
          this.focusLayer,
          inProgressPaint,
        );
        if (this.linePathInProgressNumber != null) {
          const inProgressLabel = this.getLineLabel(
            this.linePathInProgress,
            this.canvasLabelText(
              this.linePathInProgress,
              String(this.linePathInProgressNumber),
            ),
          );
          this.placeLineLabel(
            this.linePathInProgress,
            inProgressLabel,
            true,
            inProgressPaint,
          );
        }
      }

      this.drawTabuInProgress();

      if (this.drawMode === 'line') {
        orderedLinePaths.forEach((linePath, index) => {
          if (linePathShowsCanvasPath(linePath.path)) {
            this.drawAnchors(linePath, paints[index]);
          }
        });
      }
      if (
        editingLine &&
        this.linePathInProgress &&
        this.linePathInProgress.path.length >= 2
      ) {
        this.drawEditableAnchors(this.linePathInProgress);
      } else if (this.drawMode === 'tabu' && this.tabuInProgress?.length >= 2) {
        this.drawEditableTabuAnchors();
      }
    });
  }

  /**
   * Creates the Konva stage with editor layers and wires background click/touch
   * handlers for placing new anchors.
   */
  private createKonvaStageAndLayer() {
    this.destroyStage();
    this.stage = new Konva.Stage({
      container: this.konvaContainer.nativeElement,
      width: this.width,
      height: this.height,
      preventDefault: true,
    });
    this.lineLayer = new Konva.Layer({ preventDefault: true });
    this.stage.add(this.lineLayer);
    this.numberLayer = new Konva.Layer({
      preventDefault: true,
      listening: false,
    });
    this.stage.add(this.numberLayer);
    this.focusLayer = new Konva.Layer({ preventDefault: true });
    this.stage.add(this.focusLayer);
    this.anchorLayer = new Konva.Layer();
    this.stage.add(this.anchorLayer);

    const background = new Konva.Rect({
      width: this.width,
      height: this.height,
      preventDefault: true,
    });
    background.fillPatternImage(this.backgroundImage);
    background.on('click', (event) => {
      event.cancelBubble = true;
      this.emitImageClick();
    });
    background.on('touchstart', (event) => {
      event.cancelBubble = true;
      this.emitImageClick();
    });
    background.on('mouseenter', () => {
      this.stage.container().style.cursor = 'pointer';
    });
    this.fitStage();
    this.lineLayer.add(background);
  }

  /**
   * Draws a line path arrow on the canvas.
   * @param linePath Path to render.
   * @param opacity Line opacity (existing paths are dimmed while editing).
   * @param highlighted When true, uses the highlight color and enables segment-click insertion.
   * @param targetLayer Layer to draw on; defaults to the main line layer.
   */
  private drawLine(
    linePath: LinePath,
    opacity: number,
    highlighted = false,
    targetLayer: Konva.Layer | undefined,
    paint: TopoLinePaint,
  ) {
    linePath.konvaFocusLayer = this.focusLayer;
    linePath.konvaNumberLayer = this.numberLayer;
    linePath.konvaLineLayer = this.lineLayer;
    // One anchor positions the number and does not draw a line.
    if (!linePathShowsCanvasPath(linePath.path)) {
      linePath.konvaLine = null;
      return;
    }
    const strokeColor = highlighted ? paint.editingHighlight : paint.color;
    const layer = targetLayer ?? this.lineLayer;
    const isActiveEditableLine = highlighted;
    const line = new Konva.Arrow({
      points: getAbsoluteCoordinates(linePath.path, this.width, this.height),
      stroke: strokeColor,
      fill: strokeColor,
      strokeWidth: 2 * this.lineSizeMultiplicator,
      lineCap: 'square',
      tension: 0,
      pointerLength: 6 * this.lineSizeMultiplicator,
      pointerWidth: 6 * this.lineSizeMultiplicator,
      opacity,
      listening: isActiveEditableLine,
      hitStrokeWidth: isActiveEditableLine ? 20 * this.mobileSizeFactor : 0,
      preventDefault: true,
    });
    if (isActiveEditableLine) {
      const emitSegmentClick = (event: Konva.KonvaEventObject<Event>) => {
        event.cancelBubble = true;
        const pointer = this.stage.getPointerPosition();
        if (!pointer) {
          return;
        }
        const point = [
          pointer.x * (1 / this.scale),
          pointer.y * (1 / this.scale),
        ];
        const segmentHit = getClosestSegmentHit(
          linePath.path,
          point,
          this.width,
          this.height,
          12 * this.mobileSizeFactor * this.lineSizeMultiplicator,
        );
        if (!segmentHit) {
          return;
        }
        this.lineSegmentClick.emit({
          point: segmentHit.point,
          insertAfterIndex: segmentHit.insertAfterIndex,
        });
      };
      line.on('click', emitSegmentClick);
      line.on('tap', emitSegmentClick);
      line.on('mouseenter', () => {
        this.stage.container().style.cursor = 'copy';
      });
      line.on('mouseleave', () => {
        this.stage.container().style.cursor = 'default';
      });
    }
    layer.add(line);
    linePath.konvaLine = line;
  }

  /**
   * Draws draggable anchors for the path being edited. Supports magnetic snapping,
   * long-press context menu on touch, and live line updates while dragging.
   * @param linePath The in-progress line path.
   * @param options.minValues Minimum coordinate count required before an anchor can be deleted.
   * @param options.magnetic When false, anchors do not snap to other anchors.
   * @param options.closeOnFirstAnchorClick When true, a click (not a drag) on the first vertex closes the shape.
   */
  private drawEditableAnchors(
    linePath: LinePath,
    options: {
      minValues?: number;
      magnetic?: boolean;
      closeOnFirstAnchorClick?: boolean;
    } = {},
  ) {
    const magnetic = options.magnetic ?? true;
    const closeOnFirstAnchorClick = options.closeOnFirstAnchorClick ?? false;
    this.store
      .select(selectInstanceSettingsState)
      .pipe(take(1))
      .subscribe((instanceSettingsState) => {
        const minValues =
          options.minValues ??
          minLinePathCoordinates(Boolean(instanceSettingsState.gymMode));
        const absoluteCoordinates = getAbsoluteCoordinates(
          linePath.path,
          this.width,
          this.height,
        );
        const snapRadius =
          15 * this.mobileSizeFactor * this.lineSizeMultiplicator;
        const canDeleteAnchor = linePath.path.length > minValues;
        const anchorNodes: Konva.Circle[] = [];
        const activeAnchorColor = instanceSettingsState.arrowHighlightColor;

        const updateInProgressLine = () => {
          if (!linePath.konvaLine) {
            return;
          }
          const points: number[] = [];
          anchorNodes.forEach((anchorNode) => {
            points.push(anchorNode.x(), anchorNode.y());
          });
          linePath.konvaLine.points(points);
        };

        for (let i = 0; i < absoluteCoordinates.length / 2; i++) {
          const anchorIndex = i;
          const anchor = new Konva.Circle({
            x: absoluteCoordinates[i * 2],
            y: absoluteCoordinates[i * 2 + 1],
            radius: 10 * this.mobileSizeFactor,
            fill: activeAnchorColor,
            stroke: instanceSettingsState.arrowTextColor,
            strokeWidth: 2,
            draggable: true,
            // Image-space stroke is scaled with the stage; divide so extra
            // hit padding stays ~20 CSS px on both tiny and huge photos.
            hitStrokeWidth: 20 / Math.max(this.scale, 0.1),
            preventDefault: true,
          });

          let longPressTimer: ReturnType<typeof setTimeout> | null = null;
          let longPressTriggered = false;
          let touchStartPosition: { x: number; y: number } | null = null;

          let dragOrigin: { x: number; y: number } | null = null;
          let closeRing: Konva.Circle | null = null;
          let suppressCloseClick = false;

          const clearLongPress = () => {
            if (longPressTimer) {
              clearTimeout(longPressTimer);
              longPressTimer = null;
            }
            touchStartPosition = null;
          };

          const emitAnchorContextMenu = (originalEvent: Event) => {
            if (!canDeleteAnchor) {
              return;
            }
            originalEvent.preventDefault();
            // A long-press opens the menu while the finger is still down. The
            // click that follows the release would otherwise dismiss it.
            if (!(originalEvent instanceof MouseEvent)) {
              swallowClickAfterPointerRelease();
            }
            this.anchorContextMenu.emit({
              index: anchorIndex,
              originalEvent: menuMouseEventFrom(originalEvent),
            });
          };

          if (closeOnFirstAnchorClick && anchorIndex === 0) {
            const ring = new Konva.Circle({
              x: absoluteCoordinates[i * 2],
              y: absoluteCoordinates[i * 2 + 1],
              radius: 16 * this.mobileSizeFactor,
              stroke: activeAnchorColor,
              strokeWidth: 2,
              dash: [4, 3],
              listening: false,
            });
            this.anchorLayer.add(ring);
            this.editableAnchors.push(ring);
            closeRing = ring;
          }

          anchor.on('dragstart', () => {
            clearLongPress();
            dragOrigin = { x: anchor.x(), y: anchor.y() };
            if (longPressTriggered) {
              anchor.stopDrag();
              longPressTriggered = false;
              return;
            }
            anchor.moveToTop();
          });

          anchor.on('dragmove', () => {
            clearLongPress();
            if (magnetic) {
              const snapTargets = this.getSnapTargets(linePath, anchorIndex);
              const snappedPosition = this.getSnappedPosition(
                anchor.x(),
                anchor.y(),
                snapTargets,
                snapRadius,
              );
              anchor.position(snappedPosition);
            }
            closeRing?.position({ x: anchor.x(), y: anchor.y() });
            updateInProgressLine();
          });

          anchor.on('dragend', () => {
            if (longPressTriggered) {
              longPressTriggered = false;
              return;
            }
            let x = anchor.x();
            let y = anchor.y();
            let mergeWithIndex: number | undefined;
            if (magnetic) {
              const snapTargets = this.getSnapTargets(linePath, anchorIndex);
              const snappedPosition = this.getSnappedPosition(
                x,
                y,
                snapTargets,
                snapRadius,
              );
              anchor.position(snappedPosition);
              x = snappedPosition.x;
              y = snappedPosition.y;
              const mergeIndex = this.getSameLineSnapAnchorIndex(
                linePath,
                anchorIndex,
                x,
                y,
                snapRadius,
              );
              mergeWithIndex =
                mergeIndex >= 0 && linePath.path.length > minValues
                  ? mergeIndex
                  : undefined;
            }
            if (closeOnFirstAnchorClick && anchorIndex === 0) {
              const origin = dragOrigin ?? {
                x: absoluteCoordinates[0],
                y: absoluteCoordinates[1],
              };
              const moved = Math.hypot(x - origin.x, y - origin.y);
              if (moved <= 5) {
                suppressCloseClick = true;
                this.closeShapeClick.emit();
                return;
              }
            }
            this.anchorDrag.emit({
              index: anchorIndex,
              point: [x, y],
              mergeWithIndex,
            });
          });

          if (closeOnFirstAnchorClick && anchorIndex === 0) {
            const emitCloseIfClick = (event: Konva.KonvaEventObject<Event>) => {
              event.cancelBubble = true;
              if (suppressCloseClick || longPressTriggered) {
                suppressCloseClick = false;
                return;
              }
              const origin = dragOrigin ?? {
                x: absoluteCoordinates[0],
                y: absoluteCoordinates[1],
              };
              const moved = Math.hypot(
                anchor.x() - origin.x,
                anchor.y() - origin.y,
              );
              dragOrigin = null;
              if (moved > 5) {
                return;
              }
              this.closeShapeClick.emit();
            };
            anchor.on('click', emitCloseIfClick);
            anchor.on('tap', emitCloseIfClick);
          }

          anchor.on('contextmenu', (event) => {
            event.cancelBubble = true;
            emitAnchorContextMenu(event.evt);
          });

          anchor.on('touchstart', (event) => {
            longPressTriggered = false;
            const touch = event.evt.targetTouches?.[0];
            if (!touch || !canDeleteAnchor) {
              return;
            }
            touchStartPosition = { x: touch.clientX, y: touch.clientY };
            longPressTimer = setTimeout(() => {
              longPressTriggered = true;
              clearLongPress();
              anchor.position({
                x: absoluteCoordinates[anchorIndex * 2],
                y: absoluteCoordinates[anchorIndex * 2 + 1],
              });
              updateInProgressLine();
              anchor.stopDrag();
              emitAnchorContextMenu(event.evt);
            }, 500);
          });

          anchor.on('touchmove', (event) => {
            if (!touchStartPosition || !longPressTimer) {
              return;
            }
            const touch = event.evt.targetTouches?.[0];
            if (!touch) {
              return;
            }
            const movedDistance = Math.hypot(
              touch.clientX - touchStartPosition.x,
              touch.clientY - touchStartPosition.y,
            );
            if (movedDistance > 8) {
              clearLongPress();
            }
          });

          anchor.on('mouseenter', () => {
            this.stage.container().style.cursor =
              closeOnFirstAnchorClick && anchorIndex === 0 ? 'pointer' : 'grab';
          });

          anchor.on('mouseleave', () => {
            this.stage.container().style.cursor = 'default';
          });

          anchor.on('mousedown', () => {
            dragOrigin = { x: anchor.x(), y: anchor.y() };
            this.stage.container().style.cursor =
              closeOnFirstAnchorClick && anchorIndex === 0
                ? 'pointer'
                : 'grabbing';
          });

          anchor.on('mouseup touchend touchcancel', () => {
            clearLongPress();
            this.stage.container().style.cursor = 'grab';
          });

          this.anchorLayer.add(anchor);
          anchorNodes.push(anchor);
          this.editableAnchors.push(anchor);
        }
      });
  }

  private destroyEditableAnchors() {
    this.editableAnchors.forEach((anchor) => anchor.destroy());
    this.editableAnchors = [];
  }

  /**
   * Collects absolute anchor positions from all line paths that a dragged anchor
   * can snap to. Excludes the anchor currently being moved.
   * @param excludeLinePath Line path being edited (its other anchors are still valid targets).
   * @param excludeAnchorIndex Index of the anchor being dragged, skipped for same-line targets.
   */
  private getSnapTargets(
    excludeLinePath?: LinePath,
    excludeAnchorIndex?: number,
  ): number[][] {
    const snapTargets: number[][] = [];
    const addPathTargets = (pathLine: LinePath, skipIndex?: number) => {
      const absoluteCoordinates = getAbsoluteCoordinates(
        pathLine.path,
        this.width,
        this.height,
      );
      for (let i = 0; i < absoluteCoordinates.length / 2; i++) {
        if (skipIndex === i) {
          continue;
        }
        snapTargets.push([
          absoluteCoordinates[i * 2],
          absoluteCoordinates[i * 2 + 1],
        ]);
      }
    };

    this.topoImage.linePaths.forEach((pathLine) => {
      addPathTargets(pathLine);
    });
    if (excludeLinePath && excludeLinePath.path.length >= 2) {
      addPathTargets(excludeLinePath, excludeAnchorIndex);
    }
    return snapTargets;
  }

  private getSnappedPosition(
    x: number,
    y: number,
    snapTargets: number[][],
    snapRadius: number,
  ): { x: number; y: number } {
    let closestTarget: number[] = null;
    let closestDistance = snapRadius;

    snapTargets.forEach((target) => {
      const distance = Math.hypot(x - target[0], y - target[1]);
      if (distance <= closestDistance) {
        closestDistance = distance;
        closestTarget = target;
      }
    });

    if (closestTarget) {
      return { x: closestTarget[0], y: closestTarget[1] };
    }

    return { x, y };
  }

  /**
   * Returns the index of another anchor on the same path that the given position
   * snaps onto, enabling merge-by-drag when two anchors coincide.
   * @returns Anchor index, or -1 if no snap target is within radius.
   */
  private getSameLineSnapAnchorIndex(
    linePath: LinePath,
    excludeAnchorIndex: number,
    x: number,
    y: number,
    snapRadius: number,
  ): number {
    const absoluteCoordinates = getAbsoluteCoordinates(
      linePath.path,
      this.width,
      this.height,
    );
    let closestIndex = -1;
    let closestDistance = snapRadius;

    for (let i = 0; i < absoluteCoordinates.length / 2; i++) {
      if (i === excludeAnchorIndex) {
        continue;
      }
      const distance = Math.hypot(
        x - absoluteCoordinates[i * 2],
        y - absoluteCoordinates[i * 2 + 1],
      );
      if (distance <= closestDistance) {
        closestDistance = distance;
        closestIndex = i;
      }
    }

    return closestIndex;
  }

  /**
   * Draws click targets on existing line paths so a new path can start from
   * (or pass through) an existing anchor — e.g. a sit-start congruent to a stand-start.
   * @param linePath Existing line path whose anchors become magnetic snap points.
   */
  private drawAnchors(linePath: LinePath, paint: TopoLinePaint) {
    const absoluteCoordinates = getAbsoluteCoordinates(
      linePath.path,
      this.width,
      this.height,
    );
    const normalFill = paint.color;
    const highlightFill = paint.highlight;
    for (let i = 0; i < absoluteCoordinates.length / 2; i++) {
      const anchor = new Konva.Circle({
        x: absoluteCoordinates[i * 2],
        y: absoluteCoordinates[i * 2 + 1],
        radius: 10 * this.mobileSizeFactor,
        fill: normalFill,
        stroke: paint.arrowTextColor,
        strokeWidth: 1,
        preventDefault: true,
      });
      anchor.on('click', (event) => {
        event.cancelBubble = true;
        this.anchorClick.emit([
          absoluteCoordinates[i * 2],
          absoluteCoordinates[i * 2 + 1],
        ]);
      });
      anchor.on('tap', (event) => {
        event.cancelBubble = true;
        this.anchorClick.emit([
          absoluteCoordinates[i * 2],
          absoluteCoordinates[i * 2 + 1],
        ]);
      });
      anchor.on('mouseenter', () => {
        anchor.fill(highlightFill);
        this.showMagneticAnchorHighlight(anchor, highlightFill);
        this.stage.container().style.cursor = 'pointer';
      });
      anchor.on('mouseleave', () => {
        anchor.fill(normalFill);
        this.clearMagneticAnchorHighlight();
        this.stage.container().style.cursor = 'default';
      });
      this.lineLayer.add(anchor);
    }
  }

  /**
   * Renders a non-interactive highlight copy on the anchor layer so anchors
   * hidden beneath number labels remain visibly highlighted on hover.
   */
  private showMagneticAnchorHighlight(source: Konva.Circle, fill: string) {
    this.clearMagneticAnchorHighlight();
    this.magneticAnchorHighlight = new Konva.Circle({
      x: source.x(),
      y: source.y(),
      radius: source.radius(),
      fill,
      stroke: source.stroke(),
      strokeWidth: source.strokeWidth(),
      listening: false,
    });
    this.anchorLayer.add(this.magneticAnchorHighlight);
    this.magneticAnchorHighlight.moveToTop();
  }

  private clearMagneticAnchorHighlight() {
    if (this.magneticAnchorHighlight) {
      this.magneticAnchorHighlight.destroy();
      this.magneticAnchorHighlight = null;
    }
  }

  /**
   * Redraws the line path currently being edited without a full canvas rebuild.
   */
  redrawLinePathInProgress() {
    if (!this.linePathInProgress || !this.stage) {
      return;
    }
    const stage = this.stage;
    const linePath = this.linePathInProgress;
    const token = ++this.inProgressDrawToken;
    this.paintsFor([linePath.line]).subscribe(([paint]) => {
      if (
        this.stage !== stage ||
        token !== this.inProgressDrawToken ||
        this.linePathInProgress !== linePath
      ) {
        return;
      }
      if (linePath.konvaLine) {
        linePath.konvaLine.destroy();
        linePath.konvaLine = null;
      }
      linePath.konvaNumberGroup?.destroy();
      linePath.konvaNumberGroup = null;
      linePath.konvaRect = null;
      linePath.konvaText = null;
      this.destroyEditableAnchors();
      this.destroyTabuInProgress();
      this.drawUnassignedTabuHolds();
      this.drawTabuHolds(linePath, {
        visible: true,
        targetLayer: this.focusLayer,
      });
      const editingLine = this.drawMode === 'line';
      if (linePath.path.length >= 2) {
        this.drawLine(linePath, 1, editingLine, this.focusLayer, paint);
        if (this.linePathInProgressNumber != null) {
          this.placeLineLabel(
            linePath,
            this.getLineLabel(
              linePath,
              this.canvasLabelText(
                linePath,
                String(this.linePathInProgressNumber),
              ),
            ),
            true,
            paint,
          );
        }
      }
      this.drawTabuInProgress();
      if (editingLine && linePath.path.length >= 2) {
        this.drawEditableAnchors(linePath);
      } else if (this.drawMode === 'tabu' && this.tabuInProgress?.length >= 2) {
        this.drawEditableTabuAnchors();
      }
    });
  }

  private drawUnassignedTabuHolds() {
    this.destroyUnassignedTabuHolds();
    const layer = this.lineLayer;
    if (!layer) {
      return;
    }
    const unassigned = subtractTabuAreas(
      this.allTabuAreas,
      this.linePathInProgress?.tabuAreaIds,
    );
    unassigned.forEach((area) => {
      if (!isCompleteTabuPolygon(area.path)) {
        return;
      }
      const shape = createTabuPolygon(area.path, this.width, this.height, {
        closed: true,
        listening: false,
        opacity: TABU_HOLD_UNASSIGNED_OPACITY,
        lineSizeMultiplicator: this.lineSizeMultiplicator,
      });
      layer.add(shape);
      this.unassignedTabuShapes.push(shape);
    });
  }

  private destroyUnassignedTabuHolds() {
    this.unassignedTabuShapes.forEach((shape) => shape.destroy());
    this.unassignedTabuShapes = [];
  }

  private drawTabuInProgress() {
    this.destroyTabuInProgress();
    if (!this.tabuInProgress || this.tabuInProgress.length < 4) {
      return;
    }
    const shape = createTabuPolygon(
      this.tabuInProgress,
      this.width,
      this.height,
      {
        closed: false,
        listening: false,
        lineSizeMultiplicator: this.lineSizeMultiplicator,
      },
    );
    this.focusLayer.add(shape);
    this.tabuInProgressShape = shape;
  }

  private destroyTabuInProgress() {
    if (this.tabuInProgressShape) {
      this.tabuInProgressShape.destroy();
      this.tabuInProgressShape = null;
    }
  }

  private drawEditableTabuAnchors() {
    const tabuPath = new LinePath();
    tabuPath.path = this.tabuInProgress;
    tabuPath.konvaLine = this.tabuInProgressShape;
    this.drawEditableAnchors(tabuPath, {
      minValues: 6,
      magnetic: false,
      closeOnFirstAnchorClick: isCompleteTabuPolygon(this.tabuInProgress),
    });
  }

  private emitImageClick() {
    const pointer = this.stage?.getPointerPosition();
    if (!pointer) {
      return;
    }
    this.imageClick.emit([
      pointer.x * (1 / this.scale),
      pointer.y * (1 / this.scale),
    ]);
  }
}

/**
 * Drops the click a finger-up sends after a long-press has opened the menu.
 * The listener stays quiet until the pointer is released, then catches that click.
 */
function swallowClickAfterPointerRelease(): void {
  let released = false;
  const stopClick = (event: Event) => {
    if (!released) {
      return;
    }
    cleanup();
    event.preventDefault();
    event.stopPropagation();
  };
  const onRelease = () => {
    released = true;
    document.removeEventListener('pointerup', onRelease, true);
    document.removeEventListener('touchend', onRelease, true);
    window.setTimeout(cleanup, 400);
  };
  const cleanup = () => {
    document.removeEventListener('click', stopClick, true);
    document.removeEventListener('pointerup', onRelease, true);
    document.removeEventListener('touchend', onRelease, true);
  };
  document.addEventListener('click', stopClick, true);
  document.addEventListener('pointerup', onRelease, true);
  document.addEventListener('touchend', onRelease, true);
}
