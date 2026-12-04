import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnDestroy,
  inject,
  signal,
} from '@angular/core';
import { Line } from '../../../models/line';
import { TranslocoDirective, TranslocoPipe } from '@jsverse/transloco';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { OutdoorModeDirective } from '../../shared/directives/outdoor-mode.directive';

/**
 * Component that lists boolean properties of lines in text form.
 * The text wraps. Add the `clip-line` class where it must stay on one line;
 * hovering a clipped list shows the full text.
 */
@Component({
  selector: 'lc-line-bool-prop-list',
  templateUrl: './line-bool-prop-list.component.html',
  styleUrls: ['./line-bool-prop-list.component.scss'],
  imports: [
    TranslocoDirective,
    TranslocoPipe,
    HlmTooltip,
    OutdoorModeDirective,
  ],
})
export class LineBoolPropListComponent implements AfterViewInit, OnDestroy {
  @Input() line: Line;

  private elementRef = inject(ElementRef<HTMLElement>);
  private mutationObserver: MutationObserver;
  protected readonly fullLabel = signal('');

  ngAfterViewInit() {
    const host = this.elementRef.nativeElement;
    // Defer the tooltip text so writing it during the current check does not
    // throw ExpressionChangedAfterItHasBeenCheckedError.
    const update = () => queueMicrotask(() => this.refreshLabel());
    this.mutationObserver = new MutationObserver(update);
    this.mutationObserver.observe(host, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    update();
  }

  ngOnDestroy() {
    this.mutationObserver?.disconnect();
  }

  private refreshLabel() {
    const label = [
      ...this.elementRef.nativeElement.querySelectorAll(':scope > span'),
    ]
      .map((span) => (span.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter((text) => text.length > 0)
      .join(', ');
    if (label === this.fullLabel()) {
      return;
    }
    this.fullLabel.set(label);
  }
}
