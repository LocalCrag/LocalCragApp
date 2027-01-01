import { booleanAttribute, Component, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleX, lucideRefreshCw } from '@ng-icons/lucide';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { LoadingButtonComponent } from '../loading-button/loading-button.component';

/**
 * Shown in place of a list, a tab's content or a form when its first load
 * failed: a short message and a button that asks for the data again.
 *
 * Without it the skeleton would stay for good, and the "no items" message
 * would be untrue.
 *
 * Plain request (tab, form): keep a `loadFailed` signal next to the data. Set
 * it in the `error` handler and clear it when the request starts again.
 *
 * ```html
 * @if (data(); as data) {
 *   ...
 * } @else if (loadFailed()) {
 *   <lc-load-error (retry)="load()" />
 * } @else {
 *   <!-- skeleton -->
 * }
 * ```
 *
 * ```typescript
 * load(): void {
 *   this.loadFailed.set(false);
 *   this.service.get().subscribe({
 *     next: (data) => this.data.set(data),
 *     error: () => this.loadFailed.set(true),
 *   });
 * }
 * ```
 *
 * Paginated list: declare `firstPageFailed = false` on the list. The helpers
 * in `utility/paginated-list.ts` then keep it up to date, and the template
 * shows `<lc-load-error (retry)="loadFirstPage()" />` while it is true,
 * before the check for an empty list.
 */
@Component({
  selector: 'lc-load-error',
  imports: [
    TranslocoDirective,
    HlmAlert,
    HlmAlertDescription,
    NgIcon,
    LoadingButtonComponent,
  ],
  providers: [provideIcons({ lucideCircleX, lucideRefreshCw })],
  templateUrl: './load-error.component.html',
  styleUrl: './load-error.component.scss',
})
export class LoadErrorComponent {
  /** Translated text that replaces the default message. */
  readonly message = input<string | null>(null);
  /**
   * Disables the button and shows its spinner. Only needed where the error
   * stays on screen while the retry runs; not when the skeleton returns.
   */
  readonly retrying = input(false, { transform: booleanAttribute });
  /** Emits when the user asks to load again. */
  readonly retry = output<void>();
}
