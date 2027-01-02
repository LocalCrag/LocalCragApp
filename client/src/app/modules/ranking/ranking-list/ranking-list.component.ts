import {
  ChangeDetectorRef,
  Component,
  Input,
  OnInit,
  ViewEncapsulation,
  inject,
  signal,
} from '@angular/core';
import { RankingService } from '../../../services/crud/ranking.service';
import { Ranking } from '../../../models/ranking';
import { LoadingState } from '../../../enums/loading-state';
import { LineType } from '../../../enums/line-type';
import { AsyncPipe, NgClass } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { RouterLink } from '@angular/router';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { FormsModule } from '@angular/forms';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { OutdoorModeDirective } from '../../shared/directives/outdoor-mode.directive';
import { RankingListSkeletonComponent } from '../ranking-list-skeleton/ranking-list-skeleton.component';
import { CragsService } from '../../../services/crud/crags.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { RegionService } from '../../../services/crud/region.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { GradeDistribution } from '../../../models/scale';
import { scaleChoiceLabel } from '../../../utility/grade/scale-choice-label';
import { Crag } from '../../../models/crag';
import { Sector } from '../../../models/sector';
import { Store } from '@ngrx/store';
import { selectRankingPastWeeks } from '../../../ngrx/selectors/instance-settings.selectors';
import { Observable } from 'rxjs';
import { ApiQueryParams } from '../../../utility/http/query-params';
import { RankingExample, rankingExampleFromGrades } from './ranking-example';
import { rankingOpenedOnSecretSpot } from './secret-spot-ranking';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import { lucideInfo } from '@ng-icons/lucide';

interface SelectItem<T = any> {
  label?: string;
  value?: T;
  [key: string]: any;
}

import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmSwitch } from '@spartan-ng/helm/switch';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  providers: [provideIcons({ lucideInfo })],
  selector: 'lc-ranking-list',
  imports: [
    LoadErrorComponent,
    HlmButton,
    ...HlmSelectImports,
    HlmSwitch,
    ...HlmDialogImports,
    TranslocoDirective,
    NgClass,
    UserAvatarComponent,
    RouterLink,
    FormsModule,
    HasPermissionDirective,
    OutdoorModeDirective,
    RankingListSkeletonComponent,
    AsyncPipe,
    HlmAlert,
    HlmAlertDescription,
    NgIcon,
  ],
  templateUrl: './ranking-list.component.html',
  styleUrl: './ranking-list.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class RankingListComponent implements OnInit {
  @Input() crag: Crag;
  @Input() sector: Sector;

  public loadingStates = LoadingState;
  public readonly rankings = signal<Ranking[] | undefined>(undefined);
  public readonly loading = signal(LoadingState.LOADING);
  /**
   * The ranking could not be loaded. The template then offers to try again
   * and does not claim that there are no rankings.
   */
  public readonly loadFailed = signal(false);
  public sortField: string;
  public rankField: 'rankTop10' | 'rankTop50' | 'rankTotalCount' = 'rankTop10';
  public sortOrder = -1;
  public rankingTypes: SelectItem[];
  public rankingType: SelectItem;
  public secretRankings = false;
  /** True when this ranking belongs to a secret crag or sector. */
  public secretSpotLocked = false;
  public showInfoPopup = false;
  public readonly lineTypes = signal<SelectItem<LineType>[] | null>(null);
  public lineType: SelectItem<LineType> = null;
  public readonly scales = signal<SelectItem<string>[]>([]);
  public scale: SelectItem<string> = null;
  public readonly rankingExample = signal<RankingExample | null>(null);
  public rankingPastWeeks: Observable<number | null>;

  private rankingService = inject(RankingService);
  private translocoService = inject(TranslocoService);
  private cragsService = inject(CragsService);
  private sectorsService = inject(SectorsService);
  private regionService = inject(RegionService);
  private scalesService = inject(ScalesService);
  private store = inject(Store);
  private cdr = inject(ChangeDetectorRef);
  private scalesByLineType: Partial<Record<LineType, SelectItem<string>[]>> =
    {};
  private exampleRequest = 0;

  private static readonly RANK_FIELD_BY_SORT: Record<
    string,
    'rankTop10' | 'rankTop50' | 'rankTotalCount'
  > = {
    top10: 'rankTop10',
    top50: 'rankTop50',
    totalCount: 'rankTotalCount',
  };

  ngOnInit() {
    this.rankingTypes = [
      {
        label: this.translocoService.translate(marker('ranking.topN'), {
          count: 10,
        }),
        value: 'top10',
      },
      {
        label: this.translocoService.translate(marker('ranking.topN'), {
          count: 50,
        }),
        value: 'top50',
      },
      {
        label: this.translocoService.translate(marker('totalCountRanking')),
        value: 'totalCount',
      },
    ];
    this.rankingType = this.rankingTypes[0];
    this.rankingPastWeeks = this.store.select(selectRankingPastWeeks);
    this.secretSpotLocked = rankingOpenedOnSecretSpot(this.crag, this.sector);
    if (this.secretSpotLocked) {
      this.secretRankings = true;
    }

    this.loadGradeDistribution();
  }

  /**
   * Loads the line types and scales to choose from, then the ranking. Also
   * the retry when this first request failed.
   */
  private loadGradeDistribution() {
    this.loadFailed.set(false);
    this.loading.set(LoadingState.LOADING);
    const gradeDistribution$ = this.crag
      ? this.cragsService.getCragGrades(this.crag.slug)
      : this.sector
        ? this.sectorsService.getSectorGrades(this.sector.slug)
        : this.regionService.getRegionGrades();
    gradeDistribution$.subscribe({
      next: (gradeDistribution) => {
        this.interpretGradeDistribution(gradeDistribution);
        this.loadRanking();
      },
      error: () => this.showNoRanking(),
    });
  }

  interpretGradeDistribution(gradeDistribution: GradeDistribution) {
    const lineTypes: SelectItem<LineType>[] = [];
    const typeCounts = {
      BOULDER: 0,
      SPORT: 0,
      TRAD: 0,
    };
    const scalesByLineType: Partial<Record<LineType, SelectItem<string>[]>> =
      {};
    for (const lineType in gradeDistribution) {
      const scaleCounts: Record<string, number> = {};
      for (const scaleName in gradeDistribution[lineType]) {
        let scaleCount = 0;
        for (const count of Object.values(
          gradeDistribution[lineType][scaleName],
        )) {
          const numericCount = Number(count);
          typeCounts[lineType] += numericCount;
          scaleCount += numericCount;
        }
        if (scaleCount > 0) {
          scaleCounts[scaleName] = scaleCount;
        }
      }
      const lineTypeLabel = this.translocoService.translate(lineType);
      scalesByLineType[lineType as LineType] = Object.entries(scaleCounts)
        .sort(([, left], [, right]) => right - left)
        .map(([name]) => ({
          label: scaleChoiceLabel(lineTypeLabel, name),
          value: name,
        }));
    }
    Object.entries(typeCounts)
      .filter(([, count]) => count > 0)
      .sort(([, c1], [, c2]) => c2 - c1)
      .forEach(([lineType]) => {
        lineTypes.push({
          label: this.translocoService.translate(lineType),
          value: lineType as LineType,
        });
      });
    this.lineType = lineTypes[0] ?? null;
    this.lineTypes.set(lineTypes);
    this.scalesByLineType = scalesByLineType;
    this.applyScalesForLineType();
    this.cdr.markForCheck();
  }

  onLineTypeChange() {
    this.applyScalesForLineType();
    this.loadRanking();
  }

  loadRanking() {
    if (!this.lineType || !this.scale) {
      // There will be no line type if there is no line yet in an instance
      this.rankings.set([]);
      this.rankingExample.set(null);
      this.loading.set(LoadingState.DEFAULT);
      return;
    }
    this.refreshRankingExample();
    this.loadFailed.set(false);
    this.loading.set(LoadingState.LOADING);
    const params: ApiQueryParams = {
      line_type: this.lineType.value.toString(),
      scale: this.scale.value,
    };
    if (this.crag) {
      params.crag_id = this.crag.id;
    }
    if (this.sector) {
      params.sector_id = this.sector.id;
    }
    if (this.secretRankings) {
      params.secret = '1';
    }
    this.rankingService.getRanking(params).subscribe({
      next: (rankings) => {
        this.rankings.set(rankings);
        this.applyRankingTypeSort();
        this.loading.set(LoadingState.DEFAULT);
      },
      error: () => this.showNoRanking(),
    });
  }

  /**
   * Leaves the loading state after a failed request. The filters are disabled
   * while loading, so they would stay locked otherwise. The list is emptied
   * because the old rows belong to the previous filters.
   */
  private showNoRanking() {
    this.loadFailed.set(true);
    this.rankings.set([]);
    this.loading.set(LoadingState.DEFAULT);
  }

  /** Repeats the request that failed. */
  retryLoad() {
    if (this.lineTypes() === null) {
      this.loadGradeDistribution();
    } else {
      this.loadRanking();
    }
  }

  onRankingTypeChange() {
    this.applyRankingTypeSort();
  }

  applyRankingTypeSort() {
    this.sortField = this.rankingType.value;
    this.rankField =
      RankingListComponent.RANK_FIELD_BY_SORT[this.sortField] ?? 'rankTop10';
    const rankings = this.rankings();
    if (!rankings?.length) {
      return;
    }
    this.rankings.set(
      [...rankings].sort((a, b) =>
        a[this.sortField] < b[this.sortField]
          ? 1
          : a[this.sortField] > b[this.sortField]
            ? -1
            : 0,
      ),
    );
  }

  showDialog() {
    this.showInfoPopup = true;
  }

  private applyScalesForLineType() {
    const scales = this.lineType
      ? (this.scalesByLineType[this.lineType.value] ?? [])
      : [];
    this.scales.set(scales);
    this.scale = scales[0] ?? null;
  }

  private refreshRankingExample() {
    const lineType = this.lineType?.value;
    const scaleName = this.scale?.value;
    this.rankingExample.set(null);
    if (!lineType || !scaleName) {
      return;
    }
    const request = ++this.exampleRequest;
    this.scalesService.getScale(lineType, scaleName).subscribe((scale) => {
      if (request !== this.exampleRequest) {
        return;
      }
      this.rankingExample.set(rankingExampleFromGrades(scale.grades));
    });
  }

  sortClientList<T>(items: T[] | null | undefined): T[] {
    if (!items || !this.sortField) {
      return items ?? [];
    }
    const direction = this.sortOrder ?? 1;
    return [...items].sort((a: any, b: any) => {
      const left = a?.[this.sortField];
      const right = b?.[this.sortField];
      if (left === right) {
        return 0;
      }
      if (left == null) {
        return 1;
      }
      if (right == null) {
        return -1;
      }
      return left > right ? direction : -direction;
    });
  }
}
