import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockActions } from '@ngrx/effects/testing';
import { provideMockStore } from '@ngrx/store/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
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

  function render(
    ticks: Observable<Set<string>>,
    todos: Observable<Set<string>>,
  ) {
    const line = Object.assign(new Line(), {
      id: 'line-1',
      slug: 'line-1',
      name: 'Line 1',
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
        { provide: LinesService, useValue: { getLine: () => of(line) } },
        { provide: TicksService, useValue: ticksService },
        { provide: IsTodoService, useValue: isTodoService },
        { provide: LinePathsService, useValue: {} },
      ],
    });
    // The details markup is not under test; only the state that gates it.
    TestBed.overrideComponent(LineInfoComponent, {
      set: { template: '', imports: [] },
    });
    fixture = TestBed.createComponent(LineInfoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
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
});
