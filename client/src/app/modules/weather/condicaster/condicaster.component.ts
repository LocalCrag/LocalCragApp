import {
  Component,
  DestroyRef,
  Input,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Store } from '@ngrx/store';
import { filter, take } from 'rxjs/operators';
import { selectInstanceSettingsState } from '../../../ngrx/selectors/instance-settings.selectors';
import {
  CondicasterConditions,
  CondicasterDay,
  CondicasterHour,
  CondicasterService,
} from '../../../services/crud/condicaster.service';
import { appIntlLocale } from '../../../utility/app-locale';
import { CONDI_BAND_COLOR, condiScoreBand } from '../../../utility/condi-score';
import { CondicasterDayCardsComponent } from './condicaster-day-cards.component';
import { CondicasterHourlyChartsComponent } from './condicaster-hourly-charts.component';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-condicaster',
  templateUrl: './condicaster.component.html',
  styleUrl: './condicaster.component.scss',
  imports: [
    LoadErrorComponent,
    TranslocoDirective,
    CondicasterDayCardsComponent,
    CondicasterHourlyChartsComponent,
    HlmSkeleton,
  ],
})
export class CondicasterComponent implements OnInit {
  @Input() level: 'crag' | 'sector' | 'area';
  @Input() slug: string;
  @Input() weatherLink: string[] = [];

  public conditions = signal<CondicasterConditions | null>(null);
  public enabled = signal(false);
  public loading = signal(false);
  /** The conditions could not be loaded, so there is nothing to show yet. */
  public loadFailed = signal(false);
  public selectedDate: string | null = null;
  /** Stable lists. A fresh array on every check rebuilds the charts and resets the day scroller. */
  protected dayChoices = signal<CondicasterDay[]>([]);
  protected visibleHours = signal<CondicasterHour[]>([]);

  private condicasterService = inject(CondicasterService);
  private destroyRef = inject(DestroyRef);
  private transloco = inject(TranslocoService);
  private store = inject(Store);

  ngOnInit(): void {
    this.store
      .select(selectInstanceSettingsState)
      .pipe(
        filter((settings) => settings.loaded),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((settings) => {
        if (!settings.condicasterEnabled) {
          return;
        }
        this.enabled.set(true);
        this.loadConditions();
      });
  }

  /** Loads the conditions. Also the retry after a failed load. */
  loadConditions(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.condicasterService
      .getConditions(this.level, this.slug)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (conditions) => {
          this.conditions.set(conditions);
          this.loading.set(false);
          this.refreshDayChoices();
          this.refreshVisibleHours();
        },
        error: () => {
          this.loading.set(false);
          this.loadFailed.set(true);
        },
      });
  }

  protected attributionHref(): string {
    const cragId = this.conditions()?.condicasterCragId;
    if (!cragId) {
      return 'https://condicaster.wtf';
    }
    return `https://condicaster.wtf/crag-${cragId}`;
  }

  protected timeZone(): string {
    return this.conditions()?.timezone || 'UTC';
  }

  protected selectDay(localDate: string): void {
    this.selectedDate = localDate;
    this.refreshVisibleHours();
  }

  private refreshDayChoices(): void {
    const byDate = new Map<string, CondicasterDay>();
    for (const day of this.conditions()?.daily ?? []) {
      if (day.local_date) {
        byDate.set(day.local_date, day);
      }
    }
    for (const hour of this.conditions()?.hourly ?? []) {
      if (!hour.local_date || byDate.has(hour.local_date)) {
        continue;
      }
      byDate.set(hour.local_date, this.dayFromHours(hour.local_date));
    }
    this.dayChoices.set(
      [...byDate.values()].sort((left, right) =>
        left.local_date.localeCompare(right.local_date),
      ),
    );
  }

  /** A past day can still have hourly rows after its daily summary was missed. */
  private dayFromHours(localDate: string): CondicasterDay {
    const hours = (this.conditions()?.hourly ?? []).filter(
      (hour) => hour.local_date === localDate,
    );
    const temps = hours
      .map((hour) => hour.temperature_c)
      .filter((value): value is number => value != null);
    const scores = hours
      .map((hour) => hour.condiscore)
      .filter((value) => value != null);
    return {
      local_date: localDate,
      daytime_condiscore: scores.length
        ? scores.reduce((sum, value) => sum + value, 0) / scores.length
        : null,
      morning_condiscore: null,
      afternoon_condiscore: null,
      evening_condiscore: null,
      temperature_min_c: temps.length ? Math.min(...temps) : null,
      temperature_max_c: temps.length ? Math.max(...temps) : null,
      sunrise_at: null,
      sunset_at: null,
      direct_sun_windows: [],
      explanation: null,
    };
  }

  private refreshVisibleHours(): void {
    const date = this.activeDate();
    const conditions = this.conditions();
    this.visibleHours.set(
      date
        ? (conditions?.hourly ?? []).filter((hour) => hour.local_date === date)
        : [],
    );
  }

  protected activeDate(): string | null {
    if (
      this.selectedDate &&
      this.dayChoices().some((day) => day.local_date === this.selectedDate)
    ) {
      return this.selectedDate;
    }
    const today = this.todayKey();
    if (this.dayChoices().some((day) => day.local_date === today)) {
      return today;
    }
    return this.dayChoices()[0]?.local_date ?? null;
  }

  protected formatDay(localDate: string): string {
    const [year, month, day] = localDate.split('-').map(Number);
    if (!year || !month || !day) {
      return localDate;
    }
    return new Intl.DateTimeFormat(
      appIntlLocale(this.transloco.getActiveLang()),
      {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      },
    ).format(new Date(Date.UTC(year, month - 1, day)));
  }

  /**
   * Today uses the current hour when that reading is actually from today.
   * A score left over from an earlier day must not be labeled as today.
   * Any other day uses that day's daytime forecast.
   */
  protected headerScore(): number | null {
    const conditions = this.conditions();
    if (this.isSelectedToday() && this.currentScoreIsToday(conditions)) {
      return conditions?.currentCondiscore ?? null;
    }
    return this.selectedDay()?.daytime_condiscore ?? null;
  }

  private currentScoreIsToday(
    conditions: CondicasterConditions | null,
  ): boolean {
    if (conditions?.currentCondiscore == null || !conditions.currentValidAt) {
      return false;
    }
    const validAt = new Date(conditions.currentValidAt);
    if (Number.isNaN(validAt.getTime())) {
      return false;
    }
    const validDay = new Intl.DateTimeFormat('en-CA', {
      timeZone: this.timeZone(),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(validAt);
    return validDay === this.todayKey();
  }

  private selectedDay(): CondicasterDay | null {
    const date = this.activeDate();
    if (!date) {
      return null;
    }
    return this.dayChoices().find((day) => day.local_date === date) ?? null;
  }

  private isSelectedToday(): boolean {
    return this.activeDate() === this.todayKey();
  }

  protected bandColor(score: number): string {
    return CONDI_BAND_COLOR[condiScoreBand(score)];
  }

  protected bandKey(score: number): string {
    return `condicaster.band.${condiScoreBand(score)}`;
  }

  private todayKey(): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: this.timeZone(),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }

  protected metric(value: number | null, digits = 0, unit = ''): string {
    if (value === null || value === undefined) {
      return '–';
    }
    return `${value.toFixed(digits)}${unit}`;
  }
}
