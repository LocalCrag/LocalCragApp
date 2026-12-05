import {
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';
import { BrnCombobox } from '@spartan-ng/brain/combobox';
import { HlmComboboxImports } from '@spartan-ng/helm/combobox';
import { catchError, map, of, Subject, switchMap } from 'rxjs';
import { ObjectType } from '../../../../models/object';
import { User } from '../../../../models/user';
import { SearchService } from '../../../../services/crud/search.service';

/**
 * One field for a closed-project owner. A typed name stays as text. Choosing a
 * LocalCrag user replaces that text with a chip.
 */
@Component({
  selector: 'lc-project-owner-input',
  templateUrl: './project-owner-input.component.html',
  styleUrl: './project-owner-input.component.scss',
  encapsulation: ViewEncapsulation.None,
  imports: [...HlmComboboxImports, NgIcon],
  providers: [provideIcons({ lucideX })],
})
export class ProjectOwnerInputComponent {
  readonly user = input<User | null>(null);
  readonly name = input<string | null>(null);
  readonly placeholder = input('');
  readonly inputId = input('project-owner');
  readonly disabled = input(false);

  readonly userChange = output<User | null>();
  readonly nameChange = output<string | null>();
  readonly blurred = output<void>();

  readonly suggestions = signal<User[]>([]);

  private readonly combo = viewChild<BrnCombobox<User>>('combo');
  private readonly queryInput =
    viewChild<ElementRef<HTMLInputElement>>('query');
  private readonly queries = new Subject<string>();
  private readonly destroyRef = inject(DestroyRef);
  private readonly searchService = inject(SearchService);

  constructor() {
    this.queries
      .pipe(
        switchMap((query) => {
          const trimmed = query.trim();
          if (!trimmed) {
            return of([] as User[]);
          }
          return this.searchService.search(trimmed, ObjectType.User).pipe(
            map((results) =>
              results
                .map((result) => result.user)
                .filter((user): user is User => !!user),
            ),
            catchError(() => of([] as User[])),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((users) => this.suggestions.set(users));

    // The combobox clears its input when the panel closes. Put the typed name
    // back unless a user chip is showing.
    effect(() => {
      const input = this.queryInput()?.nativeElement;
      if (!input || this.user() || this.combo()?.isExpanded()) {
        return;
      }
      const name = this.name() ?? '';
      if (input.value !== name) {
        input.value = name;
      }
    });
  }

  userLabel = (user: User | null): string => user?.fullname ?? '';

  sameUser = (a: User | null, b: User | null): boolean => a?.id === b?.id;

  showSuggestion = (): boolean => true;

  onSearch(query: string): void {
    const expanded = this.combo()?.isExpanded() ?? false;
    if (this.user()) {
      if (!query) {
        return;
      }
      this.userChange.emit(null);
    } else if (!expanded && query === (this.name() ?? '')) {
      return;
    } else if (!query && !expanded) {
      // Closing the panel clears the query while the field still shows the name.
      // A cleared field has an empty input and should drop the name.
      const typed = this.queryInput()?.nativeElement.value ?? '';
      if (typed) {
        return;
      }
    }
    this.nameChange.emit(query || null);
    if (!query.trim()) {
      this.suggestions.set([]);
      return;
    }
    this.queries.next(query);
  }

  onUser(user: User | null): void {
    if ((user?.id ?? null) === (this.user()?.id ?? null)) {
      return;
    }
    this.userChange.emit(user);
    if (user) {
      this.nameChange.emit(null);
      this.suggestions.set([]);
    }
  }

  clearUser(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.userChange.emit(null);
    this.combo()?.resetValue();
    this.queryInput()?.nativeElement.focus();
  }

  onClosed(): void {
    setTimeout(() => {
      const input = this.queryInput()?.nativeElement;
      if (!input || this.user()) {
        return;
      }
      input.value = this.name() ?? '';
    });
  }
}
