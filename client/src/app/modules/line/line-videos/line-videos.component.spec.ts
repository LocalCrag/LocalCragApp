import { HttpErrorResponse } from '@angular/common/http';
import { ErrorHandler } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LineType } from '../../../enums/line-type';
import { Line } from '../../../models/line';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { LinesService } from '../../../services/crud/lines.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { LineVideosComponent } from './line-videos.component';

describe('LineVideosComponent', () => {
  let fixture: ComponentFixture<LineVideosComponent>;
  let component: LineVideosComponent;
  let navigate: Mock;
  let handleError: Mock;

  async function render(line$: Observable<Line>) {
    const paramMap = convertToParamMap({ 'line-slug': 'line-1' });
    handleError = vi.fn();
    await TestBed.configureTestingModule({
      imports: [
        LineVideosComponent,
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
            queryParamMap: of(convertToParamMap({})),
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
        { provide: PageTitleService, useValue: { state$: of({}) } },
        { provide: ErrorHandler, useValue: { handleError } },
      ],
    })
      // Only how the tab resolves its line is under test.
      .overrideTemplate(LineVideosComponent, '')
      .compileComponents();
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true) as Mock;
    fixture = TestBed.createComponent(LineVideosComponent);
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

  it.each([404, 401])(
    'opens the not-found page without an error when the line request answers %i',
    async (status) => {
      await render(failure(status));

      expect(navigate).toHaveBeenCalledWith(['/not-found']);
      expect(component.line()).toBeNull();
      expect(handleError).not.toHaveBeenCalled();
    },
  );
});
