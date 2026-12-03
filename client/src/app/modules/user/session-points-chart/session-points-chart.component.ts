import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  Input,
  OnChanges,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { Chart, ChartData } from 'chart.js';
import ChartDataLabels from 'chartjs-plugin-datalabels';
import { of } from 'rxjs';
import { catchError, take } from 'rxjs/operators';
import { LineType } from '../../../enums/line-type';
import { UserSession } from '../../../models/user-statistics';
import { ScalesService } from '../../../services/crud/scales.service';
import { ThemeService } from '../../../services/core/theme.service';
import { TranslateSpecialGradesService } from '../../../services/core/translate-special-grades.service';
import { getChartThemeColors } from '../../../utility/chart-theme';
import { scaleChoiceLabel } from '../../../utility/grade/scale-choice-label';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { NgIcon } from '@ng-icons/core';
import { ChartJsDirective } from '../../shared/directives/chart-js.directive';
import { provideIcons } from '@ng-icons/core';
import { lucideInfo } from '@ng-icons/lucide';
import {
  GradeCount,
  SessionBar,
  SessionMetric,
  SessionRange,
  SessionScale,
  defaultSessionScale,
  filledSessionRanges,
  formatSessionDate,
  gradeCounts,
  listSessionScales,
  sessionBarValue,
  sessionBars,
  sessionScaleKey,
} from './session-points';

Chart.register(ChartDataLabels);

type Choice<T> = { value: T; label: string };
type ScaleChoice = { key: string; label: string };

@Component({
  providers: [provideIcons({ lucideInfo })],
  selector: 'lc-session-points-chart',
  imports: [
    TranslocoDirective,
    FormsModule,
    HlmAlert,
    HlmAlertDescription,
    ...HlmSelectImports,
    ...HlmToggleGroupImports,
    NgIcon,
    ChartJsDirective,
  ],
  templateUrl: './session-points-chart.component.html',
  styleUrl: './session-points-chart.component.scss',
})
export class SessionPointsChartComponent implements OnChanges, OnInit {
  @Input() sessions: UserSession[] | null = null;
  @Input() barChartColor: string | null = null;

  metric: SessionMetric = 'points';
  range: SessionRange = '1y';
  scaleKey = '';
  readonly metricOptions = signal<Choice<SessionMetric>[]>([]);
  readonly rangeOptions = signal<Choice<SessionRange>[]>([]);
  readonly scaleOptions = signal<ScaleChoice[]>([]);
  scaleLabel = (key: string | null): string =>
    this.scaleOptions().find((option) => option.key === key)?.label ?? '';
  readonly chartData = signal<ChartData | null>(null);
  readonly chartOptions = signal<unknown>(null);
  readonly chartMinWidth = signal<number | null>(null);
  readonly bars = signal<SessionBar[]>([]);
  readonly selectedDate = signal<string | null>(null);

  private scales: SessionScale[] = [];
  private gradeNames: Record<number, string> = {};
  private transloco = inject(TranslocoService);
  private scalesService = inject(ScalesService);
  private translateSpecialGrades = inject(TranslateSpecialGradesService);
  private themeService = inject(ThemeService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  constructor() {
    toObservable(this.themeService.isDarkMode)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (this.paint()) {
          this.cdr.markForCheck();
        }
      });
  }

  ngOnInit() {
    this.transloco.langChanges$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.paint()) {
          this.cdr.markForCheck();
        }
      });
  }

  ngOnChanges() {
    this.syncScale();
    this.refreshRangeOptions();
    this.paint();
  }

  onControlsChange() {
    this.selectedDate.set(null);
    this.paint();
  }

  onScaleChange() {
    this.selectedDate.set(null);
    this.loadGradeNames();
    this.refreshRangeOptions();
    this.paint();
  }

  selectedBar(): SessionBar | null {
    return this.bars().find((bar) => bar.date === this.selectedDate()) ?? null;
  }

  selectedRows(): GradeCount[] {
    const bar = this.selectedBar();
    return bar ? gradeCounts(bar.grades) : [];
  }

  gradeCountLabel(row: GradeCount): string {
    const grade = this.gradeLabel(row.gradeValue);
    if (row.count === 1) {
      return grade;
    }
    return this.transloco.translate(marker('user.charts.sessionGradeCount'), {
      grade,
      count: row.count,
    });
  }

  selectedTitle(): string {
    const bar = this.selectedBar();
    if (!bar) {
      return '';
    }
    return `${formatSessionDate(bar.date, true, this.transloco.getActiveLang())} · ${sessionBarValue(bar, this.metric)} ${this.metricLabel()}`;
  }

  private syncScale() {
    const groups = this.sessions ?? [];
    this.scales = listSessionScales(groups);
    const current = this.scales.find(
      (scale) =>
        sessionScaleKey(scale.lineType, scale.gradeScale) === this.scaleKey,
    );
    if (!current) {
      const next = defaultSessionScale(groups);
      this.scaleKey = next
        ? sessionScaleKey(next.lineType, next.gradeScale)
        : '';
      this.loadGradeNames();
    }
  }

  /** @returns whether the ngModel range changed and still needs a refresh. */
  private refreshRangeOptions(): boolean {
    const scale = this.currentScale();
    const dates = (this.sessions ?? [])
      .filter(
        (group) =>
          scale &&
          sessionScaleKey(group.lineType, group.gradeScale) ===
            sessionScaleKey(scale.lineType, scale.gradeScale),
      )
      .map((group) => group.date);
    const available = filledSessionRanges(dates, new Date());
    let rangeChanged = false;
    if (available.length > 0 && !available.includes(this.range)) {
      this.range = 'all';
      rangeChanged = true;
    }
    const labels: Record<SessionRange, string> = {
      '3m': this.transloco.translate(marker('user.charts.sessionRange3Months')),
      '1y': this.transloco.translate(marker('user.charts.sessionRange1Year')),
      '5y': this.transloco.translate(marker('user.charts.sessionRange5Years')),
      all: this.transloco.translate(marker('user.charts.sessionRangeAll')),
    };
    this.rangeOptions.set(
      available.map((value) => ({
        value,
        label: labels[value],
      })),
    );
    return rangeChanged;
  }

  private metricLabel(): string {
    return this.transloco.translate(
      this.metric === 'points'
        ? marker('user.charts.sessionMetricPoints')
        : marker('user.charts.sessionMetricCount'),
    );
  }

  /** @returns whether an ngModel field changed. */
  private paint(): boolean {
    const rangeChanged = this.refreshRangeOptions();
    this.metricOptions.set([
      {
        value: 'points',
        label: this.transloco.translate(
          marker('user.charts.sessionMetricPoints'),
        ),
      },
      {
        value: 'count',
        label: this.transloco.translate(
          marker('user.charts.sessionMetricCount'),
        ),
      },
    ]);
    this.scaleOptions.set(
      this.scales.map((scale) => ({
        key: sessionScaleKey(scale.lineType, scale.gradeScale),
        label: scaleChoiceLabel(
          this.transloco.translate(scale.lineType),
          scale.gradeScale,
        ),
      })),
    );
    const scale = this.currentScale();
    const bars = scale
      ? sessionBars(this.sessions ?? [], scale, this.range, new Date())
      : [];
    this.bars.set(bars);
    if (!bars.some((bar) => bar.date === this.selectedDate())) {
      this.selectedDate.set(null);
    }
    this.chartMinWidth.set(bars.length > 16 ? bars.length * 36 : null);
    if (bars.length === 0) {
      this.chartData.set(null);
      this.chartOptions.set(null);
      return rangeChanged;
    }
    const includeYear =
      bars.length === 1 ||
      bars[0].date.slice(0, 4) !== bars[bars.length - 1].date.slice(0, 4);
    const { textColor, gridColor } = getChartThemeColors();
    const showPointLabels = bars.length <= 16;
    this.chartData.set({
      labels: bars.map((bar) =>
        formatSessionDate(
          bar.date,
          includeYear,
          this.transloco.getActiveLang(),
        ),
      ),
      datasets: [
        {
          label: this.metricLabel(),
          data: bars.map((bar) => sessionBarValue(bar, this.metric)),
          borderColor: this.barChartColor,
          backgroundColor: this.barChartColor,
          borderWidth: 2,
          tension: 0.2,
          fill: false,
          pointRadius: bars.length > 40 ? 2 : 4,
          pointHoverRadius: 6,
          pointHitRadius: 12,
        },
      ],
    });
    this.chartOptions.set({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'nearest', axis: 'x', intersect: false },
      layout: { padding: { top: 20, right: 8, bottom: 0, left: 0 } },
      onClick: (_event: unknown, elements: { index: number }[]) => {
        const index = elements[0]?.index;
        const bar = typeof index === 'number' ? bars[index] : undefined;
        this.selectedDate.set(
          bar && bar.date !== this.selectedDate() ? bar.date : null,
        );
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (items: { dataIndex: number }[]) => {
              const bar = bars[items[0]?.dataIndex];
              return bar
                ? formatSessionDate(
                    bar.date,
                    true,
                    this.transloco.getActiveLang(),
                  )
                : '';
            },
            label: (item: { parsed: { y: number } }) =>
              `${this.metricLabel()}: ${item.parsed.y}`,
            afterBody: (items: { dataIndex: number }[]) => {
              const bar = bars[items[0]?.dataIndex];
              return bar
                ? gradeCounts(bar.grades).map((row) =>
                    this.gradeCountLabel(row),
                  )
                : [];
            },
          },
        },
        datalabels: {
          display: showPointLabels,
          align: 'top',
          anchor: 'end',
          offset: 2,
          clip: false,
          color: textColor,
          font: { weight: 'normal' },
          formatter: (value: unknown) =>
            typeof value === 'number' && value > 0 ? String(value) : '',
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { color: textColor, precision: 0 },
          grid: { color: gridColor },
        },
        x: {
          ticks: { color: textColor, maxRotation: 0, autoSkip: true },
          grid: { display: false },
        },
      },
    });
    return rangeChanged;
  }

  private currentScale(): SessionScale | null {
    return (
      this.scales.find(
        (scale) =>
          sessionScaleKey(scale.lineType, scale.gradeScale) === this.scaleKey,
      ) ?? null
    );
  }

  private loadGradeNames() {
    this.gradeNames = {};
    const scale = this.currentScale();
    if (!scale) {
      return;
    }
    const requestKey = sessionScaleKey(scale.lineType, scale.gradeScale);
    this.scalesService
      .gradeNameByValueMap(scale.lineType as LineType, scale.gradeScale)
      .pipe(
        take(1),
        catchError(() => of<Record<number, string>>({})),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((names) => {
        if (this.scaleKey !== requestKey) {
          return;
        }
        this.gradeNames = names ?? {};
      });
  }

  private gradeLabel(value: number): string {
    const name = this.gradeNames[value];
    return name ? this.translateSpecialGrades.translate(name) : String(value);
  }
}
