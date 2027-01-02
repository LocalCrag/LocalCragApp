import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of, config, Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { LineType } from '../../../enums/line-type';
import { Scale } from '../../../models/scale';
import { selectNoClosedProjects } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { ScaleBracketPreviewComponent } from '../scale-bracket-preview/scale-bracket-preview.component';
import { ScaleFormComponent } from './scale-form.component';
import { HttpErrorResponse } from '@angular/common/http';

describe('ScaleFormComponent rendered', () => {
  let fixture: ComponentFixture<ScaleFormComponent>;
  let deleteScale: Mock;

  beforeEach(() => {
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
    vi.unstubAllGlobals();
  });

  function existingScale(): Scale {
    return Scale.deserializeFull({
      type: LineType.BOULDER,
      name: 'FB',
      isDefault: false,
      grades: [
        { name: 'CLOSED_PROJECT', value: -2 },
        { name: 'OPEN_PROJECT', value: -1 },
        { name: 'UNGRADED', value: 0 },
        { name: '1', value: 1 },
        { name: '2', value: 2 },
      ],
      gradeBrackets: {
        stackedChartBrackets: [{ value: 1 }, { value: 2 }],
        barChartBrackets: [
          { name: '1', value: 1 },
          { name: '2', value: 2 },
        ],
        showDiagrams: true,
      },
    });
  }

  async function render(params: Record<string, string>) {
    deleteScale = vi.fn(() => of(null));
    await TestBed.configureTestingModule({
      imports: [
        ScaleFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          selectors: [{ selector: selectNoClosedProjects, value: false }],
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap(params),
              queryParamMap: convertToParamMap({}),
            },
          },
        },
        {
          provide: ScalesService,
          useValue: { getScale: () => of(existingScale()), deleteScale },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        { provide: ConfirmDialogService, useValue: { open: vi.fn() } },
      ],
    })
      // The chart preview is not under test and needs a real layout.
      .overrideComponent(ScaleFormComponent, {
        remove: { imports: [ScaleBracketPreviewComponent] },
        add: { schemas: [NO_ERRORS_SCHEMA] },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(ScaleFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function buttonLabels(): string[] {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ).map((button) => button.textContent!.trim());
  }

  it('should not offer to delete a scale that is being created', async () => {
    await render({});

    expect(buttonLabels()).toContain('scale.scaleForm.saveScale');
    expect(buttonLabels()).not.toContain('scale.scaleForm.deleteScale');
  });

  it('should offer to delete an existing scale', async () => {
    await render({ lineType: LineType.BOULDER, name: 'FB' });

    expect(buttonLabels()).toContain('scale.scaleForm.deleteScale');
  });
});

describe('ScaleFormComponent when the scale cannot be loaded', () => {
  let fixture: ComponentFixture<ScaleFormComponent>;
  let requests: Subject<unknown>[];
  let onUnhandledError: Mock;

  /** A request that the test answers later. */
  function request(): Subject<unknown> {
    const subject = new Subject<unknown>();
    requests.push(subject);
    return subject;
  }

  beforeEach(() => {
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
    vi.unstubAllGlobals();
  });

  beforeEach(async () => {
    requests = [];
    onUnhandledError = vi.fn();
    config.onUnhandledError = onUnhandledError;
    await TestBed.configureTestingModule({
      imports: [
        ScaleFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          selectors: [{ selector: selectNoClosedProjects, value: false }],
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({
                lineType: LineType.BOULDER,
                name: 'FB',
              }),
              queryParamMap: convertToParamMap({}),
            },
          },
        },
        { provide: ScalesService, useValue: { getScale: () => request() } },
        { provide: ConfirmDialogService, useValue: { open: vi.fn() } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    })
      // The chart preview is not under test and needs a real layout.
      .overrideComponent(ScaleFormComponent, {
        remove: { imports: [ScaleBracketPreviewComponent] },
        add: { schemas: [NO_ERRORS_SCHEMA] },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(ScaleFormComponent);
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

  it('offers to try again when the scale to edit cannot be loaded', async () => {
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
      Scale.deserializeFull({
        type: LineType.BOULDER,
        name: 'FB',
        isDefault: false,
        grades: [
          { name: 'CLOSED_PROJECT', value: -2 },
          { name: 'OPEN_PROJECT', value: -1 },
          { name: 'UNGRADED', value: 0 },
          { name: '1', value: 1 },
          { name: '2', value: 2 },
        ],
        gradeBrackets: {
          stackedChartBrackets: [{ value: 1 }, { value: 2 }],
          barChartBrackets: [
            { name: '1', value: 1 },
            { name: '2', value: 2 },
          ],
          showDiagrams: true,
        },
      }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
    expect(fixture.componentInstance.scaleForm.enabled).toBe(true);
  });
});
