import { Component, OnInit, inject, signal } from '@angular/core';
import { ScalesService } from '../../../services/crud/scales.service';
import { EMPTY, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { LoadingState } from '../../../enums/loading-state';
import { Scale } from '../../../models/scale';

import { Router, RouterLink } from '@angular/router';
import { ScaleListSkeletonComponent } from '../scale-list-skeleton/scale-list-skeleton.component';
import { PageTitleService } from '../../../services/core/page-title.service';
import { LineType } from '../../../enums/line-type';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import {
  lucideFilePen,
  lucideInfo,
  lucidePlus,
  lucideStar,
} from '@ng-icons/lucide';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  providers: [
    provideIcons({ lucideFilePen, lucideInfo, lucidePlus, lucideStar }),
  ],
  selector: 'lc-scale-list',
  templateUrl: './scale-list.component.html',
  styleUrl: './scale-list.component.scss',
  imports: [
    LoadErrorComponent,
    TranslocoDirective,
    RouterLink,
    TranslocoPipe,
    ScaleListSkeletonComponent,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    HlmTooltip,
    NgIcon,
  ],
})
export class ScaleListComponent implements OnInit {
  public loadingState = signal(LoadingState.LOADING);
  /** The scales could not be loaded, so there is nothing to show yet. */
  public loadFailed = signal(false);
  public scalesByType = signal<Record<LineType, Scale[]>>({
    [LineType.BOULDER]: [],
    [LineType.SPORT]: [],
    [LineType.TRAD]: [],
  });
  public makingDefault = signal(false);
  public readonly lineTypes = [LineType.BOULDER, LineType.SPORT, LineType.TRAD];

  private scalesService = inject(ScalesService);
  private translocoService = inject(TranslocoService);
  private pageTitleService = inject(PageTitleService);
  private router = inject(Router);

  ngOnInit() {
    this.pageTitleService.setTitle(
      this.translocoService.translate(marker('scale.scaleList.editScales')),
    );
    this.loadScales();
  }

  /** Loads the scales. Also the retry after a failed load. */
  loadScales() {
    this.loadFailed.set(false);
    this.loadingState.set(LoadingState.LOADING);
    this.scalesService
      .getScales()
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
      .subscribe((scales) => {
        this.groupScales(scales);
        this.loadingState.set(LoadingState.DEFAULT);
      });
  }

  createScale(lineType: LineType) {
    this.router.navigate(['/scales/create'], {
      queryParams: { type: lineType },
    });
  }

  makeDefault(scale: Scale) {
    if (scale.isDefault || this.makingDefault()) {
      return;
    }
    this.makingDefault.set(true);
    this.scalesService.setDefault(scale).subscribe({
      next: () => {
        const current = this.scalesByType();
        this.scalesByType.set({
          ...current,
          [scale.lineType]: current[scale.lineType].map((item) => {
            item.isDefault = item.name === scale.name;
            return item;
          }),
        });
        this.makingDefault.set(false);
      },
      error: () => {
        this.makingDefault.set(false);
      },
    });
  }

  private groupScales(scales: Scale[]) {
    const grouped: Record<LineType, Scale[]> = {
      [LineType.BOULDER]: [],
      [LineType.SPORT]: [],
      [LineType.TRAD]: [],
    };
    for (const lineType of this.lineTypes) {
      grouped[lineType] = this.sorted(
        scales.filter((scale) => scale.lineType === lineType),
      );
    }
    this.scalesByType.set(grouped);
  }

  private sorted(scales: Scale[]): Scale[] {
    return scales.sort((a, b) => a.name.localeCompare(b.name));
  }

  protected readonly LoadingState = LoadingState;
}
