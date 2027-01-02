import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule, TranslocoDirective } from '@jsverse/transloco';
import { config, Subject, of } from 'rxjs';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { provideMockStore } from '@ngrx/store/testing';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { SanitizeHtmlPipe } from '../../shared/pipes/sanitize-html.pipe';
import { Crag } from '../../../models/crag';
import { CragsService } from '../../../services/crud/crags.service';
import { CragListComponent } from './crag-list.component';
import type { Mock } from 'vitest';

describe('CragListComponent rendered', () => {
  let fixture: ComponentFixture<CragListComponent>;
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
        CragListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: (() => {
            const paramMap = convertToParamMap({
              'crag-slug': 'crag-1',
              'sector-slug': 'sector-1',
              'area-slug': 'area-1',
            });
            const route = { paramMap: of(paramMap), snapshot: { paramMap } };
            return { ...route, parent: { parent: route } };
          })(),
        },
        {
          provide: CragsService,
          useValue: { getCrags: () => request() },
        },
        provideMockStore(),
        { provide: HlmDialogService, useValue: {} },
      ],
    })
      // The children are not under test.
      .overrideComponent(CragListComponent, {
        set: {
          imports: [LoadErrorComponent, SanitizeHtmlPipe, TranslocoDirective],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(CragListComponent);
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
      skeleton: !!element().querySelector('lc-topo-dataview-skeleton'),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('.clickable-data-item'),
      empty: Array.from(element().querySelectorAll('[hlmAlert]')).some(
        (alert) => !alert.closest('[data-cy="load-error"]'),
      ),
    };
  }

  it('offers to try again when the crags cannot be loaded', async () => {
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    // The failure is still passed on to the global error handler.
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).toHaveBeenCalledTimes(1);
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

    requests[1].next([
      Object.assign(new Crag(), { slug: 'crag-1', name: 'Name' }),
    ]);
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      content: true,
      empty: false,
    });
  });
});
