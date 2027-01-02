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
import { Crag } from '../../../models/crag';
import { Sector } from '../../../models/sector';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { ClosureStateService } from '../../../services/crud/closure-state.service';
import { CragsService } from '../../../services/crud/crags.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { UploadService } from '../../../services/crud/upload.service';
import { SectorFormComponent } from './sector-form.component';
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

describe('SectorFormComponent', () => {
  let fixture: ComponentFixture<SectorFormComponent>;
  let component: SectorFormComponent;
  let service: { getSector: Mock; createSector: Mock; updateSector: Mock };
  let navigate: Mock;
  let dispatch: Mock;

  async function render(slug?: string) {
    const existing = Object.assign(new Sector(), {
      id: 'sector-id',
      slug: 'the-sector',
      name: 'The sector',
      mapMarkers: [],
      closureSchedules: [],
    });
    service = {
      getSector: vi.fn(() => of(existing)),
      createSector: vi.fn((item: Sector) => of(item)),
      updateSector: vi.fn((item: Sector) => of(item)),
    };
    // The save logic is under test, not the editors, maps and uploads of the template.
    TestBed.overrideComponent(SectorFormComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        SectorFormComponent,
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
                ...(slug ? { 'sector-slug': slug } : {}),
              }),
            },
          },
        },
        { provide: SectorsService, useValue: service },
        {
          provide: CragsService,
          useValue: {
            getCrag: () => of(Object.assign(new Crag(), { secret: false })),
          },
        },
        {
          provide: ClosureStateService,
          useValue: { getCragClosureState: () => of(null) },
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
    fixture = TestBed.createComponent(SectorFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('leaves the loading state when the update fails, so the form can be saved again', async () => {
    await render('the-sector');
    service.updateSector.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );
    component.saveCrag();
    expect(service.updateSector).toHaveBeenCalledTimes(1);
    expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveCrag();
    expect(service.updateSector).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledWith(toastNotification('SECTOR_UPDATED'));
    expect(navigate).toHaveBeenCalledWith(['/topo', 'crag', 'the-sector']);
  });

  it('leaves the loading state when creating fails, so the form can be saved again', async () => {
    await render();
    component.sectorForm.patchValue({ name: 'New sector' });
    service.createSector.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );
    component.saveCrag();
    expect(service.createSector).toHaveBeenCalledTimes(1);
    expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveCrag();
    expect(service.createSector).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledWith(toastNotification('SECTOR_CREATED'));
    expect(navigate).toHaveBeenCalledWith(['/topo', 'crag', 'sectors']);
  });

  it('stops setting the browser title of a new sector after the form is closed', async () => {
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

describe('SectorFormComponent rendered in create mode', () => {
  let fixture: ComponentFixture<SectorFormComponent>;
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
        SectorFormComponent,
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
              paramMap: convertToParamMap({ 'crag-slug': 'crag' }),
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
        { provide: SectorsService, useValue: {} },
        { provide: CragsService, useValue: { getCrag: () => request() } },
        {
          provide: ClosureStateService,
          useValue: { getCragClosureState: () => of(null) },
        },
      ],
    })
      // The children are not under test.
      .overrideComponent(SectorFormComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(SectorFormComponent);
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

  it('offers to try again when the parent crag cannot be loaded', async () => {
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

    requests[1].next(Object.assign(new Crag(), { secret: false }));
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
  });
});

describe('SectorFormComponent rendered in edit mode', () => {
  let fixture: ComponentFixture<SectorFormComponent>;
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
        SectorFormComponent,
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
                'sector-slug': 'the-sector',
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
        { provide: SectorsService, useValue: { getSector: () => request() } },
        {
          provide: CragsService,
          useValue: {
            getCrag: () => of(Object.assign(new Crag(), { secret: false })),
          },
        },
        {
          provide: ClosureStateService,
          useValue: { getCragClosureState: () => of(null) },
        },
      ],
    })
      // The children are not under test.
      .overrideComponent(SectorFormComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(SectorFormComponent);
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

  it('offers to try again when the sector to edit cannot be loaded', async () => {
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
      Object.assign(new Sector(), {
        id: 'sector-id',
        slug: 'the-sector',
        name: 'The sector',
        mapMarkers: [],
        closureSchedules: [],
      }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
    expect(fixture.componentInstance.sectorForm.get('name').value).toBe(
      'The sector',
    );
  });
});
