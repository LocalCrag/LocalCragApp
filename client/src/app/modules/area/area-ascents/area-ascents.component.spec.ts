import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { config, Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { Area } from '../../../models/area';
import { AreasService } from '../../../services/crud/areas.service';
import { AreaAscentsComponent } from './area-ascents.component';

describe('AreaAscentsComponent', () => {
  let fixture: ComponentFixture<AreaAscentsComponent>;
  let component: AreaAscentsComponent;
  let navigate: Mock;

  function render(request: Observable<Area>) {
    const paramMap = convertToParamMap({
      'crag-slug': 'crag-1',
      'sector-slug': 'sector-1',
      'area-slug': 'area-1',
    });
    const route = { paramMap: of(paramMap), snapshot: { paramMap } };

    TestBed.configureTestingModule({
      imports: [AreaAscentsComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { ...route, parent: { parent: route } },
        },
        {
          provide: AreasService,
          useValue: {
            getArea: () => request,
          },
        },
        provideMockStore({
          initialState: { instanceSettings: { instanceName: 'Instance' } },
        }),
        {
          provide: TranslocoService,
          useValue: { translate: (key: string) => key },
        },
      ],
    });
    // Only the request handling is under test, not the template.
    TestBed.overrideComponent(AreaAscentsComponent, {
      set: { template: '', imports: [] },
    });
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    fixture = TestBed.createComponent(AreaAscentsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  /**
   * Renders the tab with a failing request and returns what RxJS would
   * report as unhandled, which is what reaches the global error handler.
   */
  function renderWithFailure(status: number): Mock {
    const onUnhandledError = vi.fn();
    vi.useFakeTimers();
    config.onUnhandledError = onUnhandledError;
    try {
      render(
        throwError(
          () => new HttpErrorResponse({ status, url: '/api/areas/area-1' }),
        ),
      );
      vi.runAllTimers();
    } finally {
      config.onUnhandledError = null;
      vi.useRealTimers();
    }
    return onUnhandledError;
  }

  it('shows the area of the route', () => {
    const area = Object.assign(new Area(), {
      slug: 'area-1',
      name: 'Name',
      mapMarkers: [],
    });

    render(of(area));

    expect(component.area()).toBe(area);
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([404, 401])(
    'opens the not-found page without an unhandled error when the request answers %i',
    (status) => {
      const onUnhandledError = renderWithFailure(status);

      expect(navigate).toHaveBeenCalledWith(['/not-found']);
      expect(onUnhandledError).not.toHaveBeenCalled();
      expect(component.area()).toBeNull();
    },
  );

  it('still reports other failures of the request', () => {
    const onUnhandledError = renderWithFailure(500);

    expect(navigate).not.toHaveBeenCalled();
    expect(onUnhandledError).toHaveBeenCalledTimes(1);
    expect(onUnhandledError.mock.calls[0][0].status).toBe(500);
  });
});
