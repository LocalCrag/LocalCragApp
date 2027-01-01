import { TestBed } from '@angular/core/testing';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';
import { RatingControversy } from '../../../models/rating-controversy';
import { PageTitleService } from '../../../services/core/page-title.service';
import { RatingControversiesService } from '../../../services/crud/rating-controversies.service';
import { ScalesService } from '../../../services/crud/scales.service';
import { RatingControversiesPageComponent } from './rating-controversies-page.component';

class EmptyTranslocoLoader implements TranslocoLoader {
  getTranslation() {
    return of({});
  }
}

describe('RatingControversiesPageComponent', () => {
  it('loads the row that moved up after a row was dismissed', async () => {
    let serverRows = Array.from(
      { length: 45 },
      (_, i) => ({ id: `line-${i + 1}` }) as RatingControversy,
    );
    const list = vi.fn((page: number, perPage: number) => {
      const start = (page - 1) * perPage;
      return of({
        kind: 'fa',
        items: serverRows.slice(start, start + perPage),
        hasNext: start + perPage < serverRows.length,
        compareGrades: true,
        compareRatings: true,
        compareFa: true,
      });
    });
    const dismiss = vi.fn((id: string) => {
      serverRows = serverRows.filter((row) => row.id !== id);
      return of(undefined);
    });

    await TestBed.configureTestingModule({
      imports: [RatingControversiesPageComponent],
      providers: [
        provideTransloco({
          config: {
            availableLangs: ['en'],
            defaultLang: 'en',
            prodMode: true,
          },
          loader: EmptyTranslocoLoader,
        }),
        { provide: Store, useValue: { select: () => of({ user: null }) } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        { provide: ScalesService, useValue: {} },
        { provide: RatingControversiesService, useValue: { list, dismiss } },
      ],
    }).compileComponents();

    // The template is not rendered: the paging logic under test lives in the
    // component class.
    const component = TestBed.createComponent(
      RatingControversiesPageComponent,
    ).componentInstance;
    component.ngOnInit();
    expect(component.rows().length).toBe(20);

    component.dismiss(component.rows()[0]);
    component.loadNextPage();
    component.loadNextPage();
    component.loadNextPage();

    expect(component.rows().map((row) => row.id)).toEqual(
      serverRows.map((row) => row.id),
    );
    expect(component.hasNextPage).toBe(false);
  });
});
