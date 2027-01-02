import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { AccountSession } from '../../../models/account-session';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { AccountService } from '../../../services/crud/account.service';
import { LanguageService } from '../../../services/core/language.service';
import {
  ConfirmDialogOptions,
  ConfirmDialogService,
} from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { AccountSessionsComponent } from './account-sessions.component';

function session(
  id: string,
  current: boolean,
  browser: string | null = 'Firefox',
  operatingSystem: string | null = 'Windows',
): AccountSession {
  return AccountSession.deserialize({
    id,
    current,
    browser,
    operatingSystem,
    createdAt: '2026-12-01T10:00:00+00:00',
    lastUsedAt: '2026-12-28T10:00:00+00:00',
  });
}

describe('AccountSessionsComponent', () => {
  async function render(
    sessions: AccountSession[] = [
      session('current', true),
      session('phone', false, 'Safari', 'iOS'),
    ],
    getSessions: () => Observable<AccountSession[]> = () => of(sessions),
  ) {
    const endOthers = new Subject<null>();
    const endOne = new Subject<null>();
    const accountService = {
      getSessions: vi.fn(getSessions),
      endOtherSessions: vi.fn(() => endOthers.asObservable()),
      endSession: vi.fn(() => endOne.asObservable()),
    };
    let confirmOptions: ConfirmDialogOptions | undefined;
    const confirmDialog = {
      open: vi.fn((options: ConfirmDialogOptions) => {
        confirmOptions = options;
      }),
    };
    await TestBed.configureTestingModule({
      imports: [
        AccountSessionsComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: {
            en: {
              'accountSessions.deviceName': '{{browser}} on {{system}}',
              'accountSessions.app': 'LocalCrag app',
              'accountSessions.unknownDevice': 'Unknown device',
            },
          },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore(),
        { provide: AccountService, useValue: accountService },
        { provide: ConfirmDialogService, useValue: confirmDialog },
        { provide: LanguageService, useValue: { calculatedLanguage: 'en' } },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;

    const fixture = TestBed.createComponent(AccountSessionsComponent);
    fixture.detectChanges();
    const store = TestBed.inject(MockStore);
    const dispatch = vi.spyOn(store, 'dispatch');
    const query = (selector: string) =>
      fixture.nativeElement.querySelector(selector) as HTMLButtonElement | null;
    return {
      fixture,
      component: fixture.componentInstance,
      accountService,
      confirmDialog,
      confirmOptions: () => confirmOptions,
      endOthers,
      endOne,
      dispatch,
      query,
    };
  }

  it('lists the sessions with a readable device name', async () => {
    const { fixture, component } = await render([
      session('current', true),
      session('app', false, 'app', 'Android'),
      session('old', false, null, null),
    ]);

    const cards = fixture.nativeElement.querySelectorAll(
      '[data-cy="account-session"]',
    );
    expect(cards.length).toBe(3);
    expect(component.deviceName(component.sessions()[0])).toBe(
      'Firefox on Windows',
    );
    expect(component.deviceName(component.sessions()[1])).toBe(
      'LocalCrag app on Android',
    );
    expect(component.deviceName(component.sessions()[2])).toBe(
      'Unknown device',
    );
  });

  it('offers no log out for the current session', async () => {
    const { query } = await render();

    expect(query('[data-cy="account-end-session-current"]')).toBeNull();
    expect(query('[data-cy="account-end-session-phone"]')).not.toBeNull();
  });

  it('hides "log out all others" when there is no other session', async () => {
    const { query } = await render([session('current', true)]);

    expect(query('[data-cy="account-end-other-sessions"]')).toBeNull();
    expect(query('[data-cy="account-no-other-sessions"]')).not.toBeNull();
  });

  it('logs out one other device once confirmed', async () => {
    const { fixture, query, accountService, confirmOptions, endOne, dispatch } =
      await render();

    query('[data-cy="account-end-session-phone"]')!.click();
    expect(accountService.endSession).not.toHaveBeenCalled();
    confirmOptions()?.accept?.();

    expect(accountService.endSession).toHaveBeenCalledWith('phone');
    endOne.next(null);
    endOne.complete();
    fixture.detectChanges();

    expect(dispatch).toHaveBeenCalledWith(toastNotification('SESSION_ENDED'));
    expect(query('[data-cy="account-end-session-phone"]')).toBeNull();
  });

  it('asks for confirmation before it logs out other devices', async () => {
    const { query, accountService, confirmDialog, dispatch } = await render();

    query('[data-cy="account-end-other-sessions"]')!.click();

    expect(confirmDialog.open).toHaveBeenCalledTimes(1);
    expect(accountService.endOtherSessions).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('logs out other devices once confirmed and keeps only this one', async () => {
    const {
      fixture,
      query,
      component,
      accountService,
      confirmOptions,
      endOthers,
      dispatch,
    } = await render();
    const button = query('[data-cy="account-end-other-sessions"]')!;

    button.click();
    confirmOptions()?.accept?.();
    fixture.detectChanges();

    expect(accountService.endOtherSessions).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);

    endOthers.next(null);
    endOthers.complete();
    fixture.detectChanges();

    expect(dispatch).toHaveBeenCalledWith(
      toastNotification('OTHER_SESSIONS_ENDED'),
    );
    expect(component.sessions().map((s) => s.id)).toEqual(['current']);
  });

  it('shows no success toast when the request fails', async () => {
    const { fixture, query, confirmOptions, endOthers, dispatch } =
      await render();
    const button = query('[data-cy="account-end-other-sessions"]')!;

    button.click();
    confirmOptions()?.accept?.();
    endOthers.error(new Error('offline'));
    fixture.detectChanges();

    expect(dispatch).not.toHaveBeenCalled();
    expect(button.disabled).toBe(false);
  });

  it('offers to load again when the sessions could not be loaded', async () => {
    let fail = true;
    const { fixture, query, accountService } = await render(
      [session('current', true)],
      () =>
        fail
          ? throwError(() => new Error('server error'))
          : of([session('current', true)]),
    );

    expect(query('[data-cy="load-error"]')).not.toBeNull();
    // Nothing is known about the sessions, so "no other sessions" is not said.
    expect(query('[data-cy="account-no-other-sessions"]')).toBeNull();
    expect(query('[data-cy="account-session"]')).toBeNull();

    fail = false;
    query('[data-cy="load-error-retry"]')!.click();
    fixture.detectChanges();

    expect(accountService.getSessions).toHaveBeenCalledTimes(2);
    expect(query('[data-cy="load-error"]')).toBeNull();
    expect(query('[data-cy="account-session"]')).not.toBeNull();
    expect(query('[data-cy="account-no-other-sessions"]')).not.toBeNull();
  });

  it('keeps the listed sessions when loading them again fails', async () => {
    const { fixture, query, accountService, confirmOptions, endOne } =
      await render();
    accountService.getSessions.mockReturnValue(
      throwError(() => new Error('server error')),
    );

    query('[data-cy="account-end-session-phone"]')!.click();
    confirmOptions()?.accept?.();
    endOne.error(new Error('server error'));
    fixture.detectChanges();

    expect(accountService.getSessions).toHaveBeenCalledTimes(2);
    expect(query('[data-cy="load-error"]')).toBeNull();
    expect(
      fixture.nativeElement.querySelectorAll('[data-cy="account-session"]')
        .length,
    ).toBe(2);
  });
});
