import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule, TranslocoDirective } from '@jsverse/transloco';
import { config, Subject } from 'rxjs';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { TopoQualityService } from '../../../services/crud/topo-quality.service';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { provideMockStore } from '@ngrx/store/testing';
import { selectInstanceSettingsState } from '../../../ngrx/selectors/instance-settings.selectors';
import { ThemeService } from '../../../services/core/theme.service';
import { TopoQualityTrendsComponent } from './topo-quality-trends.component';
import type { Mock } from 'vitest';

describe('TopoQualityTrendsComponent rendered', () => {
  let fixture: ComponentFixture<TopoQualityTrendsComponent>;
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
        TopoQualityTrendsComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            {
              selector: selectInstanceSettingsState,
              value: { loaded: true, moderatorGameEnabled: false } as never,
            },
          ],
        }),
        { provide: ThemeService, useValue: { isDarkMode: signal(false) } },
        {
          provide: TopoQualityService,
          useValue: { history: () => request() },
        },
      ],
    })
      // The children are not under test.
      .overrideComponent(TopoQualityTrendsComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective, HlmSkeleton],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(TopoQualityTrendsComponent);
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
      content: !!element().querySelector('.trends-hint'),
    };
  }

  it('offers to try again when the history cannot be loaded', async () => {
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

    requests[1].next({ scopes: [], weeks: [], series: {} });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
  });
});
