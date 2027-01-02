import { Component, OnInit, inject, DestroyRef, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { select, Store } from '@ngrx/store';
import { Title } from '@angular/platform-browser';
import { EMPTY, forkJoin, throwError } from 'rxjs';
import { catchError, map, take } from 'rxjs/operators';
import { waitForAuthState } from '../../../guards/wait-for-auth';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { RulesAlertService } from '../../../services/core/rules-alert.service';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { Region } from '../../../models/region';
import { RegionService } from '../../../services/crud/region.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import {
  selectInstanceName,
  selectBgImage,
} from '../../../ngrx/selectors/instance-settings.selectors';

interface PageMenuItem {
  label?: string;
  icon?: string;
  routerLink?: string | unknown[];
  routerLinkActiveOptions?: { exact?: boolean };
  visible?: boolean;
  badge?: string;
  slug?: string;
  [key: string]: unknown;
}

@Component({
  selector: 'lc-region',
  imports: [RouterOutlet, LoadErrorComponent],
  templateUrl: './region.component.html',
  styleUrl: './region.component.scss',
})
export class RegionComponent implements OnInit {
  public region: Region;
  public items: PageMenuItem[];

  private regionsService = inject(RegionService);
  private translocoService = inject(TranslocoService);
  private languageService = inject(LanguageService);
  private destroyRef = inject(DestroyRef);
  private router = inject(Router);
  private store = inject(Store);
  private title = inject(Title);
  private pageTitleService = inject(PageTitleService);
  private rulesAlertService = inject(RulesAlertService);

  /** A request of the page failed, so the page cannot be shown yet. */
  public readonly loadFailed = signal(false);

  ngOnInit() {
    this.loadRegion();
  }

  /** Loads the region. Also the retry after a failed load. */
  loadRegion() {
    this.region = null;
    this.loadFailed.set(false);
    forkJoin([
      this.regionsService.getRegion().pipe(
        catchError((e) => {
          if (e.status === 404) {
            this.router.navigate(['/not-found']);
            return EMPTY;
          }
          return throwError(() => e);
        }),
      ),
      waitForAuthState(this.store).pipe(map((auth) => !!auth.user?.moderator)),
      this.store.pipe(select(selectBgImage), take(1)),
    ])
      .pipe(
        catchError((e) => {
          this.loadFailed.set(true);
          // An ended session is handled by the auth flow, so it is not
          // passed on as an unhandled error.
          if (e.status === 401) {
            return EMPTY;
          }
          return throwError(() => e);
        }),
      )
      .subscribe(([region, isModerator, bgImage]) => {
        this.region = region;
        this.pageTitleService.setPortraitTitle(
          region.name,
          region.image,
          bgImage,
        );
        this.rulesAlertService.setContext({ region });
        this.store
          .select(selectInstanceName)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((instanceName) => {
            this.title.setTitle(`${region.name} - ${instanceName}`);
          });
        this.buildItems(region, isModerator);
        this.languageService.renderedLanguage$
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((rendered) => {
            if (!rendered) return;
            this.buildItems(region, isModerator);
          });
      });
  }

  private buildItems(region: Region, isModerator: boolean) {
    this.items = [
      {
        label: this.translocoService.translate(marker('region.infos')),
        icon: 'pi pi-fw pi-info-circle',
        routerLink: `/topo`,
        routerLinkActiveOptions: { exact: true },
        visible: true,
      },
      {
        label: this.translocoService.translate(marker('region.rules')),
        icon: 'pi pi-fw pi-exclamation-triangle',
        routerLink: `/topo/rules`,
        visible: region.rules !== null,
      },
      {
        label: this.translocoService.translate(marker('region.crags')),
        icon: 'pi pi-fw pi-sitemap',
        routerLink: `/topo/crags`,
        visible: true,
        badge: this.tabBadge(region.cragCount),
      },
      {
        label: this.translocoService.translate(marker('region.lines')),
        icon: 'pi pi-fw pi-chart-line',
        routerLink: `/topo/lines`,
        visible: true,
        badge: this.tabBadge(region.lineCount),
      },
      {
        label: this.translocoService.translate(marker('region.ascents')),
        icon: 'pi pi-fw pi-check-square',
        routerLink: `/topo/ascents`,
        visible: true,
        badge: this.tabBadge(region.ascentCount),
      },
      {
        label: this.translocoService.translate(marker('region.ranking')),
        icon: 'pi pi-fw pi-trophy',
        routerLink: `/topo/ranking`,
        visible: true,
      },
      {
        label: this.translocoService.translate(marker('region.gallery')),
        icon: 'pi pi-fw pi-images',
        routerLink: `/topo/gallery`,
        visible: true,
        badge: this.tabBadge(region.imageCount),
      },
      {
        label: this.translocoService.translate(marker('region.comments')),
        icon: 'pi pi-fw pi-comments',
        routerLink: `/topo/comments`,
        visible: true,
        badge: this.tabBadge(region.commentCount),
      },
      {
        label: this.translocoService.translate(marker('region.statistics')),
        icon: 'pi pi-fw pi-chart-bar',
        routerLink: `/topo/statistics`,
        visible: true,
      },
      {
        label: this.translocoService.translate(marker('region.tasks')),
        icon: 'pi pi-fw pi-list-check',
        routerLink: `/topo/moderator-tasks`,
        visible: isModerator,
        badge: this.tabBadge(region.taskCount ?? 0),
      },
      {
        label: this.translocoService.translate(marker('region.edit')),
        icon: 'pi pi-fw pi-file-edit',
        routerLink: `/topo/edit-region`,
        visible: isModerator,
      },
    ];
    this.pageTitleService.setTabs(this.items);
  }

  private tabBadge(count: number): string {
    return String(count);
  }
}
