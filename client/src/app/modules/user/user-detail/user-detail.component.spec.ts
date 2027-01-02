import { HttpErrorResponse } from '@angular/common/http';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { BehaviorSubject, config, of, Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { User } from '../../../models/user';
import {
  selectAuthResolved,
  selectCurrentUser,
} from '../../../ngrx/selectors/auth.selectors';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { UsersService } from '../../../services/crud/users.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { UserDetailComponent } from './user-detail.component';

describe('UserDetailComponent', () => {
  let fixture: ComponentFixture<UserDetailComponent>;
  let paramMap: BehaviorSubject<ParamMap>;
  let renderedLanguage$: Subject<boolean>;
  let setTabs: Mock;

  beforeEach(async () => {
    paramMap = new BehaviorSubject(convertToParamMap({ 'user-slug': 'anna' }));
    renderedLanguage$ = new Subject<boolean>();
    setTabs = vi.fn();
    // The tabs handed to the page title are under test, not the template.
    TestBed.overrideComponent(UserDetailComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        UserDetailComponent,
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
          ],
        }),
        { provide: ActivatedRoute, useValue: { paramMap } },
        { provide: Router, useValue: { navigate: vi.fn() } },
        {
          provide: UsersService,
          useValue: {
            getUser: (slug: string) =>
              of(Object.assign(new User(), { slug, firstname: slug })),
          },
        },
        { provide: LanguageService, useValue: { renderedLanguage$ } },
        {
          provide: PageTitleService,
          useValue: { setTitle: vi.fn(), setTabs },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(UserDetailComponent);
    fixture.detectChanges();
  });

  it('builds the tabs once per language change after another user was opened', () => {
    paramMap.next(convertToParamMap({ 'user-slug': 'ben' }));
    setTabs.mockClear();

    renderedLanguage$.next(true);

    expect(setTabs).toHaveBeenCalledTimes(1);
    expect(setTabs.mock.lastCall[0][0].routerLink).toBe('/users/ben/ascents');
  });

  it('stops building the tabs once it is destroyed', () => {
    setTabs.mockClear();

    fixture.destroy();
    renderedLanguage$.next(true);

    expect(setTabs).not.toHaveBeenCalled();
  });
});

describe('UserDetailComponent rendered', () => {
  let fixture: ComponentFixture<UserDetailComponent>;
  let requests: Subject<User>[];
  let unhandledError: Mock;
  let setTabs: Mock;

  beforeEach(async () => {
    requests = [];
    setTabs = vi.fn();
    // Where RxJS sends an error that no subscriber handles.
    unhandledError = vi.fn();
    config.onUnhandledError = unhandledError;
    // The tabs in the outlet have their own tests.
    TestBed.overrideComponent(UserDetailComponent, {
      set: { imports: [LoadErrorComponent], schemas: [NO_ERRORS_SCHEMA] },
    });
    await TestBed.configureTestingModule({
      imports: [
        UserDetailComponent,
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
          ],
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: new BehaviorSubject(
              convertToParamMap({ 'user-slug': 'anna' }),
            ),
          },
        },
        { provide: Router, useValue: { navigate: vi.fn() } },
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
        {
          provide: LanguageService,
          useValue: { renderedLanguage$: new Subject<boolean>() },
        },
        {
          provide: PageTitleService,
          useValue: { setTitle: vi.fn(), setTabs },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(UserDetailComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      error: !!element.querySelector('[data-cy="load-error"]'),
      outlet: !!element.querySelector('router-outlet'),
    };
  }

  it('offers to try again when the user cannot be loaded', async () => {
    expect(shown()).toEqual({ error: false, outlet: true });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ error: true, outlet: false });
    // The failure is still reported.
    await vi.waitFor(() => expect(unhandledError).toHaveBeenCalledTimes(1));

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ error: false, outlet: true });

    requests[1].next(
      Object.assign(new User(), { slug: 'anna', firstname: 'Anna' }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ error: false, outlet: true });
    expect(setTabs).toHaveBeenCalled();
  });
});
