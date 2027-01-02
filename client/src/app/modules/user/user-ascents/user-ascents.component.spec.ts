import { HttpErrorResponse } from '@angular/common/http';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { config, of, Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { User } from '../../../models/user';
import {
  selectAuthResolved,
  selectCurrentUser,
} from '../../../ngrx/selectors/auth.selectors';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { UsersService } from '../../../services/crud/users.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { UserAscentsComponent } from './user-ascents.component';

describe('UserAscentsComponent', () => {
  let fixture: ComponentFixture<UserAscentsComponent>;
  let requests: Subject<User>[];
  let navigate: Mock;
  let unhandledError: Mock;

  beforeEach(async () => {
    requests = [];
    navigate = vi.fn();
    // Where RxJS sends an error that no subscriber handles.
    unhandledError = vi.fn();
    config.onUnhandledError = unhandledError;
    const paramMap = convertToParamMap({ 'user-slug': 'anna' });
    // The list has its own tests; only what the tab shows around it is
    // under test.
    TestBed.overrideComponent(UserAscentsComponent, {
      set: { imports: [LoadErrorComponent], schemas: [NO_ERRORS_SCHEMA] },
    });
    await TestBed.configureTestingModule({
      imports: [
        UserAscentsComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            { selector: selectAuthResolved, value: true },
            { selector: selectCurrentUser, value: null },
            { selector: selectInstanceName, value: 'Instance' },
          ],
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              parent: { paramMap: of(paramMap), snapshot: { paramMap } },
            },
          },
        },
        { provide: Router, useValue: { navigate } },
        {
          provide: UsersService,
          useValue: {
            getUser: () => {
              const request = new Subject<User>();
              requests.push(request);
              return request;
            },
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(UserAscentsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: !!element.querySelector('lc-ascent-list-skeleton'),
      error: !!element.querySelector('[data-cy="load-error"]'),
      list: !!element.querySelector('lc-ascent-list'),
    };
  }

  it('offers to try again when the user cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: true, error: false, list: false });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: true, list: false });
    expect(navigate).not.toHaveBeenCalled();
    // The failure is still reported.
    await vi.waitFor(() => expect(unhandledError).toHaveBeenCalledTimes(1));

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: true, error: false, list: false });

    requests[1].next(
      Object.assign(new User(), { id: 'u1', slug: 'anna', firstname: 'Anna' }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, list: true });
  });

  it('opens the not-found page when the user does not exist', async () => {
    requests[0].error(new HttpErrorResponse({ status: 404 }));
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledWith(['/not-found']);
    expect(shown().error).toBe(false);
  });
});
