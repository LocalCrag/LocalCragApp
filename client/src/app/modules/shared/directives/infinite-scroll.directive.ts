import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  afterEveryRender,
  Directive,
  ElementRef,
  HostListener,
  inject,
  output,
} from '@angular/core';
import { InfiniteScrollDirective } from 'ngx-infinite-scroll';

/**
 * Endless scroll for a load-more button.
 *
 * Window scrolling near the bottom of the page requests the next page, and so
 * does clicking the button. ngx-infinite-scroll only reacts to scroll events,
 * so while the button is already on screen the next page is requested too.
 *
 * The button must be disabled while a page request is in flight. That pause is
 * what stops the visible-button check from requesting every page in one turn.
 */
@Directive({
  selector: 'button[lcInfiniteScroll]',
  hostDirectives: [InfiniteScrollDirective],
})
export class LcInfiniteScrollDirective {
  private readonly host = inject<ElementRef<HTMLButtonElement>>(ElementRef);
  private readonly scroller = inject(InfiniteScrollDirective);

  /** Ask the parent list for the next page. */
  readonly loadMore = output<void>();

  constructor() {
    this.scroller.infiniteScrollDistance = 2;
    this.scroller.infiniteScrollThrottle = 50;
    this.scroller.scrolled
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.requestNextPage());

    afterEveryRender(() => {
      if (this.isInView()) {
        this.requestNextPage();
      }
    });
  }

  @HostListener('click')
  protected onClick(): void {
    this.requestNextPage();
  }

  private requestNextPage(): void {
    if (this.host.nativeElement.disabled) {
      return;
    }
    this.loadMore.emit();
  }

  private isInView(): boolean {
    const button = this.host.nativeElement;
    return (
      button.isConnected &&
      !button.disabled &&
      button.getBoundingClientRect().top <= window.innerHeight
    );
  }
}
