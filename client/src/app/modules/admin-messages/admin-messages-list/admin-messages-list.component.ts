import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ChangeDetectorRef,
  Component,
  OnInit,
  inject,
  signal,
  DestroyRef,
} from '@angular/core';
import { NgClass } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LoadingState } from '../../../enums/loading-state';
import { select, Store } from '@ngrx/store';
import { Title } from '@angular/platform-browser';
import { PageTitleService } from '../../../services/core/page-title.service';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { AdminMessage } from '../../../models/admin-message';
import { AdminMessagesService } from '../../../services/crud/admin-messages.service';
import { FormsModule } from '@angular/forms';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { Observable } from 'rxjs';
import { DatePipe } from '../../shared/pipes/date.pipe';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import { lucideFilePen, lucideInfo, lucidePlus } from '@ng-icons/lucide';
import { ListSkeletonComponent } from '../../shared/components/list-skeleton/list-skeleton.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

interface SelectItem<T = any> {
  label?: string;
  value?: T;
  [key: string]: any;
}

@Component({
  providers: [provideIcons({ lucideFilePen, lucideInfo, lucidePlus })],
  selector: 'lc-admin-messages-list',
  imports: [
    RouterLink,
    TranslocoDirective,
    FormsModule,
    NgClass,
    DatePipe,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    ...HlmSelectImports,
    ListSkeletonComponent,
    NgIcon,
    LoadErrorComponent,
  ],
  templateUrl: './admin-messages-list.component.html',
  styleUrl: './admin-messages-list.component.scss',
})
export class AdminMessagesListComponent implements OnInit {
  public messages = signal<AdminMessage[] | undefined>(undefined);
  public loading = signal(LoadingState.LOADING);
  /** The first load failed, so there is nothing to show yet. */
  public loadFailed = signal(false);
  public loadingStates = LoadingState;
  public sortOptions = signal<SelectItem[]>([]);
  /** Banana-box target for the sort select. */
  public sortKey: SelectItem;
  public sortOrder: number;
  public sortField: string;
  public isMobile$: Observable<boolean>;
  public adminMessagesService = inject(AdminMessagesService);

  private cdr = inject(ChangeDetectorRef);
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);
  private title = inject(Title);
  private translocoService = inject(TranslocoService);
  private pageTitleService = inject(PageTitleService);

  ngOnInit() {
    this.pageTitleService.setTitle(
      this.translocoService.translate(
        marker('adminMessages.list.adminMessagesListTitle'),
      ),
      {
        info: this.translocoService.translate(
          marker('adminMessages.list.infoTooltip'),
        ),
      },
    );
    this.refreshData();
    this.isMobile$ = this.store.pipe(select(selectIsMobile));
    this.store
      .select(selectInstanceName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((instanceName) => {
        this.title.setTitle(
          `${this.translocoService.translate(marker('adminMessagesListBrowserTitle'))} - ${instanceName}`,
        );
      });
  }

  refreshData() {
    this.loadFailed.set(false);
    if (this.messages() === undefined) {
      // Nothing is shown yet (first load, or a retry after a failed one).
      this.loading.set(LoadingState.LOADING);
    }
    this.adminMessagesService.getAllMessages().subscribe({
      next: (messages) => {
        const sortOptions = [
          {
            label: this.translocoService.translate(marker('sortNewToOld')),
            value: 'timeCreated',
          },
          {
            label: this.translocoService.translate(marker('sortOldToNew')),
            value: '!timeCreated',
          },
        ];
        this.messages.set(messages);
        this.loading.set(LoadingState.DEFAULT);
        this.sortOptions.set(sortOptions);
        this.sortKey = sortOptions[0];
        this.cdr.markForCheck();
      },
      error: () => {
        // Leave the loading state, so the page is not stuck on the skeleton.
        this.loading.set(LoadingState.DEFAULT);
        this.loadFailed.set(this.messages() === undefined);
      },
    });
  }

  onSortChange(event: any) {
    const value = event.value.value;
    if (value.indexOf('!') === 0) {
      this.sortOrder = 1;
      this.sortField = value.substring(1, value.length);
    } else {
      this.sortOrder = -1;
      this.sortField = value;
    }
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
