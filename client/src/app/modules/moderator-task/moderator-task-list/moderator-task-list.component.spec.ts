import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule, TranslocoDirective } from '@jsverse/transloco';
import { config, Subject, of } from 'rxjs';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { provideMockStore } from '@ngrx/store/testing';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { DatePipe } from '../../shared/pipes/date.pipe';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { ObjectType } from '../../../models/object';
import { Region } from '../../../models/region';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { ModeratorTasksService } from '../../../services/crud/moderator-tasks.service';
import { UsersService } from '../../../services/crud/users.service';
import { RegionService } from '../../../services/crud/region.service';
import { ModeratorTaskListComponent } from './moderator-task-list.component';
import type { Mock } from 'vitest';

describe('ModeratorTaskListComponent rendered without its filter data', () => {
  let fixture: ComponentFixture<ModeratorTaskListComponent>;
  let requests: Subject<unknown>[];
  let onUnhandledError: Mock;

  /** A request that the test answers later. */
  function request(): Subject<unknown> {
    const subject = new Subject<unknown>();
    requests.push(subject);
    return subject;
  }

  beforeEach(async () => {
    requests = [];
    onUnhandledError = vi.fn();
    config.onUnhandledError = onUnhandledError;
    await TestBed.configureTestingModule({
      imports: [
        ModeratorTaskListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          selectors: [{ selector: selectCurrentUser, value: null }],
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ scopeType: ObjectType.Region }),
            parent: {
              parent: { snapshot: { paramMap: convertToParamMap({}) } },
            },
          },
        },
        { provide: ConfirmDialogService, useValue: { open: vi.fn() } },
        {
          provide: ModeratorTasksService,
          useValue: { getTasks: () => of({ items: [], hasNext: false }) },
        },
        { provide: UsersService, useValue: { getModerators: () => request() } },
        {
          provide: RegionService,
          useValue: {
            getRegion: () => of(Object.assign(new Region(), { id: 'region' })),
          },
        },
      ],
    })
      // The children are not under test.
      .overrideComponent(ModeratorTaskListComponent, {
        set: {
          imports: [
            LoadErrorComponent,
            TranslocoDirective,
            SanitizeHtmlPipe,
            DatePipe,
          ],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(ModeratorTaskListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function shown() {
    return {
      skeleton: !!element().querySelector('lc-moderator-task-list-skeleton'),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('.task-list-section article'),
      empty: Array.from(element().querySelectorAll('[hlmAlert]')).some(
        (alert) => !alert.closest('[data-cy="load-error"]'),
      ),
    };
  }

  it('offers to try again, and does not claim an empty list, when the moderators cannot be loaded', async () => {
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(shown()).toEqual({
      skeleton: false,
      error: true,
      content: false,
      empty: false,
    });
    // No "load more" trigger: it would ask for the page again on its own.
    expect(element().querySelector('[lcInfiniteScroll]')).toBeNull();
    expect(requests.length).toBe(1);

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[1].next([]);
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      content: false,
      empty: true,
    });
  });
});

describe('ModeratorTaskListComponent rendered without its first page', () => {
  let fixture: ComponentFixture<ModeratorTaskListComponent>;
  let requests: Subject<unknown>[];
  let onUnhandledError: Mock;

  /** A request that the test answers later. */
  function request(): Subject<unknown> {
    const subject = new Subject<unknown>();
    requests.push(subject);
    return subject;
  }

  beforeEach(async () => {
    requests = [];
    onUnhandledError = vi.fn();
    config.onUnhandledError = onUnhandledError;
    await TestBed.configureTestingModule({
      imports: [
        ModeratorTaskListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          selectors: [{ selector: selectCurrentUser, value: null }],
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ scopeType: ObjectType.Region }),
            parent: {
              parent: { snapshot: { paramMap: convertToParamMap({}) } },
            },
          },
        },
        { provide: ConfirmDialogService, useValue: { open: vi.fn() } },
        {
          provide: ModeratorTasksService,
          useValue: { getTasks: () => request() },
        },
        { provide: UsersService, useValue: { getModerators: () => of([]) } },
        {
          provide: RegionService,
          useValue: {
            getRegion: () => of(Object.assign(new Region(), { id: 'region' })),
          },
        },
      ],
    })
      // The children are not under test.
      .overrideComponent(ModeratorTaskListComponent, {
        set: {
          imports: [
            LoadErrorComponent,
            TranslocoDirective,
            SanitizeHtmlPipe,
            DatePipe,
          ],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(ModeratorTaskListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function shown() {
    return {
      skeleton: !!element().querySelector('lc-moderator-task-list-skeleton'),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('.task-list-section article'),
      empty: Array.from(element().querySelectorAll('[hlmAlert]')).some(
        (alert) => !alert.closest('[data-cy="load-error"]'),
      ),
    };
  }

  it('offers to try again, and does not claim an empty list, when the first page cannot be loaded', async () => {
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(shown()).toEqual({
      skeleton: false,
      error: true,
      content: false,
      empty: false,
    });
    // No "load more" trigger: it would ask for the page again on its own.
    expect(element().querySelector('[lcInfiniteScroll]')).toBeNull();
    expect(requests.length).toBe(1);

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[1].next({ items: [], hasNext: false });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      content: false,
      empty: true,
    });
  });
});
