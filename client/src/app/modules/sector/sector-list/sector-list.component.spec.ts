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
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { config, Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { Sector } from '../../../models/sector';
import { SectorsService } from '../../../services/crud/sectors.service';
import { SectorListComponent } from './sector-list.component';

describe('SectorListComponent', () => {
  let fixture: ComponentFixture<SectorListComponent>;
  let component: SectorListComponent;
  let navigate: Mock;

  function render(request: Observable<Sector[]>) {
    const paramMap = convertToParamMap({
      'crag-slug': 'crag-1',
      'sector-slug': 'sector-1',
      'area-slug': 'area-1',
    });
    const route = { paramMap: of(paramMap), snapshot: { paramMap } };

    TestBed.configureTestingModule({
      imports: [SectorListComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { ...route, parent: { parent: route } },
        },
        {
          provide: SectorsService,
          useValue: {
            getSectors: () => request,
          },
        },
        provideMockStore(),
        {
          provide: TranslocoService,
          useValue: { translate: (key: string) => key },
        },
        { provide: HlmDialogService, useValue: {} },
      ],
    });
    // Only the request handling is under test, not the template.
    TestBed.overrideComponent(SectorListComponent, {
      set: { template: '', imports: [] },
    });
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    fixture = TestBed.createComponent(SectorListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  /**
   * Renders the list with a failing request and returns what RxJS would
   * report as unhandled, which is what reaches the global error handler.
   */
  function renderWithFailure(status: number): Mock {
    const onUnhandledError = vi.fn();
    vi.useFakeTimers();
    config.onUnhandledError = onUnhandledError;
    try {
      render(
        throwError(
          () =>
            new HttpErrorResponse({ status, url: '/api/crags/crag-1/sectors' }),
        ),
      );
      vi.runAllTimers();
    } finally {
      config.onUnhandledError = null;
      vi.useRealTimers();
    }
    return onUnhandledError;
  }

  it('lists the sectors of the crag', () => {
    const sectors = [
      Object.assign(new Sector(), { slug: 'sector-1', name: 'Name' }),
    ];

    render(of(sectors));

    expect(component.sectors()).toEqual(sectors);
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([404, 401])(
    'opens the not-found page without an unhandled error when the request answers %i',
    (status) => {
      const onUnhandledError = renderWithFailure(status);

      expect(navigate).toHaveBeenCalledWith(['/not-found']);
      expect(onUnhandledError).not.toHaveBeenCalled();
      expect(component.sectors()).toBeNull();
    },
  );

  it('still reports other failures of the request', () => {
    const onUnhandledError = renderWithFailure(500);

    expect(navigate).not.toHaveBeenCalled();
    expect(onUnhandledError).toHaveBeenCalledTimes(1);
    expect(onUnhandledError.mock.calls[0][0].status).toBe(500);
  });
});
