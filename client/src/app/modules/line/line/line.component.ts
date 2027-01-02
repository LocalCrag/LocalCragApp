import {
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
  TemplateRef,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { Crag } from '../../../models/crag';
import { Sector } from '../../../models/sector';
import { Area } from '../../../models/area';
import { CragsService } from '../../../services/crud/crags.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { AreasService } from '../../../services/crud/areas.service';
import { TRANSLOCO_SCOPE, TranslocoService } from '@jsverse/transloco';
import { ActivatedRoute, Router, RouterOutlet } from '@angular/router';
import { select, Store } from '@ngrx/store';
import { Title } from '@angular/platform-browser';
import { EMPTY, forkJoin, merge, Observable, Subject, throwError } from 'rxjs';
import { catchError, skip, switchMap, take, takeUntil } from 'rxjs/operators';
import { waitForAuthState } from '../../../guards/wait-for-auth';
import { environment } from '../../../../environments/environment';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { Line } from '../../../models/line';
import { LinesService } from '../../../services/crud/lines.service';
import {
  selectInstanceName,
  selectInstanceSettingsState,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { ScalesService } from '../../../services/crud/scales.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { ClosedSpotTagComponent } from '../../shared/components/closed-spot-tag/closed-spot-tag.component';
import { SecretSpotTagComponent } from '../../shared/components/secret-spot-tag/secret-spot-tag.component';
import { DraftTagComponent } from '../../shared/components/draft-tag/draft-tag.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LanguageService } from '../../../services/core/language.service';
import {
  PageTitleService,
  resolveTopoPageTitleImage,
} from '../../../services/core/page-title.service';
import { RulesAlertService } from '../../../services/core/rules-alert.service';
import { ClosureBannerService } from '../../../services/core/closure-banner.service';
import { RegionService } from '../../../services/crud/region.service';
import { withAssumedGradeRange } from '../../../utility/grade/assumed-grade-label';
import { TranslateSpecialGradesService } from '../../../services/core/translate-special-grades.service';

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
  selector: 'lc-line',
  templateUrl: './line.component.html',
  styleUrls: ['./line.component.scss'],
  encapsulation: ViewEncapsulation.None,
  imports: [
    ClosedSpotTagComponent,
    SecretSpotTagComponent,
    DraftTagComponent,
    RouterOutlet,
    LoadErrorComponent,
  ],
  providers: [{ provide: TRANSLOCO_SCOPE, useValue: 'line' }],
})
export class LineComponent implements OnInit {
  @ViewChild('statusTags', { read: TemplateRef })
  statusTagsTemplate: TemplateRef<unknown>;

  public crag: Crag;
  public sector: Sector;
  public area: Area;
  public readonly line = signal<Line | null>(null);
  /** The line or one of its parents could not be loaded. */
  public readonly loadFailed = signal(false);
  public items: PageMenuItem[];

  private breadcrumbHome: PageMenuItem = {
    icon: 'pi pi-map',
    routerLink: '/topo',
  };

  private destroyRef = inject(DestroyRef);
  private cragsService = inject(CragsService);
  private sectorsService = inject(SectorsService);
  private areasService = inject(AreasService);
  private linesService = inject(LinesService);
  private translocoService = inject(TranslocoService);
  private languageService = inject(LanguageService);
  private router = inject(Router);
  private store = inject(Store);
  private title = inject(Title);
  private route = inject(ActivatedRoute);
  private pageTitleService = inject(PageTitleService);
  private rulesAlertService = inject(RulesAlertService);
  private closureBannerService = inject(ClosureBannerService);
  private canEditLine = false;
  private currentUserId: string | null = null;
  private regionService = inject(RegionService);
  private retryRequested = new Subject<void>();

  protected scalesService = inject(ScalesService);
  private translateSpecialGradesService = inject(TranslateSpecialGradesService);

  ngOnInit() {
    merge(this.route.paramMap, this.retryRequested)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loadFailed.set(false);
        this.closureBannerService.setReasons([]);
        const cragSlug = this.route.snapshot.paramMap.get('crag-slug');
        const sectorSlug = this.route.snapshot.paramMap.get('sector-slug');
        const areaSlug = this.route.snapshot.paramMap.get('area-slug');
        const lineSlug = this.route.snapshot.paramMap.get('line-slug');
        forkJoin([
          this.cragsService.getCrag(cragSlug).pipe(
            catchError((e) => {
              if (e.status === 404) {
                this.router.navigate(['/not-found']);
                return EMPTY;
              }
              return this.failLoad(e);
            }),
          ),
          this.sectorsService.getSector(sectorSlug).pipe(
            catchError((e) => {
              if (e.status === 404) {
                this.router.navigate(['/not-found']);
                return EMPTY;
              }
              return this.failLoad(e);
            }),
          ),
          this.areasService.getArea(areaSlug).pipe(
            catchError((e) => {
              if (e.status === 404) {
                this.router.navigate(['/not-found']);
                return EMPTY;
              }
              return this.failLoad(e);
            }),
          ),
          this.linesService.getLine(lineSlug).pipe(
            catchError((e) => {
              if (e.status === 404) {
                this.router.navigate(['/not-found']);
                return EMPTY;
              }
              return this.failLoad(e);
            }),
          ),
          waitForAuthState(this.store),
          this.store.pipe(select(selectInstanceSettingsState), take(1)),
          this.regionService
            .getRegionCached()
            .pipe(catchError((e) => this.failLoad(e))),
        ]).subscribe(
          ([crag, sector, area, line, auth, instanceSettings, region]) => {
            // Suggestor and moderators who open the project slug directly (bookmark,
            // typed address, or an old link) are sent to the suggestion. The topo
            // already links them there, so this is only that fallback.
            if (
              line.pendingProjectClimbedSuggestionSlug &&
              line.pendingProjectClimbedSuggestionSlug !== lineSlug
            ) {
              void this.router.navigate(
                [
                  '/topo',
                  cragSlug,
                  sectorSlug,
                  areaSlug,
                  line.pendingProjectClimbedSuggestionSlug,
                ],
                { replaceUrl: true },
              );
              return;
            }
            const currentUser = auth.user;
            const isModerator = !!currentUser?.moderator;
            this.crag = crag;
            this.sector = sector;
            this.area = area;
            this.line.set(line);
            this.currentUserId = currentUser?.id ?? null;
            this.canEditLine =
              isModerator ||
              (line.publicationStatus === 'draft' &&
                line.createdById === currentUser?.id);
            this.rulesAlertService.setContext({ sector, crag, region });
            this.closureBannerService.setReasons(line.closedReasons);
            const image = resolveTopoPageTitleImage(
              line.topoImages?.[0],
              instanceSettings.bgImage,
            );
            const gradeValue = instanceSettings.displayUserGrades
              ? line.userGradeValue
              : line.authorGradeValue;
            this.scalesService
              .gradeNameByValue(line.type, line.gradeScale, gradeValue)
              .pipe(
                switchMap((gradeName) =>
                  withAssumedGradeRange(
                    this.scalesService,
                    line,
                    gradeValue,
                    this.translateSpecialGradesService.translate(gradeName),
                  ),
                ),
              )
              .subscribe((displayGrade) => {
                this.pageTitleService.setPortraitTitle(
                  `${line.name} ${displayGrade}`,
                  image,
                  null,
                  { titleAddon: this.statusTagsTemplate },
                );
                const breadcrumbs = [
                  {
                    label: crag.name,
                    slug: crag.slug,
                    routerLink: `/topo/${crag.slug}/sectors`,
                  },
                  {
                    label: sector.name,
                    slug: sector.slug,
                    routerLink: `/topo/${crag.slug}/${sector.slug}/areas`,
                  },
                  {
                    label: area.name,
                    slug: area.slug,
                    routerLink: `/topo/${crag.slug}/${sector.slug}/${area.slug}/topo-images`,
                  },
                  {
                    label: `${line.name} ${displayGrade}`,
                    slug: line.slug,
                  },
                ].filter(
                  (menuItem) => menuItem.slug != environment.skippedSlug,
                );
                this.pageTitleService.setBreadcrumbs(
                  breadcrumbs,
                  this.breadcrumbHome,
                );
                this.buildTabs(isModerator);

                // Ends when another line is opened in this component or the
                // component is destroyed. Otherwise the title of this line
                // would come back when the instance name changes.
                this.store
                  .select(selectInstanceName)
                  .pipe(
                    takeUntil(this.route.paramMap.pipe(skip(1))),
                    takeUntilDestroyed(this.destroyRef),
                  )
                  .subscribe((instanceName) => {
                    this.title.setTitle(
                      `${line.name} ${displayGrade} / ${area.name} / ${sector.name} / ${crag.name} - ${instanceName}`,
                    );
                  });
              });

            // Rebuild tabs if the rendered language changes
            this.languageService.renderedLanguage$
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe((rendered) => {
                if (!rendered) return;
                // only rebuild if data is loaded
                if (this.line()) {
                  this.buildTabs(isModerator);
                }
              });
          },
        );
      });
  }

  /** Loads the line and its parents again after a failed load. */
  retryLoad() {
    this.retryRequested.next();
  }

  /**
   * Shows the load-error state. An ended session (401) is left to the auth
   * flow; any other error is passed on, so it is still reported.
   */
  private failLoad(e: { status?: number }): Observable<never> {
    this.loadFailed.set(true);
    return e.status === 401 ? EMPTY : throwError(() => e);
  }

  private buildTabs(isModerator: boolean) {
    const line = this.line();
    if (!line) {
      return;
    }
    this.items = [
      {
        label: this.translocoService.translate(marker('line.infos')),
        icon: 'pi pi-fw pi-info-circle',
        routerLink: `/topo/${this.crag.slug}/${this.sector.slug}/${this.area.slug}/${line.slug}`,
        routerLinkActiveOptions: { exact: true },
        visible: true,
      },
      {
        label: this.translocoService.translate(marker('line.ascents')),
        icon: 'pi pi-fw pi-check-square',
        routerLink: `/topo/${this.crag.slug}/${this.sector.slug}/${this.area.slug}/${line.slug}/ascents`,
        visible: true,
        badge: this.tabBadge(line.ascentCount),
      },
      {
        label: this.translocoService.translate(marker('line.videos')),
        icon: 'pi pi-fw pi-video',
        routerLink: `/topo/${this.crag.slug}/${this.sector.slug}/${this.area.slug}/${line.slug}/videos`,
        visible: true,
        badge: this.tabBadge(line.playableVideoCount()),
      },
      {
        label: this.translocoService.translate(marker('line.gallery')),
        icon: 'pi pi-fw pi-images',
        routerLink: `/topo/${this.crag.slug}/${this.sector.slug}/${this.area.slug}/${line.slug}/gallery`,
        visible: true,
        badge: this.tabBadge(line.imageCount),
      },
      {
        label: this.translocoService.translate(marker('line.comments')),
        icon: 'pi pi-fw pi-comments',
        routerLink: `/topo/${this.crag.slug}/${this.sector.slug}/${this.area.slug}/${line.slug}/comments`,
        visible: true,
        badge: this.tabBadge(line.commentCount),
      },
      {
        label: this.translocoService.translate(marker('line.statistics')),
        icon: 'pi pi-fw pi-chart-bar',
        routerLink: `/topo/${this.crag.slug}/${this.sector.slug}/${this.area.slug}/${line.slug}/statistics`,
        visible: true,
      },
      {
        label: this.translocoService.translate(marker('line.tasks')),
        icon: 'pi pi-fw pi-list-check',
        routerLink: `/topo/${this.crag.slug}/${this.sector.slug}/${this.area.slug}/${line.slug}/moderator-tasks`,
        visible: isModerator,
        badge: this.tabBadge(line.taskCount ?? 0),
      },
      {
        label: this.translocoService.translate(
          this.reviewsForeignDraft()
            ? marker('suggestions.review')
            : marker('line.edit'),
        ),
        icon: 'pi pi-fw pi-file-edit',
        routerLink: this.reviewsForeignDraft()
          ? '/suggestions'
          : `/topo/${this.crag.slug}/${this.sector.slug}/${this.area.slug}/${line.slug}/edit`,
        visible: this.canEditLine,
      },
    ];
    this.pageTitleService.setTabs(this.items);
  }

  private tabBadge(count: number): string {
    return String(count);
  }

  /** Moderators review someone else's draft in the suggestions queue instead of the editor. */
  private reviewsForeignDraft(): boolean {
    const line = this.line();
    return (
      line?.publicationStatus === 'draft' &&
      line.createdById !== this.currentUserId
    );
  }
}
