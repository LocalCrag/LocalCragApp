import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { AccountService } from '../../../services/crud/account.service';
import {
  ConfirmDialogOptions,
  ConfirmDialogService,
} from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { AccountSessionsComponent } from './account-sessions.component';

describe('AccountSessionsComponent', () => {
  async function render() {
    const response = new Subject<null>();
    const accountService = {
      endOtherSessions: vi.fn(() => response.asObservable()),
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
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore(),
        { provide: AccountService, useValue: accountService },
        { provide: ConfirmDialogService, useValue: confirmDialog },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;

    const fixture = TestBed.createComponent(AccountSessionsComponent);
    fixture.detectChanges();
    const store = TestBed.inject(MockStore);
    const dispatch = vi.spyOn(store, 'dispatch');
    const button = fixture.nativeElement.querySelector(
      '[data-cy="account-end-other-sessions"]',
    ) as HTMLButtonElement;
    return {
      fixture,
      component: fixture.componentInstance,
      accountService,
      confirmDialog,
      confirmOptions: () => confirmOptions,
      response,
      dispatch,
      button,
    };
  }

  it('asks for confirmation before it logs out other devices', async () => {
    const { button, accountService, confirmDialog, dispatch } = await render();

    button.click();

    expect(confirmDialog.open).toHaveBeenCalledTimes(1);
    expect(accountService.endOtherSessions).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('logs out other devices once confirmed and shows a success toast', async () => {
    const {
      fixture,
      button,
      accountService,
      confirmOptions,
      response,
      dispatch,
    } = await render();

    button.click();
    confirmOptions()?.accept?.();
    fixture.detectChanges();

    expect(accountService.endOtherSessions).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);

    response.next(null);
    response.complete();
    fixture.detectChanges();

    expect(dispatch).toHaveBeenCalledWith(
      toastNotification('OTHER_SESSIONS_ENDED'),
    );
    expect(button.disabled).toBe(false);
  });

  it('shows no success toast when the request fails', async () => {
    const { fixture, button, confirmOptions, response, dispatch } =
      await render();

    button.click();
    confirmOptions()?.accept?.();
    response.error(new Error('offline'));
    fixture.detectChanges();

    expect(dispatch).not.toHaveBeenCalled();
    expect(button.disabled).toBe(false);
  });
});
