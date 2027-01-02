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
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { LanguageService } from '../../../services/core/language.service';
import { CragsService } from '../../../services/crud/crags.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { UploadService } from '../../../services/crud/upload.service';
import { CragFormComponent } from './crag-form.component';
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

describe('CragFormComponent', () => {
  let fixture: ComponentFixture<CragFormComponent>;
  let component: CragFormComponent;
  let service: { getCrag: Mock; createCrag: Mock; updateCrag: Mock };
  let navigate: Mock;
  let dispatch: Mock;

  async function render(slug?: string) {
    const existing = Object.assign(new Crag(), {
      id: 'crag-id',
      slug: 'the-crag',
      name: 'The crag',
      mapMarkers: [],
      closureSchedules: [],
    });
    service = {
      getCrag: vi.fn(() => of(existing)),
      createCrag: vi.fn((item: Crag) => of(item)),
      updateCrag: vi.fn((item: Crag) => of(item)),
    };
    // The save logic is under test, not the editors, maps and uploads of the template.
    TestBed.overrideComponent(CragFormComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        CragFormComponent,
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
                ...(slug ? { 'crag-slug': slug } : {}),
              }),
            },
          },
        },
        { provide: CragsService, useValue: service },
        {
          provide: LanguageService,
          useValue: { renderedLanguage$: of('en'), calculatedLanguage: 'en' },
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
    fixture = TestBed.createComponent(CragFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('leaves the loading state when the update fails, so the form can be saved again', async () => {
    await render('the-crag');
    service.updateCrag.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );
    component.saveCrag();
    expect(service.updateCrag).toHaveBeenCalledTimes(1);
    expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveCrag();
    expect(service.updateCrag).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledWith(toastNotification('CRAG_UPDATED'));
    expect(navigate).toHaveBeenCalledWith(['/topo', 'the-crag']);
  });

  it('leaves the loading state when creating fails, so the form can be saved again', async () => {
    await render();
    component.cragForm.patchValue({ name: 'New crag' });
    service.createCrag.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );
    component.saveCrag();
    expect(service.createCrag).toHaveBeenCalledTimes(1);
    expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveCrag();
    expect(service.createCrag).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledWith(toastNotification('CRAG_CREATED'));
    expect(navigate).toHaveBeenCalledWith(['/topo/crags']);
  });

  it('stops setting the browser title of a new crag after the form is closed', async () => {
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

describe('CragFormComponent rendered', () => {
  let fixture: ComponentFixture<CragFormComponent>;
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
        CragFormComponent,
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
              paramMap: convertToParamMap({ 'crag-slug': 'the-crag' }),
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
        { provide: CragsService, useValue: { getCrag: () => request() } },
        {
          provide: LanguageService,
          useValue: { renderedLanguage$: of('en'), calculatedLanguage: 'en' },
        },
      ],
    })
      // The children are not under test.
      .overrideComponent(CragFormComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(CragFormComponent);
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
      skeleton: !!element().querySelector('[hlmSkeleton]'),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('form'),
    };
  }

  it('offers to try again when the crag to edit cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: false, error: false, content: true });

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
    expect(shown()).toEqual({ skeleton: false, error: false, content: true });

    requests[1].next(
      Object.assign(new Crag(), {
        id: 'crag-id',
        slug: 'the-crag',
        name: 'The crag',
        mapMarkers: [],
        closureSchedules: [],
      }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
    expect(fixture.componentInstance.cragForm.enabled).toBe(true);
    expect(fixture.componentInstance.cragForm.get('name').value).toBe(
      'The crag',
    );
  });
});
