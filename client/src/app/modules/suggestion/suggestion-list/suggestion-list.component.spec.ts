import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';
import type { Mock } from 'vitest';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { PageTitleService } from '../../../services/core/page-title.service';
import {
  SuggestionLine,
  SuggestionsService,
} from '../../../services/crud/suggestions.service';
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
