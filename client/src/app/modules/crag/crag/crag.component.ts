import {
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
  TemplateRef,
  ViewChild,
} from '@angular/core';
import { CragsService } from '../../../services/crud/crags.service';
import { ActivatedRoute, Router, RouterOutlet } from '@angular/router';
import { Crag } from '../../../models/crag';
import { TRANSLOCO_SCOPE, TranslocoService } from '@jsverse/transloco';
import { environment } from '../../../../environments/environment';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import {
  combineLatest,
  EMPTY,
  forkJoin,
  Subject,
  Subscription,
  throwError,
} from 'rxjs';
import { catchError, map, startWith, take } from 'rxjs/operators';
import { select, Store } from '@ngrx/store';
import { waitForAuthState } from '../../../guards/wait-for-auth';
import { Title } from '@angular/platform-browser';
import {
  selectGymMode,
  selectInstanceSettingsState,
  selectBgImage,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { ClosedSpotTagComponent } from '../../shared/components/closed-spot-tag/closed-spot-tag.component';
import { SecretSpotTagComponent } from '../../shared/components/secret-spot-tag/secret-spot-tag.component';
import { CondiScoreChipComponent } from '../../shared/components/condi-score-chip/condi-score-chip.component';
import { OutdoorModeDirective } from '../../shared/directives/outdoor-mode.directive';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { RulesAlertService } from '../../../services/core/rules-alert.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { ClosureBannerService } from '../../../services/core/closure-banner.service';
import { RegionService } from '../../../services/crud/region.service';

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
  selector: 'lc-crag',
  templateUrl: './crag.component.html',
  styleUrls: ['./crag.component.scss'],
  imports: [
    LoadErrorComponent,
    ClosedSpotTagComponent,
    SecretSpotTagComponent,
    CondiScoreChipComponent,
    OutdoorModeDirective,
    RouterOutlet,
  ],
  providers: [{ provide: TRANSLOCO_SCOPE, useValue: 'crag' }],
})
export class CragComponent implements OnInit {
  @ViewChild('statusTags', { read: TemplateRef })
  statusTagsTemplate: TemplateRef<unknown>;

  public readonly crag = signal<Crag | null>(null);
  public items: PageMenuItem[];

  private breadcrumbHome: PageMenuItem | undefined;

  private destroyRef = inject(DestroyRef);
  private cragsService = inject(CragsService);
  private translocoService = inject(TranslocoService);
  private languageService = inject(LanguageService);
  private router = inject(Router);
  private store = inject(Store);
  private title = inject(Title);
  private route = inject(ActivatedRoute);
  private pageTitleService = inject(PageTitleService);
  private rulesAlertService = inject(RulesAlertService);
  private closureBannerService = inject(ClosureBannerService);
  private regionService = inject(RegionService);

  /**
   * Title and tab updates of the crag that is shown. They are replaced when the
   * route changes to another crag, so they don't pile up on a reused page.
   */
  private entitySubscriptions = new Subscription();

  /** A request of the page failed, so the page cannot be shown yet. */
  public readonly loadFailed = signal(false);

  /** Emits when the user asks to load the page again after a failed load. */
  private readonly retry$ = new Subject<void>();

  ngOnInit() {
    combineLatest([this.route.paramMap, this.retry$.pipe(startWith(undefined))])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([params]) => {
        this.loadFailed.set(false);
        this.closureBannerService.setReasons([]);
        this.entitySubscriptions.unsubscribe();
        const entitySubscriptions = new Subscription();
        this.entitySubscriptions = entitySubscriptions;
        this.crag.set(null);
        const cragSlug = params.get('crag-slug');

        forkJoin([
          this.cragsService.getCrag(cragSlug).pipe(
            catchError((e) => {
              if (e.status === 404) {
                this.router.navigate(['/not-found']);
                return EMPTY;
              }
              return throwError(() => e);
            }),
          ),
          waitForAuthState(this.store).pipe(
            map((auth) => !!auth.user?.moderator),
          ),
          this.store.pipe(select(selectGymMode), take(1)),
          this.store.pipe(select(selectBgImage), take(1)),
          this.regionService.getRegionCached(),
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
          .subscribe(([crag, isModerator, isGymMode, bgImage, region]) => {
            this.crag.set(crag);
            this.pageTitleService.setPortraitTitle(
              crag.name,
              crag.portraitImage,
              bgImage,
              {
                titleAddon: this.statusTagsTemplate,
              },
            );
            this.rulesAlertService.setContext({ crag, region });
            this.closureBannerService.setReasons(crag.closedReasons);
            entitySubscriptions.add(
              this.store
                .select(selectInstanceSettingsState)
                .pipe(takeUntilDestroyed(this.destroyRef))
                .subscribe((instanceSettings) => {
                  this.title.setTitle(
                    `${crag.name} - ${instanceSettings.instanceName}`,
                  );
                  this.breadcrumbHome = {
                    icon: 'pi pi-map',
                    routerLink:
                      '/topo' +
                      `/${environment.skippedSlug}`.repeat(
                        instanceSettings.skippedHierarchyLayers,
                      ),
                  };
                  this.updateBreadcrumbs(crag);
                }),
            );
            this.buildItems(crag, isModerator, isGymMode);
            entitySubscriptions.add(
              this.languageService.renderedLanguage$
                .pipe(takeUntilDestroyed(this.destroyRef))
                .subscribe((rendered) => {
                  if (!rendered) return;
                  this.buildItems(crag, isModerator, isGymMode);
                }),
            );
          });
      });
  }

  /** Loads the page again after a failed load. */
  retryLoad() {
    this.retry$.next();
  }

  private updateBreadcrumbs(crag: Crag) {
    if (crag.slug === environment.skippedSlug) {
      this.pageTitleService.setBreadcrumbs(null);
      return;
    }
    this.pageTitleService.setBreadcrumbs(
      [
        {
          label: crag.name,
          routerLink: `/topo/${crag.slug}`,
        },
      ],
      this.breadcrumbHome ?? null,
    );
  }

  private buildItems(crag: Crag, isModerator: boolean, isGymMode: boolean) {
    this.items = [
      {
        label: this.translocoService.translate(marker('crag.infos')),
        icon: 'pi pi-fw pi-info-circle',
        routerLink: `/topo/${crag.slug}`,
        routerLinkActiveOptions: { exact: true },
        visible: true,
      },
      {
        label: this.translocoService.translate(marker('crag.rules')),
        icon: 'pi pi-fw pi-exclamation-triangle',
        routerLink: `/topo/${crag.slug}/rules`,
        visible: crag.rules !== null,
      },
      {
        label: this.translocoService.translate(marker('crag.sectors')),
        icon: 'pi pi-fw pi-sitemap',
        routerLink: `/topo/${crag.slug}/sectors`,
        visible: true,
        badge: this.tabBadge(crag.sectorCount),
      },
      {
        label: this.translocoService.translate(marker('crag.lines')),
        icon: 'pi pi-fw pi-chart-line',
        routerLink: `/topo/${crag.slug}/lines`,
        visible: true,
        badge: this.tabBadge(crag.lineCount),
      },
      {
        label: this.translocoService.translate(marker('crag.ascents')),
        icon: 'pi pi-fw pi-check-square',
        routerLink: `/topo/${crag.slug}/ascents`,
        visible: true,
        badge: this.tabBadge(crag.ascentCount),
      },
      {
        label: this.translocoService.translate(marker('crag.ranking')),
        icon: 'pi pi-fw pi-trophy',
        routerLink: `/topo/${crag.slug}/ranking`,
        visible: true,
      },
      {
        label: this.translocoService.translate(marker('crag.gallery')),
        icon: 'pi pi-fw pi-images',
        routerLink: `/topo/${crag.slug}/gallery`,
        visible: true,
        badge: this.tabBadge(crag.imageCount),
      },
      {
        label: this.translocoService.translate(marker('crag.comments')),
        icon: 'pi pi-fw pi-comments',
        routerLink: `/topo/${crag.slug}/comments`,
        visible: true,
        badge: this.tabBadge(crag.commentCount),
      },
      {
        label: this.translocoService.translate(marker('crag.weather')),
        icon: 'pi pi-fw pi-sun',
        routerLink: `/topo/${crag.slug}/weather`,
        visible: crag.hasCondicaster && !isGymMode,
      },
      {
        label: this.translocoService.translate(marker('crag.statistics')),
        icon: 'pi pi-fw pi-chart-bar',
        routerLink: `/topo/${crag.slug}/statistics`,
        visible: true,
      },
      {
        label: this.translocoService.translate(marker('crag.tasks')),
        icon: 'pi pi-fw pi-list-check',
        routerLink: `/topo/${crag.slug}/moderator-tasks`,
        visible: isModerator,
        badge: this.tabBadge(crag.taskCount ?? 0),
      },
      {
        label: this.translocoService.translate(marker('crag.edit')),
        icon: 'pi pi-fw pi-file-edit',
        routerLink: `/topo/${crag.slug}/edit`,
        visible: isModerator,
      },
    ];
    this.pageTitleService.setTabs(this.items);
  }

  private tabBadge(count: number): string {
    return String(count);
  }

  protected readonly environment = environment;
}
