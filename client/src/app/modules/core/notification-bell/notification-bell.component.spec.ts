import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideMockStore } from '@ngrx/store/testing';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { NotificationItem } from '../../../models/notification-item';
import { selectUnreadNotificationCount } from '../../../ngrx/selectors/account-notifications.selectors';
import { AppNotificationsService } from '../../../services/core/app-notifications.service';
import { NotificationsService } from '../../../services/crud/notifications.service';
import { ModerationMessageDialogService } from '../moderation-message-dialog/moderation-message-dialog.service';
import { NotificationPresentationService } from '../notification-presentation.service';
import { NotificationBellComponent } from './notification-bell.component';

describe('NotificationBellComponent', () => {
  it('reloads on the next update after marking a notification read failed', () => {
    const updates = new Subject<void>();
    const notificationsService = {
      notificationUpdates$: updates.asObservable(),
      getNotifications: vi.fn(() => of({ items: [], hasNext: false })),
      dismiss: vi.fn(() => throwError(() => new Error('server error'))),
    };
    TestBed.configureTestingModule({
      imports: [NotificationBellComponent],
      providers: [
        provideRouter([]),
        provideMockStore({
          selectors: [{ selector: selectUnreadNotificationCount, value: 1 }],
        }),
        { provide: NotificationsService, useValue: notificationsService },
        { provide: AppNotificationsService, useValue: {} },
      ],
    });
    // Only the refresh logic is under test.
    TestBed.overrideComponent(NotificationBellComponent, {
      set: {
        template: '',
        imports: [],
        providers: [
          { provide: NotificationPresentationService, useValue: {} },
          { provide: ModerationMessageDialogService, useValue: {} },
        ],
      },
    });
    const component = TestBed.createComponent(
      NotificationBellComponent,
    ).componentInstance;
    component.ngOnInit();
    expect(notificationsService.getNotifications).toHaveBeenCalledTimes(1);

    component.markNotificationRead({
      id: 'n-1',
      isDismissed: false,
    } as NotificationItem);
    updates.next();

    expect(notificationsService.getNotifications).toHaveBeenCalledTimes(2);
  });
});
