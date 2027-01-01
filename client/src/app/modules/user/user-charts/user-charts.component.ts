import { AsyncPipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { GradeDistributionBarChartComponent } from '../../shared/components/grade-distribution-bar-chart/grade-distribution-bar-chart.component';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { forkJoin, Observable, of, combineLatest } from 'rxjs';
import { map, shareReplay, take } from 'rxjs/operators';
import { ActivatedRoute } from '@angular/router';
import { UsersService } from '../../../services/crud/users.service';
import { CompletionComponent } from '../completion/completion.component';
import { AscentsPerYearChartComponent } from '../ascents-per-year-chart/ascents-per-year-chart.component';
import { SessionPointsChartComponent } from '../session-points-chart/session-points-chart.component';
import { GymModeDirective } from '../../shared/directives/gym-mode.directive';
import { OutdoorModeDirective } from '../../shared/directives/outdoor-mode.directive';
import { GradeDistribution } from '../../../models/scale';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import {
  GlobalRank,
  HardestGradeBucket,
  UserStatistics,
} from '../../../models/user-statistics';
import { scaleChoiceLabel } from '../../../utility/grade/scale-choice-label';
import { ScalesService } from '../../../services/crud/scales.service';
import { TranslateSpecialGradesService } from '../../../services/core/translate-special-grades.service';
import { LineType } from '../../../enums/line-type';
import {
  selectBarChartColor,
  selectDarkBarChartColor,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { resolveBarChartColor } from '../../../utility/chart-theme';
import { ThemeService } from '../../../services/core/theme.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-user-charts',
  imports: [
    AsyncPipe,
    GradeDistributionBarChartComponent,
    AscentsPerYearChartComponent,
    SessionPointsChartComponent,
    GymModeDirective,
    OutdoorModeDirective,
    TranslocoDirective,
    HlmSkeleton,
    CompletionComponent,
    LoadErrorComponent,
  ],
  templateUrl: './user-charts.component.html',
  styleUrl: './user-charts.component.scss',
})
export class UserChartsComponent implements OnInit {
  public gradeDiagramsSuppressed = false;
  public fetchUserGrades: Observable<GradeDistribution>;
  public fetchUserFlashGrades: Observable<GradeDistribution>;
  public readonly stats = signal<UserStatistics | null>(null);
  /** The statistics request failed, so there is nothing to show yet. */
  public readonly loadFailed = signal(false);
  public hardestAscentLabel$: Observable<string> = of('');
  public hardestFlashLabel$: Observable<string> = of('');
  public hardestFaLabel$: Observable<string> = of('');
  public readonly barChartColor = signal<string | null>(null);

  private route = inject(ActivatedRoute);
  private usersService = inject(UsersService);
  private transloco = inject(TranslocoService);
  private scalesService = inject(ScalesService);
  private translateSpecialGrades = inject(TranslateSpecialGradesService);
  private store = inject(Store);
  private themeService = inject(ThemeService);
  private destroyRef = inject(DestroyRef);
  // toObservable needs an injection context, so it cannot run in ngOnInit.
  private isDarkMode$ = toObservable(this.themeService.isDarkMode);
  private userSlug: string;

  ngOnInit() {
    this.userSlug = this.route.snapshot.parent.parent.paramMap.get('user-slug');
    const grades$ = this.usersService
      .getUserGrades(this.userSlug)
      .pipe(shareReplay(1));
    this.fetchUserGrades = grades$.pipe(map((g) => g.distribution));
    this.fetchUserFlashGrades = grades$.pipe(map((g) => g.flashDistribution));
    this.loadStatistics();

    combineLatest([
      this.store.select(selectBarChartColor),
      this.store.select(selectDarkBarChartColor),
      this.isDarkMode$,
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([barChartColor, darkBarChartColor, isDarkMode]) => {
        this.barChartColor.set(
          resolveBarChartColor(barChartColor, darkBarChartColor, isDarkMode),
        );
      });
  }

  /** Loads the statistics. Also called to try again after a failed load. */
  loadStatistics(): void {
    this.loadFailed.set(false);

    forkJoin({
      stats: this.usersService.getUserStatistics(this.userSlug),
      barChartColor: this.store.select(selectBarChartColor).pipe(take(1)),
      darkBarChartColor: this.store
        .select(selectDarkBarChartColor)
        .pipe(take(1)),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ stats, barChartColor, darkBarChartColor }) => {
          this.stats.set(stats);
          this.hardestAscentLabel$ = this.formatHardestLine(
            stats.ascentTotals.hardestAscentGrades,
          );
          this.hardestFlashLabel$ = this.formatHardestLine(
            stats.ascentTotals.hardestFlashGrades,
          );
          this.hardestFaLabel$ = this.formatHardestLine(
            stats.ascentTotals.hardestFaGrades,
          );
          this.barChartColor.set(
            resolveBarChartColor(
              barChartColor,
              darkBarChartColor,
              this.themeService.isDarkMode(),
            ),
          );
        },
        error: () => this.loadFailed.set(true),
      });
  }

  /**
   * Resolves hardest-grade buckets to a human-readable label string.
   *
   * Each bucket is converted from `(lineType, gradeScale, gradeValue)` to a
   * translated grade name using `ScalesService` and `TranslateSpecialGradesService`.
   * Multiple buckets (e.g. different scales/line types) are joined with ` · `.
   *
   * @returns Observable emitting `''` when no buckets exist, otherwise joined labels.
   */
  private formatHardestLine(buckets: HardestGradeBucket[]): Observable<string> {
    if (!buckets.length) {
      return of('').pipe(shareReplay(1));
    }
    return forkJoin(
      buckets.map((b) =>
        this.scalesService
          .gradeNameByValue(b.lineType, b.gradeScale, b.gradeValue)
          .pipe(map((n) => this.translateSpecialGrades.translate(n || ''))),
      ),
    ).pipe(
      map((names) => names.filter((s) => s.trim()).join(' · ')),
      shareReplay(1),
    );
  }

  lineTypeLabel(lt: LineType): string {
    return this.transloco.translate(lt);
  }

  rankLabel(rank: GlobalRank): string {
    return scaleChoiceLabel(this.lineTypeLabel(rank.lineType), rank.gradeScale);
  }

  hasRankingTiles(stats: UserStatistics): boolean {
    return stats.globalRanks.some(
      (rank) =>
        rank.rankTop10 != null ||
        rank.rankTop50 != null ||
        rank.rankTotalCount != null,
    );
  }

  shouldShowModerationTiles(): boolean {
    const moderation = this.stats()?.moderation;
    if (!moderation) {
      return false;
    }
    return (
      moderation.cragsCreated +
        moderation.sectorsCreated +
        moderation.areasCreated +
        moderation.linesCreated +
        moderation.postsWritten >
      0
    );
  }
}
