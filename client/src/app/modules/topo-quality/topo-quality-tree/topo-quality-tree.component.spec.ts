import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, ParamMap } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { TopoQualityTree } from '../../../models/topo-quality';
import { TopoQualityService } from '../../../services/crud/topo-quality.service';
import { TopoQualityTreeComponent } from './topo-quality-tree.component';

describe('TopoQualityTreeComponent', () => {
  let component: TopoQualityTreeComponent;
  let queryParamMap: BehaviorSubject<ParamMap>;
  let tree: Mock;

  beforeEach(() => {
    queryParamMap = new BehaviorSubject(convertToParamMap({}));
    tree = vi.fn();
    TestBed.configureTestingModule({
      imports: [TopoQualityTreeComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { queryParamMap } },
        { provide: TopoQualityService, useValue: { tree } },
      ],
    });
    // Only the state that the template renders from is under test.
    TestBed.overrideComponent(TopoQualityTreeComponent, {
      set: { template: '', imports: [] },
    });
  });

  it('drops the previous tree when a reload fails', () => {
    const loaded = { crags: [] } as unknown as TopoQualityTree;
    tree.mockReturnValueOnce(of(loaded));
    const fixture = TestBed.createComponent(TopoQualityTreeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.tree()).toBe(loaded);

    tree.mockReturnValueOnce(throwError(() => new Error('500')));
    queryParamMap.next(convertToParamMap({ excludeSecret: 'true' }));

    expect(tree).toHaveBeenLastCalledWith(true);
    expect(component.failed()).toBe(true);
    expect(component.loading()).toBe(false);
    expect(component.tree()).toBeNull();
  });

  it('shows the tree again when a later load succeeds', () => {
    const loaded = { crags: [] } as unknown as TopoQualityTree;
    tree.mockReturnValueOnce(throwError(() => new Error('500')));
    const fixture = TestBed.createComponent(TopoQualityTreeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.failed()).toBe(true);

    tree.mockReturnValueOnce(of(loaded));
    queryParamMap.next(convertToParamMap({}));

    expect(component.failed()).toBe(false);
    expect(component.tree()).toBe(loaded);
  });
});
