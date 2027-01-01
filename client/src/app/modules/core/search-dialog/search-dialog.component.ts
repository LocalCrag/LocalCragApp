import {
  Component,
  DestroyRef,
  HostListener,
  inject,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  MAX_SEARCH_QUERY_LENGTH,
  SearchService,
} from '../../../services/crud/search.service';
import { Searchable } from '../../../models/searchable';
import { RecentSearchHistoryService } from '../../../services/core/recent-search-history.service';

import { debounceTime, of, Subject } from 'rxjs';
import { NavigationEnd, Router } from '@angular/router';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideLoader2, lucideSearch, lucideX } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { SearchableComponent } from '../searchable/searchable.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { selectIsLoggedIn } from '../../../ngrx/selectors/auth.selectors';
import { catchError, switchMap, take } from 'rxjs/operators';

@Component({
  selector: 'lc-search-dialog',
  imports: [
    FormsModule,
    TranslocoDirective,
    NgIcon,
    HlmButton,
    HlmInputGroupImports,
    SearchableComponent,
  ],
  providers: [provideIcons({ lucideLoader2, lucideSearch, lucideX })],
  templateUrl: './search-dialog.component.html',
  styleUrl: './search-dialog.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class SearchDialogComponent {
  public query = '';
  public readonly maxQueryLength = MAX_SEARCH_QUERY_LENGTH;
  public readonly searchables = signal<Searchable[]>([]);
  public readonly recentSearchables = signal<Searchable[]>([]);
  public readonly loading = signal(false);
  private queryUpdate = new Subject<any>();

  private destroyRef = inject(DestroyRef);
  private searchService = inject(SearchService);
  private router = inject(Router);
  private ref = inject(BrnDialogRef);
  private recentSearchHistory = inject(RecentSearchHistoryService);
  private store = inject(Store);

  constructor() {
    this.store
      .select(selectIsLoggedIn)
      .pipe(take(1))
      .subscribe((isLoggedIn) => {
        if (!isLoggedIn) return;
        this.recentSearchHistory
          .getRecent()
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((recentSearchables) => {
            this.recentSearchables.set(recentSearchables);
          });
      });
    this.queryUpdate
      .pipe(
        debounceTime(400),
        // switchMap drops the request of an older query, so its late response can't replace newer results.
        switchMap(() => {
          if (!this.query) {
            return of<Searchable[]>([]);
          }
          return this.searchService.search(this.query).pipe(
            // Don't leave the spinner running or the results of an earlier query listed.
            catchError(() => of<Searchable[]>([])),
          );
        }),
      )
      .subscribe((searchables) => {
        this.searchables.set(searchables);
        this.loading.set(false);
      });
    this.router.events
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (event instanceof NavigationEnd) {
          this.ref.close();
        }
      });
  }

  /**
   * Close on Escape from this host so the search dialog always dismisses.
   */
  @HostListener('document:keydown.escape', ['$event'])
  onDocumentEscape(event: Event) {
    event.preventDefault();
    this.close();
  }

  search() {
    this.loading.set(true);
    this.queryUpdate.next(null);
  }

  close() {
    this.ref.close();
  }

  showRecentSearches(): boolean {
    return !this.query?.trim() && this.recentSearchables().length > 0;
  }

  showLiveSearchResults(): boolean {
    return !!this.query?.trim();
  }
}
