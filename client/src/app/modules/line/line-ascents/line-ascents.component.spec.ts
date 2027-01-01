import { HttpErrorResponse } from '@angular/common/http';
import { ErrorHandler, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { config, Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LineType } from '../../../enums/line-type';
import { Line } from '../../../models/line';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { LinesService } from '../../../services/crud/lines.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { AscentListComponent } from '../../ascent/ascent-list/ascent-list.component';
import { LineAscentsComponent } from './line-ascents.component';

function loadedLine(): Line {
  return Object.assign(new Line(), {
    id: 'line-1',
    slug: 'line-1',
    name: 'Line',
    type: LineType.BOULDER,
    gradeScale: 'FB',
    authorGradeValue: 10,
    userGradeValue: 10,
    videos: [],
    ascentVideos: [],
  });
}

describe('LineAscentsComponent', () => {
  let fixture: ComponentFixture<LineAscentsComponent>;
  let component: LineAscentsComponent;
  let navigate: Mock;
  let handleError: Mock;

  /** `realTemplate` renders the tab's own template; most tests only need the class. */
  async function render(line$: Observable<Line>, realTemplate = false) {
    const paramMap = convertToParamMap({ 'line-slug': 'line-1' });
    handleError = vi.fn();
    const testBed = TestBed.configureTestingModule({
      imports: [
        LineAscentsComponent,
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
            instanceSettings: initialInstanceSettingsState,
          },
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            parent: {
              parent: { paramMap: of(paramMap), snapshot: { paramMap } },
            },
          },
        },
        { provide: LinesService, useValue: { getLine: vi.fn(() => line$) } },
        {
          provide: ScalesService,
          useValue: { gradeNameByValue: () => of('6A') },
        },
        { provide: ErrorHandler, useValue: { handleError } },
      ],
    });
    if (realTemplate) {
      // The list of ascents is not under test and loads data of its own.
      testBed.overrideComponent(LineAscentsComponent, {
        remove: { imports: [AscentListComponent] },
        add: { schemas: [NO_ERRORS_SCHEMA] },
      });
    } else {
      // Only how the tab resolves its line is under test.
      testBed.overrideTemplate(LineAscentsComponent, '');
    }
    await testBed.compileComponents();
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true) as Mock;
    fixture = TestBed.createComponent(LineAscentsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function failure(status: number) {
    return throwError(
      () => new HttpErrorResponse({ status, url: '/api/lines/line-1' }),
    );
  }

  it('loads the line of the route', async () => {
    const line = Object.assign(new Line(), {
      id: 'line-1',
      slug: 'line-1',
      name: 'Line',
      type: LineType.BOULDER,
      gradeScale: 'FB',
      authorGradeValue: 10,
      userGradeValue: 10,
    });

    await render(of(line));

    expect(component.line()).toBe(line);
    expect(navigate).not.toHaveBeenCalled();
    expect(handleError).not.toHaveBeenCalled();
  });

  it('opens the not-found page without an error when the line request answers 404', async () => {
    await render(failure(404));

    expect(navigate).toHaveBeenCalledWith(['/not-found']);
    expect(component.line()).toBeNull();
    expect(component.loadFailed()).toBe(false);
    expect(handleError).not.toHaveBeenCalled();
  });

  describe('when the line cannot be loaded', () => {
    let onUnhandledError: Mock;

    beforeEach(() => {
      // What RxJS reports here is what reaches the global error handler.
      onUnhandledError = vi.fn();
      config.onUnhandledError = onUnhandledError;
    });

    afterEach(() => {
      config.onUnhandledError = null;
    });

    function element(): HTMLElement {
      return fixture.nativeElement;
    }

    function shown() {
      return {
        error: !!element().querySelector('[data-cy="load-error"]'),
        content: !!element().querySelector('lc-ascent-list'),
      };
    }

    async function reported(): Promise<unknown[]> {
      await new Promise((resolve) => setTimeout(resolve));
      return onUnhandledError.mock.calls.map(([error]) => error.status);
    }

    it('offers to try again, and still reports the error', async () => {
      await render(failure(500), true);

      expect(shown()).toEqual({ error: true, content: false });
      expect(navigate).not.toHaveBeenCalled();
      expect(await reported()).toEqual([500]);

      const getLine = TestBed.inject(LinesService).getLine as Mock;
      getLine.mockReturnValue(of(loadedLine()));
      element()
        .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
        .click();
      await fixture.whenStable();

      expect(getLine).toHaveBeenCalledTimes(2);
      expect(shown()).toEqual({ error: false, content: true });
    });

    it('shows the error again when trying again fails too', async () => {
      await render(failure(500), true);

      element()
        .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
        .click();
      await fixture.whenStable();

      expect(shown()).toEqual({ error: true, content: false });
      expect(await reported()).toEqual([500, 500]);
    });

    it('treats an ended session like any failed load, without reporting it', async () => {
      await render(failure(401), true);

      expect(shown()).toEqual({ error: true, content: false });
      expect(navigate).not.toHaveBeenCalledWith(['/not-found']);
      expect(await reported()).toEqual([]);
    });
  });
});
