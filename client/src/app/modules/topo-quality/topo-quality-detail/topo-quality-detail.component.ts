import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { combineLatest, EMPTY } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowLeft, lucideCircleX } from '@ng-icons/lucide';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HelpTipComponent } from '../../shared/components/help-tip/help-tip.component';
import {
  TopoQualityDetail,
  TopoQualityItem,
  itemCrumbs,
  itemLink,
} from '../../../models/topo-quality';
import { TopoQualityService } from '../../../services/crud/topo-quality.service';
import { TopoQualityBarComponent } from '../topo-quality-bar/topo-quality-bar.component';

/**
 * Check keys come from the server (util/topo_quality_score.py) and are
 * listed here for transloco-keys-manager:
 * t(topoQuality.ui.check.lineDrawn, topoQuality.ui.checkHint.lineDrawn)
 * t(topoQuality.ui.check.lineStyle, topoQuality.ui.checkHint.lineStyle)
 * t(topoQuality.ui.check.spotImage, topoQuality.ui.checkHint.spotImage)
 * t(topoQuality.ui.check.topoGps, topoQuality.ui.checkHint.topoGps)
 * t(topoQuality.ui.check.spotGps, topoQuality.ui.checkHint.spotGps)
 * t(topoQuality.ui.check.spotParking, topoQuality.ui.checkHint.spotParking)
 * t(topoQuality.ui.check.spotDescription, topoQuality.ui.checkHint.spotDescription)
 * t(topoQuality.ui.check.lineDescriptions, topoQuality.ui.checkHint.lineDescriptions)
 * t(topoQuality.ui.check.lineVideo, topoQuality.ui.checkHint.lineVideo)
 * t(topoQuality.ui.check.lineFa, topoQuality.ui.checkHint.lineFa)
 */
@Component({
  selector: 'lc-topo-quality-detail',
  imports: [
    TranslocoDirective,
    RouterLink,
    HlmAlert,
    HlmAlertDescription,
    HelpTipComponent,
    NgIcon,
    TopoQualityBarComponent,
  ],
  providers: [provideIcons({ lucideArrowLeft, lucideCircleX })],
  templateUrl: './topo-quality-detail.component.html',
  styleUrl: './topo-quality-detail.component.scss',
})
export class TopoQualityDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private topoQualityService = inject(TopoQualityService);

  detail = signal<TopoQualityDetail | null>(null);
  loading = true;
  failed = signal(false);
  itemLink = itemLink;
  itemCrumbs = itemCrumbs;

  ngOnInit() {
    combineLatest([
      this.route.paramMap,
      this.route.queryParamMap,
      this.route.data,
    ])
      .pipe(
        switchMap(([params, query, data]) => {
          const level = data['level'] as string;
          this.loading = true;
          this.failed.set(false);
          return this.topoQualityService
            .detail(
              level,
              {
                cragSlug: params.get('cragSlug') ?? undefined,
                sectorSlug: params.get('sectorSlug') ?? undefined,
                areaSlug: params.get('areaSlug') ?? undefined,
              },
              query.get('excludeSecret') === 'true',
            )
            .pipe(
              catchError(() => {
                this.loading = false;
                this.failed.set(true);
                // Don't keep the previous report next to the error alert.
                this.detail.set(null);
                return EMPTY;
              }),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((detail) => {
        this.detail.set(detail);
        this.loading = false;
      });
  }

  itemName(item: TopoQualityItem, untitled: string): string {
    return item.name || untitled;
  }
}
