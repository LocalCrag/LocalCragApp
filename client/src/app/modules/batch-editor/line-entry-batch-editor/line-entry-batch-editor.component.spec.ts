import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { config, of, throwError } from 'rxjs';
import { vi } from 'vitest';
import type { Mock } from 'vitest';
import { initialDeviceState } from '../../../ngrx/reducers/device.reducers';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { Scale } from '../../../models/scale';
import { LineType } from '../../../enums/line-type';
import { LoadingState } from '../../../enums/loading-state';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { BatchEditorService } from '../../../services/crud/batch-editor.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { LineEntryBatchEditorComponent } from './line-entry-batch-editor.component';

describe('LineEntryBatchEditorComponent', () => {
  let component: LineEntryBatchEditorComponent;
  let batchCreateLines: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // The date picker yields local midnight. East of UTC that instant is still the previous day in UTC.
    vi.stubEnv('TZ', 'Europe/Berlin');
    batchCreateLines = vi.fn().mockReturnValue(of({ topoImages: [] }));
    TestBed.configureTestingModule({
      providers: [
        provideMockStore(),
        { provide: ActivatedRoute, useValue: {} },
        { provide: Router, useValue: {} },
        { provide: TranslocoService, useValue: {} },
        { provide: ScalesService, useValue: {} },
        { provide: LanguageService, useValue: {} },
        { provide: PageTitleService, useValue: {} },
        { provide: BatchEditorService, useValue: { batchCreateLines } },
      ],
    }).overrideComponent(LineEntryBatchEditorComponent, {
      set: { template: '', imports: [] },
    });
    component = TestBed.createComponent(
      LineEntryBatchEditorComponent,
    ).componentInstance;
  });

  afterEach(() => vi.unstubAllEnvs());

  function fillForm(pickedDate: Date) {
    const fb = TestBed.inject(FormBuilder);
    component.topoImageBatchUploadForm = fb.group({
      images: [[{ id: 'image-1' }]],
      lines: fb.group({
        lines: fb.array([fb.control({ name: 'Line 1' })]),
        type: [LineType.BOULDER],
        scale: ['FB'],
        faDate: [pickedDate],
      }),
      selectedTopoImage: [null],
    });
  }

  it('sends the picked calendar day as set date in gym mode', () => {
    (component as unknown as { gymMode: boolean }).gymMode = true;
    fillForm(new Date(2026, 4, 10));

    component.saveLinesAndTopoImages();

    const payload = batchCreateLines.mock.calls[0][0];
    expect(payload.setDate).toBe('2026-05-10');
    expect(payload.faDate).toBeNull();
  });

  it('sends the picked calendar day as first ascent date outside gym mode', () => {
    fillForm(new Date(2026, 4, 10));

    component.saveLinesAndTopoImages();

    const payload = batchCreateLines.mock.calls[0][0];
    expect(payload.faDate).toBe('2026-05-10');
    expect(payload.setDate).toBeNull();
  });

  it('lets the user save again after saving failed', () => {
    batchCreateLines.mockReturnValue(throwError(() => new Error('500')));
    fillForm(new Date(2026, 4, 10));

    component.saveLinesAndTopoImages();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);
  });
});

describe('LineEntryBatchEditorComponent rendered', () => {
  let fixture: ComponentFixture<LineEntryBatchEditorComponent>;
  let getScales: Mock;
  let onUnhandledError: Mock;

  const scales = () => [
    {
      name: 'FB',
      lineType: LineType.BOULDER,
      isDefault: true,
      grades: [{ name: '6A', value: 10 }],
    } as Scale,
  ];

  beforeEach(() => {
    // What RxJS reports here is what reaches the global error handler.
    onUnhandledError = vi.fn();
    config.onUnhandledError = onUnhandledError;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    config.onUnhandledError = null;
    vi.unstubAllGlobals();
  });

  async function render(status: number) {
    getScales = vi.fn(() =>
      throwError(() => new HttpErrorResponse({ status })),
    );
    await TestBed.configureTestingModule({
      imports: [
        LineEntryBatchEditorComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          initialState: {
            auth: { authResolved: true, user: null },
            device: initialDeviceState,
            instanceSettings: initialInstanceSettingsState,
          },
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({
                'crag-slug': 'crag',
                'sector-slug': 'sector',
                'area-slug': 'area',
              }),
            },
          },
        },
        {
          provide: ScalesService,
          useValue: { getScales, getScale: () => of(scales()[0]) },
        },
        { provide: LanguageService, useValue: { renderedLanguage$: of(true) } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        { provide: BatchEditorService, useValue: {} },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(LineEntryBatchEditorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function element(): HTMLElement {
    return fixture.nativeElement;
  }

  function shown() {
    return {
      error: !!element().querySelector('[data-cy="load-error"]'),
      form: !!element().querySelector('form'),
    };
  }

  async function reported(): Promise<unknown[]> {
    await new Promise((resolve) => setTimeout(resolve));
    return onUnhandledError.mock.calls.map(([error]) => error.status);
  }

  async function tryAgain() {
    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();
  }

  it('offers to try again when the scales cannot be loaded, and still reports the error', async () => {
    await render(500);

    expect(shown()).toEqual({ error: true, form: false });
    expect(await reported()).toEqual([500]);

    await tryAgain();

    expect(shown()).toEqual({ error: true, form: false });
    expect(await reported()).toEqual([500, 500]);

    getScales.mockReturnValue(of(scales()));
    await tryAgain();

    // The third request of the editor; each line row asks for the scales too.
    expect(getScales.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(shown()).toEqual({ error: false, form: true });
  });

  it('treats an ended session like any failed load, without reporting it', async () => {
    await render(401);

    expect(shown()).toEqual({ error: true, form: false });
    expect(await reported()).toEqual([]);
  });
});
