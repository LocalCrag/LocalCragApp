import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoTestingModule,
} from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { config, of, Subject, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LoadingState } from '../../../enums/loading-state';
import { AppAlert } from '../../../models/app-alert';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { AppAlertsService } from '../../../services/crud/app-alerts.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { AppAlertsFormComponent } from './app-alerts-form.component';

describe('AppAlertsFormComponent', () => {
  let fixture: ComponentFixture<AppAlertsFormComponent>;
  let component: AppAlertsFormComponent;
  let createAlert: Mock;
  let updateAlert: Mock;

  function errorTexts(): string[] {
    const errors = fixture.nativeElement.querySelectorAll(
      'small.lc-error',
    ) as NodeListOf<HTMLElement>;
    return Array.from(errors).map((error) => error.textContent.trim());
  }

  beforeEach(async () => {
    createAlert = vi.fn(() => of(new AppAlert()));
    updateAlert = vi.fn(() => of(new AppAlert()));
    await TestBed.configureTestingModule({
      imports: [
        AppAlertsFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: {
            en: {
              'appAlerts.appAlertForm.endBeforeStart':
                'The end must be after the start.',
            },
          },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectInstanceName, value: 'Instance' }],
        }),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({}) } },
        },
        { provide: Router, useValue: { navigate: vi.fn() } },
        { provide: AppAlertsService, useValue: { createAlert, updateAlert } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AppAlertsFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.appAlertForm.patchValue({
      message: 'Maintenance',
      startsDate: new Date(2026, 4, 10),
      startsTime: '12:00',
      endsDate: new Date(2026, 4, 17),
      endsTime: '12:00',
    });
  });

  it('saves an alert that ends after it starts', () => {
    expect(component.appAlertForm.valid).toBe(true);

    component.saveAppAlert();

    expect(createAlert).toHaveBeenCalledTimes(1);
  });

  it.each([
    { endsDate: new Date(2026, 4, 9), endsTime: '12:00' },
    { endsDate: new Date(2026, 4, 10), endsTime: '11:59' },
    { endsDate: new Date(2026, 4, 10), endsTime: '12:00' },
  ])('rejects an alert that does not end after its start (%o)', (endsAt) => {
    component.appAlertForm.patchValue(endsAt);
    fixture.detectChanges();

    expect(component.appAlertForm.hasError('endBeforeStart')).toBe(true);
    expect(errorTexts()).toContain('The end must be after the start.');

    component.saveAppAlert();

    expect(createAlert).not.toHaveBeenCalled();
  });

  it('leaves an invalid time to the time validator', () => {
    component.appAlertForm.patchValue({ endsTime: '99:99' });

    expect(component.appAlertForm.hasError('endBeforeStart')).toBe(false);
    expect(component.appAlertForm.get('endsTime').hasError('invalidTime')).toBe(
      true,
    );
  });

  it('leaves the loading state when creating fails, so saving can be retried', () => {
    createAlert.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );

    component.saveAppAlert();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);

    component.saveAppAlert();

    expect(createAlert).toHaveBeenCalledTimes(2);
  });

  it('leaves the loading state when updating fails, so saving can be retried', () => {
    component.appAlert = Object.assign(new AppAlert(), { id: 'alert-id' });
    updateAlert.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );

    component.saveAppAlert();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);

    component.saveAppAlert();

    expect(updateAlert).toHaveBeenCalledTimes(2);
  });

  it('stops setting the browser title once it is destroyed', () => {
    const setTitle = vi.spyOn(TestBed.inject(Title), 'setTitle');
    const store = TestBed.inject(MockStore);

    fixture.destroy();
    store.overrideSelector(selectInstanceName, 'Renamed');
    store.refreshState();

    expect(setTitle).not.toHaveBeenCalled();
  });
});

describe('AppAlertsFormComponent rendered in edit mode', () => {
  let fixture: ComponentFixture<AppAlertsFormComponent>;
  let requests: Subject<AppAlert>[];
  let unhandledError: Mock;

  beforeEach(async () => {
    requests = [];
    // Where RxJS sends an error that no subscriber handles.
    unhandledError = vi.fn();
    config.onUnhandledError = unhandledError;
    // Only the states of the page are under test, not the form controls.
    TestBed.overrideComponent(AppAlertsFormComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [
        AppAlertsFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectInstanceName, value: 'Instance' }],
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ 'alert-id': 'x' }) },
          },
        },
        { provide: Router, useValue: { navigate: vi.fn() } },
        {
          provide: AppAlertsService,
          useValue: {
            getAlert: () => {
              const request = new Subject<AppAlert>();
              requests.push(request);
              return request;
            },
          },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(AppAlertsFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      form: !!element.querySelector('form'),
      error: !!element.querySelector('[data-cy="load-error"]'),
    };
  }

  it('offers to try again when the alert to edit cannot be loaded', async () => {
    expect(shown()).toEqual({ form: true, error: false });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ form: false, error: true });
    // The failure is still reported.
    await vi.waitFor(() => expect(unhandledError).toHaveBeenCalledTimes(1));

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ form: true, error: false });

    requests[1].next(
      Object.assign(new AppAlert(), {
        id: 'x',
        message: 'M',
        startsAt: new Date(),
        endsAt: new Date(),
      }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ form: true, error: false });
    expect(fixture.componentInstance.appAlertForm.enabled).toBe(true);
    expect(fixture.componentInstance.loadingState()).toBe(LoadingState.DEFAULT);
  });

  it('offers to try again after the session ended, without reporting an error', async () => {
    requests[0].error(new HttpErrorResponse({ status: 401 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ form: false, error: true });
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve));
    expect(unhandledError).not.toHaveBeenCalled();
  });

  it('opens the not-found page when the alert does not exist', async () => {
    requests[0].error(new HttpErrorResponse({ status: 404 }));
    await fixture.whenStable();

    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([
      '/not-found',
    ]);
    expect(shown()).toEqual({ form: true, error: false });
  });
});
