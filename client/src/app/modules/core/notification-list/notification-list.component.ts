import {
  Component,
  OnInit,
  signal,
  ViewEncapsulation,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideFlag,
  lucideInfo,
  lucideListChecks,
  lucideMail,
  lucideMegaphone,
  lucideMessageCircle,
  lucideSettings,
} from '@ng-icons/lucide';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { ListSkeletonComponent } from '../../shared/components/list-skeleton/list-skeleton.component';
import { HlmButton } from '@spartan-ng/helm/button';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { NotificationsService } from '../../../services/crud/notifications.service';
import { NotificationItem } from '../../../models/notification-item';
import { LineGradePipe } from '../../shared/pipes/line-grade.pipe';
import { DatePipe } from '../../shared/pipes/date.pipe';
import { finalize } from 'rxjs/operators';
import { LcInfiniteScrollDirective } from '../../shared/directives/infinite-scroll.directive';
import { NotificationPresentationService } from '../notification-presentation.service';
import { AppNotificationsService } from '../../../services/core/app-notifications.service';
import { loadUnreadNotificationCount } from '../../../ngrx/actions/notifications.actions';
import { selectUnreadNotificationCount } from '../../../ngrx/selectors/account-notifications.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { AdminMessageDialogService } from '../admin-message-dialog/admin-message-dialog.service';
import { ModerationMessageDialogService } from '../moderation-message-dialog/moderation-message-dialog.service';
import { SuggestionReviewMessageDialogService } from '../suggestion-review-message-dialog/suggestion-review-message-dialog.service';

@Component({
  selector: 'lc-notification-list',
  imports: [
    TranslocoDirective,
    NgIcon,
    HlmAlert,
    HlmAlertDescription,
    HlmButton,
    DatePipe,
    ListSkeletonComponent,
    LcInfiniteScrollDirective,
    LoadErrorComponent,
  ],
  templateUrl: './notification-list.component.html',
  styleUrl: './notification-list.component.scss',
  encapsulation: ViewEncapsulation.None,
  providers: [
    LineGradePipe,
    DatePipe,
    NotificationPresentationService,
    provideIcons({
      lucideFlag,
      lucideInfo,
      lucideListChecks,
      lucideMail,
      lucideMegaphone,
      lucideMessageCircle,
      lucideSettings,
    }),
    AdminMessageDialogService,
    ModerationMessageDialogService,
    SuggestionReviewMessageDialogService,
  ],
})
export class NotificationListComponent implements OnInit {
  public readonly notifications = signal<NotificationItem[]>([]);
  public currentPage = 0;
  public readonly hasNextPage = signal(true);
  public readonly loading = signal(false);
  /** True after the first page could not be loaded, until it is asked for again. */
  public readonly firstPageFailed = signal(false);

  private readonly perPage = 20;
  public notificationUi = inject(NotificationPresentationService);
  private appNotifications = inject(AppNotificationsService);
  private notificationsService = inject(NotificationsService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private store = inject(Store);
  private translocoService = inject(TranslocoService);
  private pageTitleService = inject(PageTitleService);
  private adminMessageDialog = inject(AdminMessageDialogService);
  private moderationMessageDialog = inject(ModerationMessageDialogService);
  private suggestionReviewDialog = inject(SuggestionReviewMessageDialogService);

  readonly unreadCount = toSignal(
    this.store.select(selectUnreadNotificationCount),
    { initialValue: 0 },
  );

  ngOnInit(): void {
    this.pageTitleService.setTitle(
      this.translocoService.translate(marker('menu.notificationsDetailTitle')),
    );
    this.store.dispatch(loadUnreadNotificationCount());
    this.loadFirstPage();
    this.route.queryParamMap.subscribe((params) => {
      const messageId = params.get('adminMessage');
      if (messageId) {
        this.adminMessageDialog.openById(messageId);
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { adminMessage: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }
      const faRemovalId = params.get('faRemoval');
      if (faRemovalId) {
        this.moderationMessageDialog.openById(faRemovalId);
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { faRemoval: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }
      const ascentVideoRemovalId = params.get('ascentVideoRemoval');
      if (ascentVideoRemovalId) {
        this.moderationMessageDialog.openById(ascentVideoRemovalId);
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { ascentVideoRemoval: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }
      const suggestionReviewId = params.get('suggestionReview');
      if (suggestionReviewId) {
        this.suggestionReviewDialog.openById(suggestionReviewId);
        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { suggestionReview: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      }
    });
  }

  public loadFirstPage(): void {
    this.currentPage = 0;
    this.notifications.set([]);
    this.hasNextPage.set(true);
    this.loadNextPage();
  }

  public loadNextPage(): void {
    if (this.loading() || !this.hasNextPage()) {
      return;
    }
    this.loading.set(true);
    this.firstPageFailed.set(false);
    const nextPage = this.currentPage + 1;
    this.notificationsService
      .getNotifications(nextPage, this.perPage, true)
      .pipe(
        finalize(() => {
          this.loading.set(false);
        }),
      )
      .subscribe({
        next: (response) => {
          this.currentPage = nextPage;
          this.hasNextPage.set(response.hasNext);
          this.notifications.update((items) => [...items, ...response.items]);
        },
        error: () => {
          this.hasNextPage.set(false);
          this.firstPageFailed.set(nextPage === 1);
        },
      });
  }

  public openNotification(notification: NotificationItem): void {
    const go = (): void => {
      if (this.moderationMessageDialog.openFromNotification(notification)) {
        return;
      }
      if (this.suggestionReviewDialog.openFromNotification(notification)) {
        return;
      }
      if (notification.type === 'admin_message' && notification.entityId) {
        this.adminMessageDialog.openById(
          notification.entityId,
          notification.properties.adminMessage,
        );
        return;
      }
      const link = notification.actionLink as string | undefined;
      if (link) {
        this.router.navigateByUrl(link);
      }
    };

    if (notification.isDismissed) {
      go();
      return;
    }
    this.notificationsService.dismiss(notification.id).subscribe(() => {
      this.notifications.update((items) =>
        items.map((item) =>
          item.id === notification.id ? { ...item, isDismissed: true } : item,
        ),
      );
      go();
    });
  }

  public markNotificationRead(notification: NotificationItem): void {
    if (notification.isDismissed) {
      return;
    }
    this.notificationsService.dismiss(notification.id).subscribe(() => {
      this.notifications.update((items) =>
        items.map((item) =>
          item.id === notification.id ? { ...item, isDismissed: true } : item,
        ),
      );
    });
  }

  public markAllRead(): void {
    if (this.unreadCount() === 0) {
      return;
    }
    this.notificationsService.dismissAll().subscribe(() => {
      this.notifications.update((items) =>
        items.map((item) => ({
          ...item,
          isDismissed: true,
        })),
      );
      this.appNotifications.toast('NOTIFICATIONS_MARK_ALL_READ_SUCCESS');
    });
  }
}
