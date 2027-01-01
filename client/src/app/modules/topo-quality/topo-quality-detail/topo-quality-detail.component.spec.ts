import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, ParamMap } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { TopoQualityDetail } from '../../../models/topo-quality';
import { TopoQualityService } from '../../../services/crud/topo-quality.service';
import { TopoQualityDetailComponent } from './topo-quality-detail.component';

describe('TopoQualityDetailComponent', () => {
  let component: TopoQualityDetailComponent;
  let queryParamMap: BehaviorSubject<ParamMap>;
  let detail: Mock;

  beforeEach(() => {
    queryParamMap = new BehaviorSubject(convertToParamMap({}));
    detail = vi.fn();
    TestBed.configureTestingModule({
      imports: [TopoQualityDetailComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ cragSlug: 'secret-crag' })),
            queryParamMap,
            data: of({ level: 'crag' }),
          },
        },
        { provide: TopoQualityService, useValue: { detail } },
      ],
    });
    // Only the state that the template renders from is under test.
    TestBed.overrideComponent(TopoQualityDetailComponent, {
      set: { template: '', imports: [] },
    });
  });

  it('drops the previous report when a reload fails', () => {
    const report = { name: 'Secret crag' } as TopoQualityDetail;
    detail.mockReturnValueOnce(of(report));
    const fixture = TestBed.createComponent(TopoQualityDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.detail()).toBe(report);
    expect(component.failed()).toBe(false);

    // Switching on "Exclude secret spots" makes the server answer 404.
    detail.mockReturnValueOnce(throwError(() => new Error('404')));
    queryParamMap.next(convertToParamMap({ excludeSecret: 'true' }));

    expect(detail).toHaveBeenLastCalledWith(
      'crag',
      { cragSlug: 'secret-crag', sectorSlug: undefined, areaSlug: undefined },
      true,
    );
    expect(component.failed()).toBe(true);
    expect(component.loading).toBe(false);
    expect(component.detail()).toBeNull();
  });

  it('shows the report again when a later load succeeds', () => {
    const report = { name: 'Secret crag' } as TopoQualityDetail;
    detail.mockReturnValueOnce(throwError(() => new Error('404')));
    const fixture = TestBed.createComponent(TopoQualityDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.failed()).toBe(true);

    detail.mockReturnValueOnce(of(report));
    queryParamMap.next(convertToParamMap({}));

    expect(component.failed()).toBe(false);
    expect(component.detail()).toBe(report);
  });
});
