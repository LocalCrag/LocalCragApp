import {
  Component,
  Input,
  OnChanges,
  SimpleChanges,
  ViewEncapsulation,
} from '@angular/core';
import { LinePath } from '../../../../models/line-path';
import { Label } from './point-feature-label-placement';
import Konva from 'konva';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEye } from '@ng-icons/lucide';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { TopoLinePaint } from '../../../../utility/scale/topo-line-color';
import {
  linePathsForTopoCanvas,
  topoLinePathDisplayNumbers,
} from '../../../../utility/topo/line-path-variants';
import { getAbsoluteCoordinates } from './topo-image-canvas.utils';
import { TopoImageCanvasBase } from './topo-image-canvas.base';
import {
  isSingleAnchorLinePath,
  linePathShowsCanvasPath,
} from '../../../../utility/topo/line-path-anchors';

/**
 * Read-only topo image with drawn line paths and optional number labels.
 */
@Component({
  selector: 'lc-topo-image',
  templateUrl: './topo-image.component.html',
  styleUrls: ['./topo-image.component.scss'],
  encapsulation: ViewEncapsulation.None,
  imports: [HlmSkeleton, NgIcon],
  providers: [provideIcons({ lucideEye })],
})
export class TopoImageViewerComponent
  extends TopoImageCanvasBase
  implements OnChanges
{
  @Input() showLineNumbers = false;
  /** When false, paths whose line is a variant are not drawn. */
  @Input() includeVariants = true;
  /** When `hover`, tabu polygons stay hidden until the matching line is highlighted. */
  @Input() tabuHoldsVisibility: 'always' | 'hover' = 'always';

  /** Layer used to bring a hovered line + label above others. */
  private focusLayer: Konva.Layer;
  /** Drops a line draw that was superseded by a newer one on the same stage. */
  private visibleLineDraw = 0;

  ngOnChanges(changes: SimpleChanges) {
    if (
      this.topoImage &&
      changes['topoImage'] &&
      !changes['topoImage'].firstChange
    ) {
      setTimeout(() => this.render());
      return;
    }
    if (
      changes['includeVariants'] &&
      !changes['includeVariants'].firstChange &&
      this.stage
    ) {
      this.redrawVisibleLines();
    }
  }

  protected drawLinesAndLabels() {
    this.syncCanvasDimensionsFromImage();
    this.createKonvaStageAndLayer();
    this.drawVisibleLines();
  }

  /** Swaps the drawn lines without loading the photo again. */
  private redrawVisibleLines() {
    this.clearLineGraphics();
    this.drawVisibleLines();
  }

  private clearLineGraphics() {
    for (const linePath of this.topoImage.linePaths ?? []) {
      linePath.konvaLine?.destroy();
      linePath.konvaLine = null;
      linePath.konvaTabuShapes?.forEach((shape) => shape.destroy());
      linePath.konvaTabuShapes = [];
      linePath.konvaNumberGroup?.destroy();
      linePath.konvaNumberGroup = null;
      linePath.konvaRect = null;
      linePath.konvaText = null;
    }
    this.focusLayer?.destroyChildren();
  }

  private drawVisibleLines() {
    const stage = this.stage;
    const generation = ++this.visibleLineDraw;
    const orderedLinePaths = linePathsForTopoCanvas(
      this.topoImage.linePaths,
      this.includeVariants,
    );
    const displayNumbers = topoLinePathDisplayNumbers(this.topoImage.linePaths);
    this.paintsFor(orderedLinePaths.map((linePath) => linePath.line)).subscribe(
      (paints) => {
        if (this.stage !== stage || generation !== this.visibleLineDraw) {
          return;
        }
        const labels: Label[] = [];
        const labeledPaths: LinePath[] = [];
        const labelPaints: TopoLinePaint[] = [];
        orderedLinePaths.forEach((linePath, index) => {
          this.drawTabuHolds(linePath, {
            visible: this.tabuHoldsVisibility === 'always',
          });
          this.drawLine(linePath, 1, paints[index]);
          // A single anchor is always a color square. Other paths show a
          // numbered square only when this view asks for line numbers.
          if (this.showLineNumbers || isSingleAnchorLinePath(linePath.path)) {
            labeledPaths.push(linePath);
            labelPaints.push(paints[index]);
            const labelText = this.canvasLabelText(
              linePath,
              displayNumbers.get(linePath) ?? '1',
              this.showLineNumbers,
            );
            labels.push(this.getLineLabel(linePath, labelText));
          }
        });

        if (labels.length > 0) {
          this.placeLineLabels(labeledPaths, labels, false, labelPaints);
        }
      },
    );
  }

  private createKonvaStageAndLayer() {
    this.destroyStage();
    // Allow page scroll over read-only topo canvases (Konva defaults to
    // preventDefault: true, which blocks touch/wheel scrolling).
    this.stage = new Konva.Stage({
      container: this.konvaContainer.nativeElement,
      width: this.width,
      height: this.height,
      preventDefault: false,
    });
    this.lineLayer = new Konva.Layer({ preventDefault: false });
    this.stage.add(this.lineLayer);
    this.numberLayer = new Konva.Layer({ preventDefault: false });
    this.stage.add(this.numberLayer);
    this.focusLayer = new Konva.Layer({ preventDefault: false });
    this.stage.add(this.focusLayer);

    const background = new Konva.Rect({
      width: this.width,
      height: this.height,
      preventDefault: false,
    });
    background.fillPatternImage(this.backgroundImage);
    this.fitStage();
    this.lineLayer.add(background);
  }

  private drawLine(linePath: LinePath, opacity: number, paint: TopoLinePaint) {
    linePath.konvaFocusLayer = this.focusLayer;
    linePath.konvaNumberLayer = this.numberLayer;
    linePath.konvaLineLayer = this.lineLayer;
    // One anchor positions the number and does not draw a line.
    if (!linePathShowsCanvasPath(linePath.path)) {
      linePath.konvaLine = null;
      return;
    }
    const line = new Konva.Arrow({
      points: getAbsoluteCoordinates(linePath.path, this.width, this.height),
      stroke: paint.color,
      fill: paint.color,
      strokeWidth: 2 * this.lineSizeMultiplicator,
      lineCap: 'square',
      tension: 0,
      pointerLength: 6 * this.lineSizeMultiplicator,
      pointerWidth: 6 * this.lineSizeMultiplicator,
      opacity,
      listening: false,
    });
    this.lineLayer.add(line);
    linePath.konvaLine = line;
  }
}
