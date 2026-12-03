import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { toastState } from '@spartan-ng/brain/sonner';
import { of } from 'rxjs';
import { AppNotificationsService } from './app-notifications.service';
import { LanguageService } from './language.service';

describe('AppNotificationsService', () => {
  let service: AppNotificationsService;

  beforeEach(() => {
    toastState.reset();
    TestBed.configureTestingModule({
      providers: [
        AppNotificationsService,
        {
          provide: TranslocoService,
          useValue: {
            translate: (key: string) => key,
          },
        },
        {
          provide: LanguageService,
          useValue: {
            whenTranslationsReady: () => of(undefined),
          },
        },
      ],
    });
    service = TestBed.inject(AppNotificationsService);
  });

  afterEach(() => {
    toastState.reset();
  });

  it('shows success toasts on every viewport', () => {
    service.toast('ACCOUNT_SETTINGS_UPDATED');

    expect(toastState.toasts()).toEqual([
      expect.objectContaining({
        type: 'success',
        title: 'notifications.ACCOUNT_SETTINGS_UPDATED_TITLE',
        description: 'notifications.ACCOUNT_SETTINGS_UPDATED_MESSAGE',
        duration: 5000,
      }),
    ]);
  });

  it('shows info toasts on every viewport', () => {
    service.toast('LOGOUT_SUCCESS');

    expect(toastState.toasts()).toEqual([
      expect.objectContaining({
        type: 'info',
        title: 'notifications.LOGOUT_SUCCESS_TITLE',
        description: 'notifications.LOGOUT_SUCCESS_MESSAGE',
        duration: 5000,
      }),
    ]);
  });

  it('shows error toasts', () => {
    service.toast('LOGIN_ERROR');

    expect(toastState.toasts()).toEqual([
      expect.objectContaining({
        type: 'error',
        title: 'notifications.LOGIN_ERROR_TITLE',
        description: 'notifications.LOGIN_ERROR_MESSAGE',
        duration: 5000,
      }),
    ]);
  });
});
