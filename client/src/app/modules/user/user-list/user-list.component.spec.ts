import { HttpErrorResponse } from '@angular/common/http';
import { NO_ERRORS_SCHEMA, Pipe, PipeTransform } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoDirective, TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { Subject } from 'rxjs';
import { User } from '../../../models/user';
import {
  selectCurrentUser,
  selectIsAdmin,
} from '../../../ngrx/selectors/auth.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { UsersService } from '../../../services/crud/users.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { UserListComponent } from './user-list.component';

@Pipe({ name: 'date' })
class DateStubPipe implements PipeTransform {
  transform(): string {
    return '';
  }
}

describe('UserListComponent', () => {
  let fixture: ComponentFixture<UserListComponent>;
  let requests: Subject<{ items: User[]; total: number }>[];

  beforeEach(async () => {
    requests = [];
    // Only the states of the list are under test, not its table and filters.
    TestBed.overrideComponent(UserListComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective, DateStubPipe],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [
        UserListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            { selector: selectCurrentUser, value: null },
            { selector: selectIsAdmin, value: true },
          ],
        }),
        {
          provide: UsersService,
          useValue: {
            getUserPage: () => {
              const request = new Subject<{ items: User[]; total: number }>();
              requests.push(request);
              return request;
            },
          },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        { provide: HlmDialogService, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(UserListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: !!element.querySelector('lc-user-list-skeleton'),
      error: !!element.querySelector('[data-cy="load-error"]'),
      empty: !!element.querySelector('[hlmAlert]:not([variant])'),
      table: !!element.querySelector('.user-list-table'),
    };
  }

  it('offers to try again when the users cannot be loaded', async () => {
    const loading = {
      skeleton: true,
      error: false,
      empty: false,
      table: false,
    };
    expect(shown()).toEqual(loading);

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: true,
      empty: false,
      table: false,
    });

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual(loading);

    requests[1].next({
      items: [Object.assign(new User(), { id: 'u1', firstname: 'Anna' })],
      total: 1,
    });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: false,
      table: true,
    });
  });

  it('says that there are no users only after an empty page was loaded', async () => {
    requests[0].next({ items: [], total: 0 });
    requests[0].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: true,
      table: false,
    });
  });
});
