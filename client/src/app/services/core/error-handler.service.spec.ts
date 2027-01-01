import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { ErrorHandlerService } from './error-handler.service';
import { toastNotification } from '../../ngrx/actions/notifications.actions';
import { unauthorizedResponse } from '../../ngrx/actions/auth.actions';

describe('ErrorHandlerService', () => {
  let service: ErrorHandlerService;
  let store: MockStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideMockStore(), ErrorHandlerService],
    });
    service = TestBed.inject(ErrorHandlerService);
    store = TestBed.inject(MockStore);
    vi.spyOn(store, 'dispatch');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    [400, 'UPLOAD_QUOTA_EXCEEDED'],
    [400, 'TOO_MANY_FILES_IN_UPLOAD'],
    [400, 'VIDEO_PROCESSING_FAILED'],
    [429, 'UPLOAD_RATE_LIMITED'],
  ] as const)(
    'shows a toast for an upload refused with %s %s',
    (status, message) => {
      service.handleHttpError(
        new HttpErrorResponse({ status, error: { message } }),
      );

      expect(store.dispatch).toHaveBeenCalledWith(toastNotification(message));
    },
  );

  it('reports a 401 UNAUTHORIZED response to the auth state', () => {
    service.handleUnauthorized(
      new HttpErrorResponse({
        status: 401,
        error: { message: 'UNAUTHORIZED' },
      }),
    );

    expect(store.dispatch).toHaveBeenCalledWith(unauthorizedResponse());
  });

  it.each([
    [401, 'OLD_PASSWORD_INCORRECT'],
    [401, 'WRONG_CREDENTIALS'],
    [403, 'UNAUTHORIZED'],
  ] as const)('does not question the session for %s %s', (status, message) => {
    service.handleUnauthorized(
      new HttpErrorResponse({ status, error: { message } }),
    );

    expect(store.dispatch).not.toHaveBeenCalled();
  });
});
