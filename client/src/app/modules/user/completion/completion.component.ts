import {
  ChangeDetectorRef,
  Component,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { StatisticsService } from '../../../services/crud/statistics.service';
import { ActivatedRoute } from '@angular/router';
import { UsersService } from '../../../services/crud/users.service';
import { User } from '../../../models/user';
import { switchMap } from 'rxjs/operators';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { Crag } from '../../../models/crag';
import { forkJoin } from 'rxjs';
import { Completion } from '../../../models/statistics';
import { Area } from '../../../models/area';
import { Sector } from '../../../models/sector';
import { CompletionProgressBarComponent } from '../completion-progress-bar/completion-progress-bar.component';
import { ExpandButtonComponent } from '../../shared/components/expand-button/expand-button.component';
import { GradeRangeSliderComponent } from '../../shared/components/grade-range-slider/grade-range-slider.component';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { FormsModule } from '@angular/forms';
import { LineType } from '../../../enums/line-type';
import { RegionService } from '../../../services/crud/region.service';
import { ApiQueryParams } from '../../../utility/http/query-params';
import { scaleChoiceLabel } from '../../../utility/grade/scale-choice-label';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { ListSkeletonComponent } from '../../shared/components/list-skeleton/list-skeleton.component';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import { lucideInfo } from '@ng-icons/lucide';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

interface SelectItem<T = any> {
  label?: string;
  value?: T;
  [key: string]: any;
}

@Component({
  providers: [provideIcons({ lucideInfo })],
  selector: 'lc-completion',
  imports: [
    CompletionProgressBarComponent,
    ExpandButtonComponent,
    GradeRangeSliderComponent,
    FormsModule,
    TranslocoDirective,
    HlmAlert,
    HlmAlertDescription,
    ListSkeletonComponent,
    ...HlmSelectImports,
    HlmCheckbox,
    NgIcon,
    LoadErrorComponent,
  ],
  templateUrl: './completion.component.html',
  styleUrl: './completion.component.scss',
})
export class CompletionComponent implements OnInit {
  private user: User;
  private userSlug: string;

  public readonly crags = signal<Crag[]>([]);
  public readonly completion = signal<Completion | undefined>(undefined);
  public readonly loading = signal(true);
  /** The last load failed, so there is no completion to show. */
  public readonly loadFailed = signal(false);
  /** The failed request was the one for the crags and scales. */
  private contextFailed = false;
  public readonly cragMap = signal(new Map<string, Crag>());
  public readonly sectorMap = signal(new Map<string, Sector>());
  public readonly areaMap = signal(new Map<string, Area>());
  public regionExpanded = true;
  public expandedCrags: Set<string> = new Set<string>();
  public expandedSectors: Set<string> = new Set<string>();

  public readonly availableScales = signal<
    SelectItem<{ lineType: LineType; gradeScale: string } | undefined>[]
  >([]);
  public scaleKey: SelectItem<
    { lineType: LineType; gradeScale: string } | undefined
  >;
  public minGradeValue = 0; // Skip project grades
  public readonly maxGradeValue = signal<number | null>(null);
  public gradeFilterRange = [this.minGradeValue, this.maxGradeValue()];
  public includeClosed = false;

  private loadedGradeFilterRange: number[] = null;
  private statisticsService = inject(StatisticsService);
  private usersService = inject(UsersService);
  private route = inject(ActivatedRoute);
  private menuItemsService = inject(MenuItemsService);
  private regionService = inject(RegionService);
  private translocoService = inject(TranslocoService);
  private cdr = inject(ChangeDetectorRef);

  protected scalesService = inject(ScalesService);

  ngOnInit() {
    this.userSlug = this.route.snapshot.parent.parent.paramMap.get('user-slug');
    this.reloadCompletionContext();
  }

  selectScale() {
    if (this.scaleKey?.value) {
      this.scalesService
        .getScale(this.scaleKey.value.lineType, this.scaleKey.value.gradeScale)
        .subscribe((scale) => {
          this.maxGradeValue.set(
            Math.max(...scale.grades.map((grade) => grade.value)),
          );
          this.gradeFilterRange = [0, this.maxGradeValue()];
          this.cdr.markForCheck();
        });
    } else {
      // "ALL" has no grade scale, so a grade range of the previous scale must
      // not be applied.
      this.maxGradeValue.set(null);
      this.gradeFilterRange = [this.minGradeValue, null];
    }
    this.loadCompletion();
  }

  reloadOnSlideEnd() {
    if (
      !this.loadedGradeFilterRange ||
      this.gradeFilterRange[0] !== this.loadedGradeFilterRange[0] ||
      this.gradeFilterRange[1] !== this.loadedGradeFilterRange[1]
    ) {
      this.loadCompletion();
    }
  }

  /** Asks again for what could not be loaded. */
  public retry() {
    if (this.contextFailed) {
      this.loading.set(true);
      this.reloadCompletionContext();
    } else {
      this.loadCompletion();
    }
  }

  public loadCompletion() {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.loadedGradeFilterRange = [...this.gradeFilterRange];
    const params: ApiQueryParams = {
      user_id: this.user.id,
    };
    if (this.gradeFilterRange[1] !== null) {
      params.min_grade = this.gradeFilterRange[0];
      params.max_grade = this.gradeFilterRange[1];
    }
    if (this.scaleKey?.value) {
      params.line_type = this.scaleKey.value.lineType;
      params.grade_scale = this.scaleKey.value.gradeScale;
    }
    if (this.includeClosed) {
      params.include_closed = '1';
    }
    return this.statisticsService.getCompletion(params).subscribe({
      next: (completion) => {
        this.completion.set(completion);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadFailed.set(true);
      },
    });
  }

  public onIncludeClosedChange() {
    this.reloadCompletionContext();
  }

  public addOrRemove(set: Set<string>, id: string) {
    if (set.has(id)) {
      set.delete(id);
    } else {
      set.add(id);
    }
  }

  private reloadCompletionContext() {
    this.loadFailed.set(false);
    this.contextFailed = false;
    this.usersService
      .getUser(this.userSlug)
      .pipe(
        switchMap((user) => {
          this.user = user;
          return forkJoin({
            menuItems: this.menuItemsService.getCragMenuStructure(
              !this.includeClosed,
            ),
            gradeDistribution: this.regionService.getRegionGrades(
              !this.includeClosed,
            ),
          });
        }),
      )
      .subscribe({
        next: ({ menuItems, gradeDistribution }) => {
          const cragMap = new Map<string, Crag>();
          const sectorMap = new Map<string, Sector>();
          const areaMap = new Map<string, Area>();
          menuItems.forEach((crag) => {
            cragMap.set(crag.id, crag);
            crag.sectors.forEach((sector) => {
              sectorMap.set(sector.id, sector);
              sector.areas.forEach((area) => {
                areaMap.set(area.id, area);
              });
            });
          });
          this.crags.set(menuItems);
          this.cragMap.set(cragMap);
          this.sectorMap.set(sectorMap);
          this.areaMap.set(areaMap);

          const availableScales: SelectItem<
            { lineType: LineType; gradeScale: string } | undefined
          >[] = [
            {
              label: this.translocoService.translate('ALL'),
              value: undefined,
            },
          ];
          for (const lineType in gradeDistribution) {
            for (const gradeScale in gradeDistribution[lineType]) {
              if (gradeDistribution[lineType][gradeScale]) {
                availableScales.push({
                  label: scaleChoiceLabel(
                    this.translocoService.translate(lineType),
                    gradeScale,
                  ),
                  value: { lineType: lineType as LineType, gradeScale },
                });
              }
            }
          }
          this.availableScales.set(availableScales);

          if (availableScales.length <= 2) {
            this.scaleKey = availableScales[1]; // Default: Select first scale, so range slider is available
          } else {
            this.scaleKey = availableScales[0]; // Default: Select "ALL" if multiple scales are available
          }
          this.cdr.markForCheck();
          this.selectScale();
        },
        // Nothing loads the completion after a failure, so stop the skeleton here.
        error: () => {
          this.loading.set(false);
          this.contextFailed = true;
          this.loadFailed.set(true);
        },
      });
  }

  protected readonly Object = Object;
}
