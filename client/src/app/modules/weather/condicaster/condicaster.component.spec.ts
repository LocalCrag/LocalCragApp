import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule, TranslocoDirective } from '@jsverse/transloco';
import { config, Subject } from 'rxjs';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { provideMockStore } from '@ngrx/store/testing';
import { selectInstanceSettingsState } from '../../../ngrx/selectors/instance-settings.selectors';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { CondicasterService } from '../../../services/crud/condicaster.service';
import { CondicasterComponent } from './condicaster.component';
import type { Mock } from 'vitest';

describe('CondicasterComponent rendered', () => {
  let fixture: ComponentFixture<CondicasterComponent>;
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
        CondicasterComponent,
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
              value: { loaded: true, condicasterEnabled: true } as never,
            },
          ],
        }),
        {
          provide: CondicasterService,
          useValue: { getConditions: () => request() },
        },
      ],
    })
      // The children are not under test.
      .overrideComponent(CondicasterComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective, HlmSkeleton],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(CondicasterComponent);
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
      content: !!element().querySelector('.condicaster__empty'),
    };
  }

  it('offers to try again, and does not claim that there is no forecast, when the conditions cannot be loaded', async () => {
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

    requests[1].next({ hourly: [], daily: [] });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
  });
});
