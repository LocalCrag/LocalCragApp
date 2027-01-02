import { Title } from '@angular/platform-browser';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import {
  TranslocoTestingModule,
  TranslocoDirective,
  TranslocoPipe,
} from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of, throwError, config, Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { Area } from '../../../models/area';
import { Sector } from '../../../models/sector';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { AreasService } from '../../../services/crud/areas.service';
import { ClosureStateService } from '../../../services/crud/closure-state.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { UploadService } from '../../../services/crud/upload.service';
import { AreaFormComponent } from './area-form.component';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

vi.mock('maplibre-gl', async () => {
  const mock =
    await import('../../shared/forms/controls/coordinates/gps-picker-maplibre.mock');
  return {
    Map: mock.FakeMap,
    Marker: mock.FakeMarker,
    Popup: mock.FakePopup,
  };
});

describe('AreaFormComponent', () => {
  let fixture: ComponentFixture<AreaFormComponent>;
  let component: AreaFormComponent;
  let service: { getArea: Mock; createArea: Mock; updateArea: Mock };
  let navigate: Mock;
  let dispatch: Mock;

  async function render(slug?: string) {
    const existing = Object.assign(new Area(), {
      id: 'area-id',
      slug: 'the-area',
      name: 'The area',
      mapMarkers: [],
      closureSchedules: [],
    });
    service = {
      getArea: vi.fn(() => of(existing)),
      createArea: vi.fn((item: Area) => of(item)),
      updateArea: vi.fn((item: Area) => of(item)),
    };
    // The save logic is under test, not the editors, maps and uploads of the template.
    TestBed.overrideComponent(AreaFormComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        AreaFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({
                'crag-slug': 'crag',
                'sector-slug': 'sector',
                ...(slug ? { 'area-slug': slug } : {}),
              }),
            },
          },
        },
        { provide: AreasService, useValue: service },
        {
          provide: SectorsService,
          useValue: {
            getSector: () => of(Object.assign(new Sector(), { secret: false })),
          },
        },
        {
          provide: ClosureStateService,
          useValue: { getSectorClosureState: () => of(null) },
        },
        {
          provide: UploadService,
          useValue: { saveFileFocusIfChanged: () => of(null) },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true) as Mock;
    dispatch = vi.spyOn(TestBed.inject(MockStore), 'dispatch') as Mock;
    fixture = TestBed.createComponent(AreaFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('leaves the loading state when the update fails, so the form can be saved again', async () => {
    await render('the-area');
    service.updateArea.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );
    component.saveArea();
    expect(service.updateArea).toHaveBeenCalledTimes(1);
    expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveArea();
    expect(service.updateArea).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledWith(toastNotification('AREA_UPDATED'));
    expect(navigate).toHaveBeenCalledWith([
      '/topo',
      'crag',
      'sector',
      'the-area',
    ]);
  });

  it('leaves the loading state when creating fails, so the form can be saved again', async () => {
    await render();
    component.areaForm.patchValue({ name: 'New area' });
    service.createArea.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );
    component.saveArea();
    expect(service.createArea).toHaveBeenCalledTimes(1);
    expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveArea();
    expect(service.createArea).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledWith(toastNotification('AREA_CREATED'));
    expect(navigate).toHaveBeenCalledWith(['/topo', 'crag', 'sector', 'areas']);
  });

  it('stops setting the browser title of a new area after the form is closed', async () => {
    await render();
    const setTitle = vi.spyOn(TestBed.inject(Title), 'setTitle');
    fixture.destroy();

    TestBed.inject(MockStore).setState({
      instanceSettings: {
        ...initialInstanceSettingsState,
        instanceName: 'Renamed',
      },
    });

    expect(setTitle).not.toHaveBeenCalled();
  });
});

describe('AreaFormComponent rendered in create mode', () => {
  let fixture: ComponentFixture<AreaFormComponent>;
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
        AreaFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({
                'crag-slug': 'crag',
                'sector-slug': 'sector',
              }),
            },
          },
        },
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        {
          provide: UploadService,
          useValue: { saveFileFocusIfChanged: () => of(null) },
        },
        { provide: AreasService, useValue: {} },
        { provide: SectorsService, useValue: { getSector: () => request() } },
        {
          provide: ClosureStateService,
          useValue: { getSectorClosureState: () => of(null) },
        },
      ],
    })
      // The children are not under test.
      .overrideComponent(AreaFormComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(AreaFormComponent);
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
      skeleton: !!element().querySelector('lc-form-skeleton'),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('form'),
    };
  }

  it('offers to try again when the parent sector cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    // The failure is still passed on to the global error handler.
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).toHaveBeenCalledTimes(1);
    expect(shown()).toEqual({ skeleton: false, error: true, content: false });

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

    requests[1].next(Object.assign(new Sector(), { secret: false }));
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
  });
});

describe('AreaFormComponent rendered in edit mode', () => {
  let fixture: ComponentFixture<AreaFormComponent>;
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
        AreaFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({
                'crag-slug': 'crag',
                'sector-slug': 'sector',
                'area-slug': 'the-area',
              }),
            },
          },
        },
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        {
          provide: UploadService,
          useValue: { saveFileFocusIfChanged: () => of(null) },
        },
        { provide: AreasService, useValue: { getArea: () => request() } },
        {
          provide: SectorsService,
          useValue: {
            getSector: () => of(Object.assign(new Sector(), { secret: false })),
          },
        },
        {
          provide: ClosureStateService,
          useValue: { getSectorClosureState: () => of(null) },
        },
      ],
    })
      // The children are not under test.
      .overrideComponent(AreaFormComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(AreaFormComponent);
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
      skeleton: !!element().querySelector('lc-form-skeleton'),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('form'),
    };
  }

  it('offers to try again when the area to edit cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: true, error: false, content: true });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    // The failure is still passed on to the global error handler.
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).toHaveBeenCalledTimes(1);
    expect(shown()).toEqual({ skeleton: false, error: true, content: false });

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: true, error: false, content: true });

    requests[1].next(
      Object.assign(new Area(), {
        id: 'area-id',
        slug: 'the-area',
        name: 'The area',
        mapMarkers: [],
        closureSchedules: [],
      }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
    expect(fixture.componentInstance.areaForm.get('name').value).toBe(
      'The area',
    );
  });
});
