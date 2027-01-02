import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoTestingModule,
} from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { LoadingState } from '../../../enums/loading-state';
import { AppAlert } from '../../../models/app-alert';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { AppAlertsService } from '../../../services/crud/app-alerts.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { AppAlertsListComponent } from './app-alerts-list.component';

describe('AppAlertsListComponent', () => {
  let fixture: ComponentFixture<AppAlertsListComponent>;
  let component: AppAlertsListComponent;

  async function render(items: Observable<AppAlert[]>) {
    // The loading logic is under test, not the rows of the template.
    TestBed.overrideComponent(AppAlertsListComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        AppAlertsListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            { selector: selectIsMobile, value: false },
            { selector: selectInstanceName, value: 'Instance' },
          ],
        }),
        { provide: AppAlertsService, useValue: { getAllAlerts: () => items } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AppAlertsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('shows the loaded alerts', async () => {
    const item = new AppAlert();

    await render(of([item]));

    expect(component.alerts()).toEqual([item]);
    expect(component.loading()).toBe(LoadingState.DEFAULT);
  });

  it('leaves the loading state when the alerts cannot be loaded', async () => {
    await render(throwError(() => new HttpErrorResponse({ status: 500 })));

    expect(component.loading()).toBe(LoadingState.DEFAULT);
  });

  it('stops setting the browser title once it is destroyed', async () => {
    await render(of([]));
    const setTitle = vi.spyOn(TestBed.inject(Title), 'setTitle');
    const store = TestBed.inject(MockStore);

    fixture.destroy();
    store.overrideSelector(selectInstanceName, 'Renamed');
    store.refreshState();

    expect(setTitle).not.toHaveBeenCalled();
  });
});

describe('AppAlertsListComponent rendered', () => {
  let fixture: ComponentFixture<AppAlertsListComponent>;
  let requests: Subject<AppAlert[]>[];

  beforeEach(async () => {
    requests = [];
    // Only the states of the list are under test, not its controls and rows.
    TestBed.overrideComponent(AppAlertsListComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [
        AppAlertsListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            { selector: selectIsMobile, value: false },
            { selector: selectInstanceName, value: 'Instance' },
          ],
        }),
        {
          provide: AppAlertsService,
          useValue: {
            getAllAlerts: () => {
              const request = new Subject<AppAlert[]>();
              requests.push(request);
              return request;
            },
          },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(AppAlertsListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: element.querySelectorAll('lc-list-skeleton').length,
      error: element.querySelectorAll('[data-cy="load-error"]').length,
      empty: element.querySelectorAll('[hlmAlert]:not([variant])').length,
      rows: element.querySelectorAll('.col-span-12').length,
    };
  }

  it('offers to try again when the alerts cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: 1, error: 0, empty: 0, rows: 0 });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: 0, error: 1, empty: 0, rows: 0 });

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: 1, error: 0, empty: 0, rows: 0 });

    requests[1].next([Object.assign(new AppAlert(), { id: 'a1' })]);
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: 0, error: 0, empty: 0, rows: 1 });
  });

  it('says that there are no alerts only after an empty list was loaded', async () => {
    requests[0].next([]);
    requests[0].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: 0, error: 0, empty: 1, rows: 0 });
  });
});
