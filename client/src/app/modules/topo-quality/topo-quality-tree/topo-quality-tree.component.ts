import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { combineLatest, EMPTY, Subject } from 'rxjs';
import { catchError, startWith, switchMap } from 'rxjs/operators';
import { TopoQualityTree } from '../../../models/topo-quality';
import { TopoQualityService } from '../../../services/crud/topo-quality.service';
import { TopoQualityBarComponent } from '../topo-quality-bar/topo-quality-bar.component';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import {
  lucideChevronDown,
  lucideChevronRight,
  lucideCircleHelp,
  lucideInfo,
} from '@ng-icons/lucide';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  providers: [
    provideIcons({
      lucideChevronDown,
      lucideChevronRight,
      lucideCircleHelp,
      lucideInfo,
    }),
  ],
  selector: 'lc-topo-quality-tree',
  imports: [
    LoadErrorComponent,
    TranslocoDirective,
    RouterLink,
    TopoQualityBarComponent,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    HlmSkeleton,
    NgIcon,
  ],
  templateUrl: './topo-quality-tree.component.html',
  styleUrl: './topo-quality-tree.component.scss',
})
export class TopoQualityTreeComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private topoQualityService = inject(TopoQualityService);

  tree = signal<TopoQualityTree | null>(null);
  loading = signal(true);
  failed = signal(false);
  regionExpanded = true;
  readonly skeletonRows = ['10rem', '7rem', '12rem', '9rem'];
  expandedCrags = new Set<string>();
  expandedSectors = new Set<string>();

  /** Emits when the user asks to load again after a failed load. */
  private readonly retry$ = new Subject<void>();

  /** Loads again after a failed load. */
  retryLoad() {
    this.retry$.next();
  }

  ngOnInit() {
    combineLatest([
      this.route.queryParamMap,
      this.retry$.pipe(startWith(undefined)),
    ])
      .pipe(
        switchMap(([params]) => {
          this.loading.set(true);
          this.failed.set(false);
          return this.topoQualityService
            .tree(params.get('excludeSecret') === 'true')
            .pipe(
              catchError(() => {
                this.loading.set(false);
                this.failed.set(true);
                // Don't keep the previous tree next to the error alert.
                this.tree.set(null);
                return EMPTY;
              }),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((tree) => {
        this.tree.set(tree);
        this.loading.set(false);
      });
  }

  sectorKey(cragSlug: string, sectorSlug: string): string {
    return `${cragSlug}/${sectorSlug}`;
  }

  toggle(set: Set<string>, id: string) {
    if (set.has(id)) {
      set.delete(id);
    } else {
      set.add(id);
    }
  }
}
