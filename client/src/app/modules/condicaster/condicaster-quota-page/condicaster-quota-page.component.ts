import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { Store } from '@ngrx/store';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCircleX, lucideInfo } from '@ng-icons/lucide';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import {
  CondicasterQuota,
  CondicasterQuotaEntry,
  CondicasterService,
} from '../../../services/crud/condicaster.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-condicaster-quota-page',
  templateUrl: './condicaster-quota-page.component.html',
  styleUrl: './condicaster-quota-page.component.scss',
  providers: [provideIcons({ lucideCircleX, lucideInfo })],
  imports: [
    LoadErrorComponent,
    TranslocoDirective,
    RouterLink,
    NgIcon,
    HlmAlert,
    HlmAlertDescription,
    HlmSkeleton,
  ],
})
export class CondicasterQuotaPageComponent implements OnInit {
  readonly quota = signal<CondicasterQuota | null>(null);
  readonly failed = signal(false);

  private condicasterService = inject(CondicasterService);
  private pageTitleService = inject(PageTitleService);
  private title = inject(Title);
  private transloco = inject(TranslocoService);
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const heading = this.transloco.translate(marker('condicasterQuota.title'));
    this.pageTitleService.setTitle(heading);
    this.store
      .select(selectInstanceName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((instanceName) => {
        this.title.setTitle(
          `${this.transloco.translate(marker('condicasterQuota.browserTitle'))} - ${instanceName}`,
        );
      });
    this.loadQuota();
  }

  /** Loads the quota. Also the retry after a failed load. */
  loadQuota(): void {
    this.failed.set(false);
    this.condicasterService
      .getQuota()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (quota) => this.quota.set(quota),
        error: () => this.failed.set(true),
      });
  }

  usedPercent(quota: CondicasterQuota): number | null {
    return this.shareOfLimit(quota.used, quota.limit);
  }

  calculatedPercent(quota: CondicasterQuota): number | null {
    return this.shareOfLimit(quota.projectedDailyRequests, quota.limit);
  }

  private shareOfLimit(
    amount: number | null,
    limit: number | null,
  ): number | null {
    if (limit == null || limit <= 0 || amount == null) {
      return null;
    }
    return Math.min(100, Math.max(0, (amount / limit) * 100));
  }

  /**
   * Keys built at runtime, listed for transloco-keys-manager:
   * t(condicasterQuota.level.crag)
   * t(condicasterQuota.level.sector)
   * t(condicasterQuota.level.area)
   */
  spotLink(entry: CondicasterQuotaEntry): string[] | null {
    if (!entry.cragSlug) {
      return null;
    }
    if (entry.level === 'crag') {
      return ['/topo', entry.cragSlug];
    }
    if (!entry.sectorSlug) {
      return null;
    }
    if (entry.level === 'sector') {
      return ['/topo', entry.cragSlug, entry.sectorSlug];
    }
    if (!entry.areaSlug) {
      return null;
    }
    return ['/topo', entry.cragSlug, entry.sectorSlug, entry.areaSlug];
  }

  place(entry: CondicasterQuotaEntry): string {
    if (entry.level === 'area') {
      return [entry.cragName, entry.sectorName].filter(Boolean).join(' · ');
    }
    if (entry.level === 'sector') {
      return entry.cragName;
    }
    return '';
  }
}
