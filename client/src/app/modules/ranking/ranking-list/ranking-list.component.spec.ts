import { provideLocationMocks } from '@angular/common/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  provideTransloco,
  TranslocoLoader,
  TranslocoTestingModule,
  TranslocoDirective,
} from '@jsverse/transloco';
import { Store } from '@ngrx/store';
import { of, throwError, config, Subject } from 'rxjs';
import { LineType } from '../../../enums/line-type';
import { Crag } from '../../../models/crag';
import { Sector } from '../../../models/sector';
import { selectIsMember } from '../../../ngrx/selectors/auth.selectors';
import { selectRankingPastWeeks } from '../../../ngrx/selectors/instance-settings.selectors';
import { CragsService } from '../../../services/crud/crags.service';
import { RankingService } from '../../../services/crud/ranking.service';
import { RegionService } from '../../../services/crud/region.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { RankingListComponent } from './ranking-list.component';
import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { AsyncPipe, NgClass } from '@angular/common';
import type { Mock } from 'vitest';

class EmptyTranslocoLoader implements TranslocoLoader {
  getTranslation() {
    return of({});
  }
}

describe('RankingListComponent secret spot toggle', () => {
  let getRanking: ReturnType<typeof vi.fn>;

  beforeAll(() => {
    class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  async function setup(
    spot: { crag?: Crag; sector?: Sector },
    gradesFail = false,
  ) {
    getRanking = vi.fn().mockReturnValue(of([]));
    const grades = {
      [LineType.BOULDER]: { Font: { 10: 2 } },
    };
    const gradesRequest = () =>
      gradesFail ? throwError(() => new Error('500')) : of(grades);

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [RankingListComponent],
      providers: [
        provideRouter([]),
        provideLocationMocks(),
        provideTransloco({
          config: {
            availableLangs: ['en'],
            defaultLang: 'en',
            prodMode: true,
          },
          loader: EmptyTranslocoLoader,
        }),
        {
          provide: Store,
          useValue: {
            select: (selector: unknown) => {
              if (selector === selectIsMember) {
                return of(true);
              }
              if (selector === selectRankingPastWeeks) {
                return of(12);
              }
              return of(false);
            },
          },
        },
        {
          provide: CragsService,
          useValue: { getCragGrades: gradesRequest },
        },
        {
          provide: SectorsService,
          useValue: { getSectorGrades: gradesRequest },
        },
        {
          provide: RegionService,
          useValue: { getRegionGrades: gradesRequest },
        },
        {
          provide: ScalesService,
          useValue: { getScale: () => of({ grades: [] }) },
        },
        {
          provide: RankingService,
          useValue: { getRanking },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(RankingListComponent);
    fixture.componentInstance.crag = spot.crag;
    fixture.componentInstance.sector = spot.sector;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  function secretSwitch(fixture: ComponentFixture<RankingListComponent>) {
    const toggle = fixture.nativeElement.querySelector(
      'brn-switch button[role="switch"]',
    );
    expect(toggle).toBeTruthy();
    return toggle as HTMLButtonElement;
  }

  it('turns the secret switch on and disables it for a secret crag', async () => {
    const crag = { id: 'crag-1', slug: 'secret-crag', secret: true } as Crag;
    const fixture = await setup({ crag });

    expect(fixture.componentInstance.secretRankings).toBe(true);
    expect(fixture.componentInstance.secretSpotLocked).toBe(true);
    expect(fixture.componentInstance.loading()).not.toBe(
      fixture.componentInstance.loadingStates.LOADING,
    );
    expect(secretSwitch(fixture).disabled).toBe(true);
    expect(secretSwitch(fixture).getAttribute('aria-checked')).toBe('true');
    expect(getRanking).toHaveBeenCalledWith(
      expect.objectContaining({
        crag_id: 'crag-1',
        secret: '1',
      }),
    );
  });

  it('turns the secret switch on and disables it for a secret sector', async () => {
    const sector = {
      id: 'sector-1',
      slug: 'secret-sector',
      secret: true,
    } as Sector;
    const fixture = await setup({ sector });

    expect(fixture.componentInstance.secretRankings).toBe(true);
    expect(secretSwitch(fixture).disabled).toBe(true);
    expect(secretSwitch(fixture).getAttribute('aria-checked')).toBe('true');
    expect(getRanking).toHaveBeenCalledWith(
      expect.objectContaining({
        sector_id: 'sector-1',
        secret: '1',
      }),
    );
  });

  it('leaves the secret switch off and enabled on a public ranking', async () => {
    const crag = { id: 'crag-2', slug: 'public-crag', secret: false } as Crag;
    const fixture = await setup({ crag });

    expect(fixture.componentInstance.secretRankings).toBe(false);
    expect(fixture.componentInstance.secretSpotLocked).toBe(false);
    expect(fixture.componentInstance.loading()).not.toBe(
      fixture.componentInstance.loadingStates.LOADING,
    );
    expect(secretSwitch(fixture).disabled).toBe(false);
    expect(secretSwitch(fixture).getAttribute('aria-checked')).toBe('false');
    expect(getRanking).toHaveBeenCalledWith(
      expect.not.objectContaining({ secret: '1' }),
    );
  });

  it('unlocks the filters and empties the list when a ranking request fails', async () => {
    const crag = { id: 'crag-2', slug: 'public-crag', secret: false } as Crag;
    const fixture = await setup({ crag });
    const component = fixture.componentInstance;
    component.rankings.set([{} as never]);
    getRanking.mockReturnValue(throwError(() => new Error('500')));

    component.loadRanking();

    expect(component.loading()).toBe(component.loadingStates.DEFAULT);
    expect(component.rankings()).toEqual([]);

    getRanking.mockReturnValue(of([]));
    component.loadRanking();

    expect(component.loading()).toBe(component.loadingStates.DEFAULT);
  });

  it.each([
    ['crag', { crag: { id: 'crag-2', slug: 'public-crag' } as Crag }],
    ['sector', { sector: { id: 'sector-2', slug: 'a-sector' } as Sector }],
    ['region', {}],
  ])(
    'leaves the loading state when the %s grades fail to load',
    async (_label, spot) => {
      const fixture = await setup(spot, true);

      expect(fixture.componentInstance.loading()).toBe(
        fixture.componentInstance.loadingStates.DEFAULT,
      );
      expect(getRanking).not.toHaveBeenCalled();
    },
  );
});

describe('RankingListComponent rendered without its line types', () => {
  let fixture: ComponentFixture<RankingListComponent>;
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
        RankingListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        {
          provide: Store,
          useValue: { select: () => of(false) },
        },
        { provide: CragsService, useValue: {} },
        { provide: SectorsService, useValue: {} },
        {
          provide: RegionService,
          useValue: { getRegionGrades: () => request() },
        },
        {
          provide: ScalesService,
          useValue: { getScale: () => of({ grades: [] }) },
        },
        { provide: RankingService, useValue: { getRanking: () => of([]) } },
      ],
    })
      // The children are not under test.
      .overrideComponent(RankingListComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective, AsyncPipe, NgClass],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(RankingListComponent);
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
      skeleton: !!element().querySelector('lc-ranking-list-skeleton'),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('.ranking-row'),
      empty: Array.from(element().querySelectorAll('[hlmAlert]')).some(
        (alert) => !alert.closest('[data-cy="load-error"]'),
      ),
    };
  }

  it('offers to try again, and does not claim an empty ranking, when the line types cannot be loaded', async () => {
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(shown()).toEqual({
      skeleton: false,
      error: true,
      content: false,
      empty: false,
    });

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[1].next({ [LineType.BOULDER]: { Font: { 10: 2 } } });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      content: false,
      empty: true,
    });
  });
});

describe('RankingListComponent rendered without its ranking', () => {
  let fixture: ComponentFixture<RankingListComponent>;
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
        RankingListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        {
          provide: Store,
          useValue: { select: () => of(false) },
        },
        { provide: CragsService, useValue: {} },
        { provide: SectorsService, useValue: {} },
        {
          provide: RegionService,
          useValue: {
            getRegionGrades: () =>
              of({ [LineType.BOULDER]: { Font: { 10: 2 } } }),
          },
        },
        {
          provide: ScalesService,
          useValue: { getScale: () => of({ grades: [] }) },
        },
        { provide: RankingService, useValue: { getRanking: () => request() } },
      ],
    })
      // The children are not under test.
      .overrideComponent(RankingListComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective, AsyncPipe, NgClass],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(RankingListComponent);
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
      skeleton: !!element().querySelector('lc-ranking-list-skeleton'),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('.ranking-row'),
      empty: Array.from(element().querySelectorAll('[hlmAlert]')).some(
        (alert) => !alert.closest('[data-cy="load-error"]'),
      ),
    };
  }

  it('offers to try again, and does not claim an empty ranking, when the ranking cannot be loaded', async () => {
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(shown()).toEqual({
      skeleton: false,
      error: true,
      content: false,
      empty: false,
    });

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[1].next([]);
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      content: false,
      empty: true,
    });
  });
});
