import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockActions } from '@ngrx/effects/testing';
import { provideMockStore } from '@ngrx/store/testing';
import { config, Observable, of, Subject, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { Line } from '../../../models/line';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { IsTodoService } from '../../../services/crud/is-todo.service';
import { LinePathsService } from '../../../services/crud/line-paths.service';
import { LinesService } from '../../../services/crud/lines.service';
import { TicksService } from '../../../services/crud/ticks.service';
import { LineInfoComponent } from './line-info.component';

describe('LineInfoComponent', () => {
  let fixture: ComponentFixture<LineInfoComponent>;
  let component: LineInfoComponent;
  let ticksService: { getTicks: Mock };
  let isTodoService: { getIsTodo: Mock };
  let navigate: Mock;

  function render(
    ticks: Observable<Set<string>>,
    todos: Observable<Set<string>>,
    lineRequest?: Observable<Line>,
    realTemplate = false,
  ) {
    const line = Object.assign(new Line(), {
      id: 'line-1',
      slug: 'line-1',
      name: 'Line 1',
      topoImages: [],
      videos: [],
      ascentVideos: [],
    });
    const paramMap = convertToParamMap({ 'line-slug': 'line-1' });
    ticksService = { getTicks: vi.fn(() => ticks) };
    isTodoService = { getIsTodo: vi.fn(() => todos) };

    TestBed.configureTestingModule({
      imports: [
        LineInfoComponent,
        TranslocoTestingModule.forRoot({
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        provideMockActions(() => new Subject()),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(paramMap), snapshot: { paramMap } },
        },
        {
          provide: LinesService,
          useValue: { getLine: vi.fn(() => lineRequest ?? of(line)) },
        },
        { provide: TicksService, useValue: ticksService },
        { provide: IsTodoService, useValue: isTodoService },
        { provide: LinePathsService, useValue: {} },
      ],
    });
    if (!realTemplate) {
      // The details markup is not under test; only the state that gates it.
      TestBed.overrideComponent(LineInfoComponent, {
        set: { template: '', imports: [] },
      });
    }
    fixture = TestBed.createComponent(LineInfoComponent);
    component = fixture.componentInstance;
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    fixture.detectChanges();
  }

  /**
   * Renders the page with a failing line request and returns what RxJS would
   * report as unhandled, which is what reaches the global error handler.
   */
  function renderWithFailingLine(status: number): Mock {
    const onUnhandledError = vi.fn();
    vi.useFakeTimers();
    config.onUnhandledError = onUnhandledError;
    try {
      render(
        of(new Set<string>()),
        of(new Set<string>()),
        throwError(
          () =>
            new HttpErrorResponse({
              status,
              url: '/api/lines/line-1',
            }),
        ),
      );
      vi.runAllTimers();
    } finally {
      config.onUnhandledError = null;
      vi.useRealTimers();
    }
    return onUnhandledError;
  }

  it('sets ticks and todos when both requests succeed', () => {
    render(of(new Set(['line-1'])), of(new Set<string>()));

    expect(component.line()?.id).toBe('line-1');
    expect(component.ticks()).toEqual(new Set(['line-1']));
    expect(component.todos()).toEqual(new Set());
  });

  it('still releases the line details when the ticks request fails', () => {
    render(
      throwError(() => new Error('500')),
      of(new Set(['line-1'])),
    );

    expect(component.line()?.id).toBe('line-1');
    expect(component.ticks()).toEqual(new Set());
    expect(component.todos()).toEqual(new Set(['line-1']));
  });

  it('still releases the line details when the todo request fails', () => {
    render(
      of(new Set(['line-1'])),
      throwError(() => new Error('401')),
    );

    expect(component.ticks()).toEqual(new Set(['line-1']));
    expect(component.todos()).toEqual(new Set());
  });

  it('keeps the last known ticks when a later reload fails', () => {
    render(of(new Set(['line-1'])), of(new Set<string>()));
    ticksService.getTicks.mockReturnValue(throwError(() => new Error('500')));

    component.refreshData();

    expect(component.ticks()).toEqual(new Set(['line-1']));
  });

  it('opens the not-found page without an unhandled error when the line request answers 404', () => {
    const onUnhandledError = renderWithFailingLine(404);

    expect(navigate).toHaveBeenCalledWith(['/not-found']);
    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(component.line()).toBeNull();
    expect(component.loadFailed()).toBe(false);
  });

  it('leaves an ended session to the auth flow: no not-found page, no unhandled error', () => {
    const onUnhandledError = renderWithFailingLine(401);

    expect(navigate).not.toHaveBeenCalled();
    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(component.loadFailed()).toBe(true);
  });

  it('still reports other failures of the line request', () => {
    const onUnhandledError = renderWithFailingLine(500);

    expect(navigate).not.toHaveBeenCalled();
    expect(onUnhandledError).toHaveBeenCalledTimes(1);
    expect(onUnhandledError.mock.calls[0][0].status).toBe(500);
  });

  describe('when the line cannot be loaded', () => {
    afterEach(async () => {
      // RxJS reports on a timer; let it arrive before the hook is removed.
      await new Promise((resolve) => setTimeout(resolve));
      config.onUnhandledError = null;
    });

    function element(): HTMLElement {
      return fixture.nativeElement;
    }

    function shown() {
      return {
        error: !!element().querySelector('[data-cy="load-error"]'),
        skeleton: !!element().querySelector('[hlmSkeleton]'),
        details: !!element().querySelector('.line-detail'),
      };
    }

    it('offers to try again in place of the skeleton', async () => {
      // The 500 is still reported; that is covered above.
      config.onUnhandledError = vi.fn();
      render(
        of(new Set<string>()),
        of(new Set<string>()),
        throwError(() => new HttpErrorResponse({ status: 500 })),
        true,
      );
      await fixture.whenStable();

      expect(shown()).toEqual({ error: true, skeleton: false, details: false });

      const getLine = TestBed.inject(LinesService).getLine as Mock;
      const retried = new Subject<Line>();
      getLine.mockReturnValue(retried);
      element()
        .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
        .click();
      await fixture.whenStable();

      expect(getLine).toHaveBeenCalledTimes(2);
      expect(shown()).toEqual({ error: false, skeleton: true, details: false });

      retried.next(
        Object.assign(new Line(), {
          id: 'line-1',
          slug: 'line-1',
          name: 'Line 1',
          topoImages: [],
          videos: [],
          ascentVideos: [],
        }),
      );
      retried.complete();
      await fixture.whenStable();

      expect(shown()).toEqual({ error: false, skeleton: false, details: true });
    });

    it('keeps the line on screen when a later reload fails', async () => {
      config.onUnhandledError = vi.fn();
      render(of(new Set<string>()), of(new Set<string>()), undefined, true);
      await fixture.whenStable();
      (TestBed.inject(LinesService).getLine as Mock).mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 500 })),
      );

      component.refreshData();
      await fixture.whenStable();

      expect(shown()).toEqual({ error: false, skeleton: false, details: true });
    });
  });
});
