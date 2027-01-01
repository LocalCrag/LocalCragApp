import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { AscentListComponent } from '../../ascent/ascent-list/ascent-list.component';
import { TranslocoService } from '@jsverse/transloco';
import { ActivatedRoute, Router } from '@angular/router';
import { select, Store } from '@ngrx/store';
import { Title } from '@angular/platform-browser';
import { catchError, switchMap, take } from 'rxjs/operators';
import { EMPTY, forkJoin, merge, Subject, throwError } from 'rxjs';
import {
  selectInstanceName,
  selectInstanceSettingsState,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { Line } from '../../../models/line';
import { LinesService } from '../../../services/crud/lines.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { withAssumedGradeRange } from '../../../utility/grade/assumed-grade-label';
import { TranslateSpecialGradesService } from '../../../services/core/translate-special-grades.service';

@Component({
  selector: 'lc-line-ascents',
  imports: [AscentListComponent, LoadErrorComponent],
  templateUrl: './line-ascents.component.html',
  styleUrl: './line-ascents.component.scss',
})
export class LineAscentsComponent implements OnInit {
  public readonly line = signal<Line | null>(null);
  /** The line could not be loaded, so there are no ascents to list. */
  public readonly loadFailed = signal(false);

  private linesService = inject(LinesService);
  private translocoService = inject(TranslocoService);
  private router = inject(Router);
  private store = inject(Store);
  private title = inject(Title);
  private route = inject(ActivatedRoute);
  private scalesService = inject(ScalesService);
  private translateSpecialGradesService = inject(TranslateSpecialGradesService);
  private destroyRef = inject(DestroyRef);
  private retryRequested = new Subject<void>();

  ngOnInit() {
    merge(this.route.parent.parent.paramMap, this.retryRequested)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loadFailed.set(false);
        this.line.set(null);
        const lineSlug =
          this.route.parent.parent.snapshot.paramMap.get('line-slug');
        forkJoin([
          this.linesService.getLine(lineSlug).pipe(
            catchError((e) => {
              if (e.status === 404) {
                this.router.navigate(['/not-found']);
                return EMPTY;
              }
              // An ended session (401) is left to the auth flow; any other
              // error is passed on, so it is still reported.
              this.loadFailed.set(true);
              return e.status === 401 ? EMPTY : throwError(() => e);
            }),
          ),
          this.store.pipe(select(selectInstanceSettingsState), take(1)),
        ]).subscribe(([line, instanceSettings]) => {
          this.line.set(line);
          const gradeValue = instanceSettings.displayUserGrades
            ? line.userGradeValue
            : line.authorGradeValue;
          forkJoin([
            this.store.select(selectInstanceName).pipe(take(1)),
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
              ),
          ]).subscribe(([instanceName, displayGrade]) => {
            this.title.setTitle(
              `${line.name} ${displayGrade} / ${this.translocoService.translate(marker('ascents'))} - ${instanceName}`,
            );
          });
        });
      });
  }

  /** Loads the line again after a failed load. */
  retryLoad() {
    this.retryRequested.next();
  }
}
