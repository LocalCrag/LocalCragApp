import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideIcons } from '@ng-icons/core';
import {
  lucideFlag,
  lucideInfo,
  lucideListChecks,
  lucideMail,
  lucideMegaphone,
  lucideMessageCircle,
  lucideSettings,
} from '@ng-icons/lucide';
import { Store } from '@ngrx/store';
import { Observable, of, throwError } from 'rxjs';
import { NotificationItem } from '../../../models/notification-item';
import { AppNotificationsService } from '../../../services/core/app-notifications.service';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { NotificationsService } from '../../../services/crud/notifications.service';
import { AdminMessageDialogService } from '../admin-message-dialog/admin-message-dialog.service';
import { ModerationMessageDialogService } from '../moderation-message-dialog/moderation-message-dialog.service';
import { NotificationPresentationService } from '../notification-presentation.service';
import { SuggestionReviewMessageDialogService } from '../suggestion-review-message-dialog/suggestion-review-message-dialog.service';
import { NotificationListComponent } from './notification-list.component';
import { LcInfiniteScrollDirective } from '../../shared/directives/infinite-scroll.directive';

function notification(id: string): NotificationItem {
  return {
    id,
    type: 'release_notes',
    timeCreated: '2026-01-01T00:00:00Z',
    actorId: null,
    actorName: null,
    entityType: null,
    entityId: null,
    actionLink: null,
    isDismissed: true,
    properties: {},
  };
}

describe('NotificationListComponent', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function render(
    sentinelTop: number,
    firstPage?: () => Observable<{
      items: NotificationItem[];
      hasNext: boolean;
    }>,
  ): Promise<ComponentFixture<NotificationListComponent>> {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: sentinelTop,
      bottom: sentinelTop + 40,
      left: 0,
      right: 100,
      width: 100,
      height: 40,
      x: 0,
      y: sentinelTop,
      toJSON: () => ({}),
    } as DOMRect);

    const getNotifications = vi.fn((page: number) =>
      page === 1 && firstPage
        ? firstPage()
        : of({
            items: [notification(String(page))],
            hasNext: page < 3,
          }),
    );

    TestBed.overrideComponent(NotificationListComponent, {
      set: {
        providers: [
          provideIcons({
            lucideFlag,
            lucideInfo,
            lucideListChecks,
            lucideMail,
            lucideMegaphone,
            lucideMessageCircle,
            lucideSettings,
          }),
          {
            provide: NotificationPresentationService,
            useValue: {
              isReaction: () => false,
              notificationText: () => 'Hello',
            },
          },
          { provide: AdminMessageDialogService, useValue: {} },
          { provide: ModerationMessageDialogService, useValue: {} },
          { provide: SuggestionReviewMessageDialogService, useValue: {} },
        ],
      },
    });

    await TestBed.configureTestingModule({
      imports: [
        NotificationListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: {
            en: {
              menu: {
                notificationsMarkAllRead: 'Mark all read',
                notificationsEmpty: 'Empty',
                notificationsMarkReadOnly: 'Mark read',
                history: { loadMore: 'Load more' },
              },
            },
          },
          translocoConfig: {
            availableLangs: ['en'],
            defaultLang: 'en',
          },
        }),
      ],
      providers: [
        { provide: NotificationsService, useValue: { getNotifications } },
        { provide: AppNotificationsService, useValue: { toast: vi.fn() } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        { provide: LanguageService, useValue: { calculatedLanguage: 'en' } },
        {
          provide: Store,
          useValue: { dispatch: vi.fn(), select: () => of(0) },
        },
        {
          provide: Router,
          useValue: { navigate: vi.fn(), navigateByUrl: vi.fn() },
        },
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: of(convertToParamMap({})) },
        },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;

    const fixture = TestBed.createComponent(NotificationListComponent);
    for (let attempt = 0; attempt < 6; attempt++) {
      fixture.detectChanges();
    }
    return fixture;
  }

  it('loads further pages while the load-more control is on screen', async () => {
    const fixture = await render(0);
    const notifications = TestBed.inject(NotificationsService);

    expect(notifications.getNotifications).toHaveBeenCalledTimes(3);
    expect(notifications.getNotifications).toHaveBeenNthCalledWith(
      1,
      1,
      20,
      true,
    );
    expect(notifications.getNotifications).toHaveBeenNthCalledWith(
      3,
      3,
      20,
      true,
    );
    expect(fixture.componentInstance.notifications()).toHaveLength(3);
  });

  it('waits for a scroll when the load-more control is below the fold', async () => {
    const fixture = await render(window.innerHeight + 80);
    const notifications = TestBed.inject(NotificationsService);

    expect(notifications.getNotifications).toHaveBeenCalledTimes(1);
    expect(
      fixture.debugElement.query(By.directive(LcInfiniteScrollDirective)),
    ).toBeTruthy();
  });

  it('offers to load again when the first page could not be loaded', async () => {
    let fail = true;
    const fixture = await render(window.innerHeight + 80, () =>
      fail
        ? throwError(() => new Error('server error'))
        : of({ items: [notification('1')], hasNext: false }),
    );
    const notifications = TestBed.inject(NotificationsService);
    const query = (selector: string) =>
      fixture.nativeElement.querySelector(selector) as HTMLElement | null;

    expect(notifications.getNotifications).toHaveBeenCalledTimes(1);
    expect(query('[data-cy="load-error"]')).not.toBeNull();
    expect(query('lc-list-skeleton')).toBeNull();
    // Nothing is known about the notifications, so "empty" is not said.
    expect(fixture.nativeElement.textContent).not.toContain('Empty');

    fail = false;
    query('[data-cy="load-error-retry"]')!.click();
    fixture.detectChanges();

    expect(notifications.getNotifications).toHaveBeenCalledTimes(2);
    expect(query('[data-cy="load-error"]')).toBeNull();
    expect(query('.notifications-page-item')).not.toBeNull();
  });
});
