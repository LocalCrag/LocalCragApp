import {
  Component,
  DestroyRef,
  OnInit,
  signal,
  ViewChild,
  ViewEncapsulation,
  inject,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBell,
  lucideCheck,
  lucideFlag,
  lucideListChecks,
  lucideMail,
  lucideMegaphone,
  lucideMessageCircle,
  lucideSettings,
} from '@ng-icons/lucide';
import { BrnPopover, BrnPopoverContent } from '@spartan-ng/brain/popover';
import { HlmPopoverContent } from '@spartan-ng/helm/popover';
import { HlmSpinner } from '@spartan-ng/helm/spinner';
import { NotificationsService } from '../../../services/crud/notifications.service';
import { NotificationItem } from '../../../models/notification-item';
import { LineGradePipe } from '../../shared/pipes/line-grade.pipe';
import { DatePipe } from '../../shared/pipes/date.pipe';
import { MOBILE_BREAKPOINT_HEADER_MENU } from '../../../utility/misc/breakpoints';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { NotificationPresentationService } from '../notification-presentation.service';
import { AppNotificationsService } from '../../../services/core/app-notifications.service';
import { loadUnreadNotificationCount } from '../../../ngrx/actions/notifications.actions';
import { selectUnreadNotificationCount } from '../../../ngrx/selectors/account-notifications.selectors';
import { ModerationMessageDialogService } from '../moderation-message-dialog/moderation-message-dialog.service';
import {
  appendNewPaginatedItems,
  rewindPaginatedListAfterRemoval,
} from '../../../utility/paginated-list';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-notification-bell',
  templateUrl: './notification-bell.component.html',
  styleUrls: ['./notification-bell.component.scss'],
  encapsulation: ViewEncapsulation.None,
  imports: [
    TranslocoDirective,
    NgIcon,
    BrnPopover,
    BrnPopoverContent,
    HlmPopoverContent,
    HlmSpinner,
    RouterLink,
    LoadErrorComponent,
  ],
  providers: [
    LineGradePipe,
    DatePipe,
    NotificationPresentationService,
    ModerationMessageDialogService,
    provideIcons({
      lucideBell,
      lucideCheck,
      lucideFlag,
      lucideListChecks,
      lucideMail,
      lucideMegaphone,
      lucideMessageCircle,
      lucideSettings,
    }),
  ],
})
export class NotificationBellComponent implements OnInit {
  readonly notifications = signal<NotificationItem[]>([]);
  currentPage = 0;
  hasNextPage = true;
  readonly loading = signal(false);
  /** True after the first page could not be loaded, until it is asked for again. */
  readonly firstPageFailed = signal(false);
  private skipNextRefresh = false;

  private readonly perPage = 20;

  public notificationUi = inject(NotificationPresentationService);
  private appNotifications = inject(AppNotificationsService);
  private notificationsService = inject(NotificationsService);
  private router = inject(Router);
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);
  private moderationMessageDialog = inject(ModerationMessageDialogService);

  @ViewChild(BrnPopover) notificationsPopover?: BrnPopover;

  readonly unreadCount = toSignal(
    this.store.select(selectUnreadNotificationCount),
    { initialValue: 0 },
  );

  ngOnInit(): void {
    this.store.dispatch(loadUnreadNotificationCount());
    this.loadFirstPage();
    this.notificationsService.notificationUpdates$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.skipNextRefresh) {
          this.skipNextRefresh = false;
          return;
        }
        this.loadFirstPage();
      });
  }

  public loadFirstPage(): void {
    this.currentPage = 0;
    this.notifications.set([]);
    this.hasNextPage = true;
    this.loadNextPage();
  }

  public loadNextPage(): void {
    if (this.loading() || !this.hasNextPage) {
      return;
    }
    this.loading.set(true);
    this.firstPageFailed.set(false);
    const nextPage = this.currentPage + 1;
    this.notificationsService
      .getNotifications(nextPage, this.perPage, false)
      .subscribe({
        next: (response) => {
          this.currentPage = nextPage;
          this.hasNextPage = response.hasNext;
          this.notifications.update((items) =>
            appendNewPaginatedItems(items, response.items),
          );
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.hasNextPage = false;
          this.firstPageFailed.set(nextPage === 1);
        },
      });
  }

  public openNotification(item: NotificationItem): void {
    const link = item.actionLink as string | undefined;

    const go = (): void => {
      this.notificationsPopover?.close();
      if (this.moderationMessageDialog.openFromNotification(item)) {
        return;
      }
      if (link) {
        this.router.navigateByUrl(link);
      }
    };

    if (item.isDismissed) {
      go();
      return;
    }
    this.notificationsService.dismiss(item.id).subscribe(() => {
      this.markItemDismissed(item.id);
      go();
    });
  }

  public markNotificationRead(item: NotificationItem): void {
    if (item.isDismissed) {
      return;
    }
    // Skip next refresh as markItemDismissed will trigger a refresh
    this.skipNextRefresh = true;
    this.notificationsService.dismiss(item.id).subscribe({
      next: () => this.markItemDismissed(item.id),
      // Nothing was dismissed, so no update follows that the flag could skip.
      error: () => (this.skipNextRefresh = false),
    });
  }

  public markAllRead(): void {
    if (this.unreadCount() === 0) {
      return;
    }
    this.notificationsService.dismissAll().subscribe(() => {
      this.notifications.set([]);
      this.currentPage = 0;
      this.hasNextPage = false;
      this.notificationsPopover?.close();
      this.appNotifications.toast('NOTIFICATIONS_MARK_ALL_READ_SUCCESS');
    });
  }

  public closeNotifications(): void {
    this.notificationsPopover?.close();
  }

  public onBellClick(origin: HTMLElement): void {
    if (window.innerWidth <= MOBILE_BREAKPOINT_HEADER_MENU) {
      this.router.navigateByUrl('/notifications');
      return;
    }
    this.notificationsPopover?.setOrigin(origin);
    this.notificationsPopover?.toggle();
  }

  public onPopoverScroll(event: Event): void {
    const target = event.target as HTMLElement;
    if (target.scrollTop + target.clientHeight >= target.scrollHeight - 40) {
      this.loadNextPage();
    }
  }

  private markItemDismissed(id: string): void {
    this.notifications.update((items) =>
      items.filter((item) => item.id !== id),
    );
    rewindPaginatedListAfterRemoval(
      this,
      this.notifications().length,
      this.perPage,
    );
  }
}
