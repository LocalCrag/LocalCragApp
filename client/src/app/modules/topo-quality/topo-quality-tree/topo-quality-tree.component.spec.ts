import { TestBed, ComponentFixture } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, ParamMap } from '@angular/router';
import { BehaviorSubject, of, throwError, config, Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { TopoQualityTree } from '../../../models/topo-quality';
import { TopoQualityService } from '../../../services/crud/topo-quality.service';
import { TopoQualityTreeComponent } from './topo-quality-tree.component';
import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { TranslocoTestingModule, TranslocoDirective } from '@jsverse/transloco';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';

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

describe('TopoQualityTreeComponent rendered', () => {
  let fixture: ComponentFixture<TopoQualityTreeComponent>;
  let requests: Subject<unknown>[];
  let onUnhandledError: Mock;

  /** A request that the test answers later. */
  function request(): Subject<unknown> {
    const subject = new Subject<unknown>();
    requests.push(subject);
    return subject;
  }

  beforeEach(async () => {
    requests = [];
    onUnhandledError = vi.fn();
    config.onUnhandledError = onUnhandledError;
    await TestBed.configureTestingModule({
      imports: [
        TopoQualityTreeComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: of(convertToParamMap({})) },
        },
        { provide: TopoQualityService, useValue: { tree: () => request() } },
      ],
    })
      // The children are not under test.
      .overrideComponent(TopoQualityTreeComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective, HlmSkeleton],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(TopoQualityTreeComponent);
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
      content: !!element().querySelector('lc-topo-quality-bar'),
    };
  }

  it('offers to try again when the tree cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(shown()).toEqual({ skeleton: false, error: true, content: false });

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

    requests[1].next({
      region: {
        earned: 1,
        max: 2,
        bonus: 0,
        percent: 50,
        tier: 'low',
        name: 'Region',
        slug: null,
        crags: [],
      },
    });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
  });
});
