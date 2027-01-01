import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { config, Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { Sector } from '../../../models/sector';
import { SectorsService } from '../../../services/crud/sectors.service';
import { SectorInfoComponent } from './sector-info.component';

// The map of the real template is not rendered; this only keeps MapLibre from
// loading in the test environment.
vi.mock('maplibre-gl', async () => {
  const mock =
    await import('../../shared/forms/controls/coordinates/gps-picker-maplibre.mock');
  return {
    Map: mock.FakeMap,
    Marker: mock.FakeMarker,
    Popup: mock.FakePopup,
  };
});

describe('SectorInfoComponent', () => {
  let fixture: ComponentFixture<SectorInfoComponent>;
  let component: SectorInfoComponent;
  let navigate: Mock;

  function render(request: Observable<Sector>) {
    const paramMap = convertToParamMap({
      'crag-slug': 'crag-1',
      'sector-slug': 'sector-1',
      'area-slug': 'area-1',
    });
    const route = { paramMap: of(paramMap), snapshot: { paramMap } };

    TestBed.configureTestingModule({
      imports: [SectorInfoComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { ...route, parent: { parent: route } },
        },
        {
          provide: SectorsService,
          useValue: {
            getSector: () => request,
            getSectorGrades: () => of({}),
          },
        },
      ],
    });
    // Only the request handling is under test, not the template.
    TestBed.overrideComponent(SectorInfoComponent, {
      set: { template: '', imports: [] },
    });
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    fixture = TestBed.createComponent(SectorInfoComponent);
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
          () => new HttpErrorResponse({ status, url: '/api/sectors/sector-1' }),
        ),
      );
      vi.runAllTimers();
    } finally {
      config.onUnhandledError = null;
      vi.useRealTimers();
    }
    return onUnhandledError;
  }

  it('shows the sector of the route', () => {
    const sector = Object.assign(new Sector(), {
      slug: 'sector-1',
      name: 'Name',
      mapMarkers: [],
    });

    render(of(sector));

    expect(component.sector()).toBe(sector);
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([404, 401])(
    'opens the not-found page without an unhandled error when the request answers %i',
    (status) => {
      const onUnhandledError = renderWithFailure(status);

      expect(navigate).toHaveBeenCalledWith(['/not-found']);
      expect(onUnhandledError).not.toHaveBeenCalled();
      expect(component.sector()).toBeNull();
    },
  );

  it('still reports other failures of the request', () => {
    const onUnhandledError = renderWithFailure(500);

    expect(navigate).not.toHaveBeenCalled();
    expect(onUnhandledError).toHaveBeenCalledTimes(1);
    expect(onUnhandledError.mock.calls[0][0].status).toBe(500);
  });
});
