import { HttpErrorResponse } from '@angular/common/http';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslocoDirective, TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of, Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { PageTitleService } from '../../../services/core/page-title.service';
import {
  SuggestionLine,
  SuggestionsService,
} from '../../../services/crud/suggestions.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { SuggestionListComponent } from './suggestion-list.component';

describe('SuggestionListComponent', () => {
  let fixture: ComponentFixture<SuggestionListComponent>;
  let component: SuggestionListComponent;
  let service: { getQueue: Mock; publishLine: Mock };

  function line(slug: string): SuggestionLine {
    return { id: slug, slug, name: slug, linePaths: [] } as SuggestionLine;
  }

  async function render(queryParams: Record<string, string>) {
    service = {
      getQueue: vi.fn(() =>
        of({ lines: [line('deep-linked'), line('other')], topoImages: [] }),
      ),
      publishLine: vi.fn(() => of(null)),
    };
    // The review flow is under test, not the previews and dialog of the template.
    TestBed.overrideComponent(SuggestionListComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        SuggestionListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        { provide: SuggestionsService, useValue: service },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(queryParams) },
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(SuggestionListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('opens the review dialog of the deep-linked suggestion on load', async () => {
    await render({ line: 'deep-linked' });

    expect(component.dialogVisible()).toBe(true);
  });

  it('does not re-open the deep-linked dialog after reviewing another suggestion', async () => {
    await render({ line: 'deep-linked' });
    component.dialogVisible.set(false);

    component.openReview({
      kind: 'line',
      item: component.lines()[1],
      action: 'publish',
    });
    component.confirm();

    expect(service.publishLine).toHaveBeenCalledWith('other', null);
    expect(service.getQueue).toHaveBeenCalledTimes(2);
    // The deep-linked suggestion is still pending in the reloaded queue.
    expect(component.lines().map((item) => item.slug)).toContain('deep-linked');
    expect(component.dialogVisible()).toBe(false);
  });
});

describe('SuggestionListComponent rendered', () => {
  let fixture: ComponentFixture<SuggestionListComponent>;
  let requests: Subject<{ lines: SuggestionLine[]; topoImages: [] }>[];

  beforeEach(async () => {
    requests = [];
    // Only the states of the page are under test, not the suggestions.
    TestBed.overrideComponent(SuggestionListComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [
        SuggestionListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        {
          provide: SuggestionsService,
          useValue: {
            getQueue: () => {
              const request = new Subject<{
                lines: SuggestionLine[];
                topoImages: [];
              }>();
              requests.push(request);
              return request;
            },
          },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(SuggestionListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: !!element.querySelector('lc-list-skeleton'),
      error: !!element.querySelector('[data-cy="load-error"]'),
      empty: !!element.querySelector('[hlmAlert]:not([variant])'),
      sections: element.querySelectorAll('section').length,
    };
  }

  it('offers to try again when the queue cannot be loaded', async () => {
    const loading = { skeleton: true, error: false, empty: false, sections: 0 };
    expect(shown()).toEqual(loading);

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: true,
      empty: false,
      sections: 0,
    });

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual(loading);

    requests[1].next({
      lines: [
        { id: 'l1', slug: 'l1', name: 'Line', linePaths: [] } as SuggestionLine,
      ],
      topoImages: [],
    });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: false,
      sections: 1,
    });
  });

  it('says that the queue is empty only after an empty queue was loaded', async () => {
    requests[0].next({ lines: [], topoImages: [] });
    requests[0].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: true,
      sections: 0,
    });
  });
});
