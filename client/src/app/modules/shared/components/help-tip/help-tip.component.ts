import {
  Component,
  DestroyRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleHelp } from '@ng-icons/lucide';
import { BrnPopover } from '@spartan-ng/brain/popover';
import { HlmPopoverImports } from '@spartan-ng/helm/popover';

/**
 * Help that has no other action. Spartan tooltips ignore touch, so a tap
 * opens this popover. A mouse or pen still opens it on hover.
 */
@Component({
  selector: 'lc-help-tip',
  templateUrl: './help-tip.component.html',
  styleUrl: './help-tip.component.scss',
  imports: [NgIcon, ...HlmPopoverImports],
  providers: [provideIcons({ lucideCircleHelp })],
})
export class HelpTipComponent {
  readonly text = input.required<string>();

  private readonly popover = viewChild.required<BrnPopover>('popover');
  private readonly destroyRef = inject(DestroyRef);

  protected readonly opened = signal(false);
  private pinned = false;
  private hovering = false;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.clearCloseTimer());
  }

  protected onState(state: 'open' | 'closed'): void {
    this.opened.set(state === 'open');
    if (state === 'closed') {
      this.pinned = false;
    }
  }

  protected onPointerEnter(event: PointerEvent): void {
    if (!this.isHoverPointer(event)) {
      return;
    }
    this.hovering = true;
    this.clearCloseTimer();
    this.show(event.currentTarget);
  }

  protected onPointerLeave(event: PointerEvent): void {
    if (!this.isHoverPointer(event)) {
      return;
    }
    this.hovering = false;
    this.scheduleClose();
  }

  protected onContentEnter(): void {
    this.hovering = true;
    this.clearCloseTimer();
  }

  protected onContentLeave(event: PointerEvent): void {
    if (!this.isHoverPointer(event)) {
      return;
    }
    this.hovering = false;
    this.scheduleClose();
  }

  protected onClick(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.pinned) {
      this.pinned = false;
      this.popover().close();
      return;
    }
    this.pinned = true;
    this.show(event.currentTarget);
  }

  private show(origin: EventTarget | null): void {
    if (!(origin instanceof HTMLElement)) {
      return;
    }
    const popover = this.popover();
    popover.setOrigin(origin);
    popover.open();
  }

  private scheduleClose(): void {
    this.clearCloseTimer();
    this.closeTimer = setTimeout(() => {
      this.closeTimer = null;
      if (!this.hovering && !this.pinned) {
        this.popover().close();
      }
    }, 200);
  }

  private clearCloseTimer(): void {
    if (this.closeTimer !== null) {
      clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
  }

  private isHoverPointer(event: PointerEvent): boolean {
    return event.pointerType === 'mouse' || event.pointerType === 'pen';
  }
}
