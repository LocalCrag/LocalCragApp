import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideMockStore } from '@ngrx/store/testing';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { EMPTY, of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';
import { Searchable } from '../../../models/searchable';
import { selectIsLoggedIn } from '../../../ngrx/selectors/auth.selectors';
import { RecentSearchHistoryService } from '../../../services/core/recent-search-history.service';
import { SearchService } from '../../../services/crud/search.service';
import { SearchDialogComponent } from './search-dialog.component';

describe('SearchDialogComponent', () => {
  let component: SearchDialogComponent;
  let search: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    search = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideMockStore({
          selectors: [{ selector: selectIsLoggedIn, value: false }],
        }),
        { provide: SearchService, useValue: { search } },
        { provide: Router, useValue: { events: EMPTY } },
        { provide: BrnDialogRef, useValue: { close: vi.fn() } },
        { provide: RecentSearchHistoryService, useValue: {} },
      ],
    }).overrideComponent(SearchDialogComponent, {
      set: { template: '', imports: [] },
    });
    component = TestBed.createComponent(
      SearchDialogComponent,
    ).componentInstance;
  });

  afterEach(() => vi.useRealTimers());

  function type(query: string) {
    component.query = query;
    component.search();
    vi.advanceTimersByTime(400);
  }

  it('lists the results and stops the spinner', () => {
    const result = Object.assign(new Searchable(), { name: 'Hin/Her' });
    search.mockReturnValue(of([result]));

    type('Hin/Her');

    expect(search).toHaveBeenCalledWith('Hin/Her');
    expect(component.searchables()).toEqual([result]);
    expect(component.loading()).toBe(false);
  });

  it('stops the spinner and drops the old results when the search fails', () => {
    search.mockReturnValue(of([new Searchable()]));
    type('first');
    search.mockReturnValue(throwError(() => new Error('failed')));

    type('second');

    expect(component.searchables()).toEqual([]);
    expect(component.loading()).toBe(false);
  });

  it('ignores a late response for an older query', () => {
    const vessel = Object.assign(new Searchable(), { name: 'Vessel' });
    const superResult = Object.assign(new Searchable(), { name: 'Super' });
    const slowResponse = new Subject<Searchable[]>();
    search
      .mockReturnValueOnce(slowResponse)
      .mockReturnValueOnce(of([superResult]));

    type('vessel');
    type('super');
    slowResponse.next([vessel]);

    expect(component.searchables()).toEqual([superResult]);
    expect(component.loading()).toBe(false);
  });

  it('ignores a late response once the query is cleared', () => {
    const slowResponse = new Subject<Searchable[]>();
    search.mockReturnValueOnce(slowResponse);

    type('vessel');
    type('');
    slowResponse.next([new Searchable()]);

    expect(component.searchables()).toEqual([]);
    expect(component.loading()).toBe(false);
  });

  it('keeps searching after a failed search', () => {
    const result = Object.assign(new Searchable(), { name: 'Second' });
    search.mockReturnValueOnce(throwError(() => new Error('failed')));
    search.mockReturnValueOnce(of([result]));

    type('first');
    type('second');

    expect(component.searchables()).toEqual([result]);
  });
});
