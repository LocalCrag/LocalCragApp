import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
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

  it('offers to load again when the notifications could not be loaded', async () => {
    let fail = true;
    const notificationsService = {
      notificationUpdates$: new Subject<void>().asObservable(),
      getNotifications: vi.fn(() =>
        fail
          ? throwError(() => new Error('server error'))
          : of({
              items: [
                {
                  id: 'n-1',
                  type: 'release_notes',
                  isDismissed: true,
                  properties: {},
                } as NotificationItem,
              ],
              hasNext: false,
            }),
      ),
    };
    TestBed.overrideComponent(NotificationBellComponent, {
      add: {
        providers: [
          {
            provide: NotificationPresentationService,
            useValue: {
              isReaction: () => false,
              notificationText: () => 'Hello',
            },
          },
          { provide: ModerationMessageDialogService, useValue: {} },
        ],
      },
    });
    await TestBed.configureTestingModule({
      imports: [
        NotificationBellComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: { menu: { notificationsEmpty: 'Empty' } } },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          selectors: [{ selector: selectUnreadNotificationCount, value: 0 }],
        }),
        { provide: NotificationsService, useValue: notificationsService },
        { provide: AppNotificationsService, useValue: {} },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    const fixture = TestBed.createComponent(NotificationBellComponent);
    fixture.detectChanges();
    // The list is in the popover, which is rendered outside the component.
    const query = (selector: string) =>
      document.querySelector(selector) as HTMLElement | null;

    (
      fixture.nativeElement.querySelector('.notifications-bell') as HTMLElement
    ).click();
    fixture.detectChanges();

    expect(query('.notifications-popover')).not.toBeNull();
    expect(query('[data-cy="load-error"]')).not.toBeNull();
    // Nothing is known about the notifications, so "empty" is not said.
    expect(query('.notifications-empty')).toBeNull();

    fail = false;
    query('[data-cy="load-error-retry"]')!.click();
    fixture.detectChanges();

    expect(notificationsService.getNotifications).toHaveBeenCalledTimes(2);
    expect(query('[data-cy="load-error"]')).toBeNull();
    expect(query('.notifications-item')).not.toBeNull();
    fixture.destroy();
  });
});
