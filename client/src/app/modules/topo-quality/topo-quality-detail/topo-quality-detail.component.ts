import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { combineLatest, EMPTY, Subject } from 'rxjs';
import { catchError, startWith, switchMap } from 'rxjs/operators';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowLeft } from '@ng-icons/lucide';
import { HelpTipComponent } from '../../shared/components/help-tip/help-tip.component';
import {
  TopoQualityDetail,
  TopoQualityItem,
  itemCrumbs,
  itemLink,
} from '../../../models/topo-quality';
import { TopoQualityService } from '../../../services/crud/topo-quality.service';
import { TopoQualityBarComponent } from '../topo-quality-bar/topo-quality-bar.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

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
    LoadErrorComponent,
    TranslocoDirective,
    RouterLink,
    HelpTipComponent,
    NgIcon,
    TopoQualityBarComponent,
  ],
  providers: [provideIcons({ lucideArrowLeft })],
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

  /** Emits when the user asks to load again after a failed load. */
  private readonly retry$ = new Subject<void>();

  /** Loads again after a failed load. */
  retryLoad() {
    this.retry$.next();
  }

  ngOnInit() {
    combineLatest([
      this.route.paramMap,
      this.route.queryParamMap,
      this.route.data,
      this.retry$.pipe(startWith(undefined)),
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
