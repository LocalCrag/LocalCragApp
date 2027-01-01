import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { BehaviorSubject, of, Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { User } from '../../../models/user';
import {
  selectAuthResolved,
  selectCurrentUser,
} from '../../../ngrx/selectors/auth.selectors';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { UsersService } from '../../../services/crud/users.service';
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
