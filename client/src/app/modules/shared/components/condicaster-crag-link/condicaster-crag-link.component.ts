import {
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideInfo } from '@ng-icons/lucide';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { Coordinates } from '../../../../interfaces/coordinates.interface';
import {
  CondicasterCragHit,
  CondicasterService,
} from '../../../../services/crud/condicaster.service';
import { CondicasterCragSearchComponent } from '../condicaster-crag-search/condicaster-crag-search.component';

export type CondicasterCragLink = {
  cragId: number;
  name: string | null;
};

@Component({
  selector: 'lc-condicaster-crag-link',
  templateUrl: './condicaster-crag-link.component.html',
  styleUrl: './condicaster-crag-link.component.scss',
  providers: [provideIcons({ lucideInfo })],
  imports: [
    TranslocoDirective,
    RouterLink,
    NgIcon,
    HlmAlert,
    HlmAlertDescription,
    HlmButton,
  ],
})
export class CondicasterCragLinkComponent {
  public readonly cragId = input<number | null>(null);
  public readonly cragName = input<string | null>(null);
  public readonly coordinates = input<Coordinates | null>(null);
  public readonly linkChange = output<CondicasterCragLink | null>();

  /** True once the quota answer is in. Search stays off until then. */
  protected readonly quotaLoaded = signal(false);
  /** No daily budget left for a new distinct CondiCaster crag. */
  protected readonly quotaBlocked = signal(false);

  private dialogs = inject(HlmDialogService);
  private transloco = inject(TranslocoService);
  private condicaster = inject(CondicasterService);
  private destroyRef = inject(DestroyRef);

  constructor() {
    this.condicaster
      .getQuota()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (quota) => {
          this.quotaLoaded.set(true);
          this.quotaBlocked.set(
            quota.enabled &&
              (quota.roomForMore == null || quota.roomForMore < 1),
          );
        },
        error: () => {
          this.quotaLoaded.set(true);
          this.quotaBlocked.set(true);
        },
      });
  }

  protected searchDisabled(): boolean {
    return !this.quotaLoaded() || this.quotaBlocked();
  }

  protected openSearch(): void {
    if (this.searchDisabled()) {
      return;
    }
    const ref = this.dialogs.open(CondicasterCragSearchComponent, {
      title: this.transloco.translate(marker('condicaster.search.title')),
      contentClass: 'max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg',
      context: { coordinates: this.coordinates() },
    });
    ref.closed$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        const hit = result as CondicasterCragHit | undefined;
        if (!hit?.cragId) {
          return;
        }
        this.linkChange.emit({ cragId: hit.cragId, name: hit.name || null });
      });
  }

  protected clear(): void {
    this.linkChange.emit(null);
  }
}
