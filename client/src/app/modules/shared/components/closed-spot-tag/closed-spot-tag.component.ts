import { Component, Input, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideBan, lucideCircleHelp } from '@ng-icons/lucide';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { HlmPopoverImports } from '@spartan-ng/helm/popover';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  ClosedSpotType,
  ClosureStateService,
} from '../../../../services/crud/closure-state.service';
import { ClosedSpotAlertComponent } from '../closed-spot-alert/closed-spot-alert.component';
import { ClosureReasonAlert } from '../../../../models/closure-reason-alert';
import { injectDisableHeaderChipTooltip } from '../header-chip-tooltip';

@Component({
  selector: 'lc-closed-spot-tag',
  imports: [
    NgIcon,
    HlmBadge,
    HlmTooltip,
    ...HlmPopoverImports,
    HlmSpinner,
    TranslocoDirective,
    ClosedSpotAlertComponent,
  ],
  providers: [provideIcons({ lucideBan, lucideCircleHelp })],
  templateUrl: './closed-spot-tag.component.html',
  styleUrl: './closed-spot-tag.component.scss',
})
export class ClosedSpotTagComponent {
  protected readonly disableTooltip = injectDisableHeaderChipTooltip();
  @Input({ required: true }) spotType: ClosedSpotType;
  @Input({ required: true }) slug: string;
  /** When already loaded (e.g. detail view), skip the closure-state request. */
  @Input() reasons: ClosureReasonAlert[] | null = null;
  @Input() closureIsPermanent = true;

  protected readonly loading = signal(false);
  protected readonly loadError = signal(false);
  protected readonly loadedReasons = signal<ClosureReasonAlert[] | null>(null);
  protected readonly loadedClosureIsPermanent = signal<boolean | null>(null);

  private closureStateService = inject(ClosureStateService);
  private loadStarted = false;

  protected onTagClick(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
  }

  protected onPopoverState(state: string): void {
    if (state === 'open') {
      this.onPopoverShow();
    }
  }

  protected onPopoverShow(): void {
    if (
      this.hasPreloadedReasons() ||
      this.loadedReasons() !== null ||
      this.loadStarted
    ) {
      return;
    }
    this.loadStarted = true;
    this.loading.set(true);
    this.loadError.set(false);
    this.closureStateService
      .getClosureState(this.spotType, this.slug)
      .subscribe({
        next: (state) => {
          this.loadedReasons.set(state.closedReasons);
          this.loadedClosureIsPermanent.set(state.closureIsPermanent);
          this.loading.set(false);
        },
        error: () => {
          this.loadError.set(true);
          this.loading.set(false);
        },
      });
  }

  protected get displayReasons(): ClosureReasonAlert[] | null {
    if (this.loadedReasons() !== null) {
      return this.loadedReasons();
    }
    if (this.hasPreloadedReasons()) {
      return this.reasons;
    }
    return null;
  }

  private hasPreloadedReasons(): boolean {
    return this.reasons !== null && this.reasons !== undefined;
  }

  protected get isPermanentClosure(): boolean {
    if (this.loadedClosureIsPermanent() !== null) {
      return this.loadedClosureIsPermanent();
    }
    return this.closureIsPermanent;
  }
}
