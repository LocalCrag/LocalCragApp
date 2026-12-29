import {
  ChangeDetectorRef,
  DestroyRef,
  Directive,
  inject,
  Input,
  TemplateRef,
  ViewContainerRef,
} from '@angular/core';
import { Store } from '@ngrx/store';
import {
  selectCurrentUser,
  selectIsAdmin,
  selectIsLoggedIn,
  selectIsMember,
  selectIsModerator,
  selectIsSuperadmin,
} from '../../../ngrx/selectors/auth.selectors';
import {
  selectCanContributeTopo,
  selectCanSuggest,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { User } from '../../../models/user';
import { distinctUntilChanged, map, Observable, Subscription } from 'rxjs';

@Directive({
  selector:
    // eslint-disable-next-line  @angular-eslint/directive-selector
    '[isAdmin], [isSuperadmin], [isModerator], [isLoggedIn], [isLoggedOut], [isOwnUser], [isMember], [canContributeTopo], [canSuggest]',
})
export class HasPermissionDirective {
  private templateRef = inject<TemplateRef<any>>(TemplateRef);
  private viewContainerRef = inject(ViewContainerRef);
  private store = inject(Store);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private subscription?: Subscription;
  private hasView = false;

  constructor() {
    this.destroyRef.onDestroy(() => this.subscription?.unsubscribe());
  }

  @Input()
  set isOwnUser(testUser: User | null) {
    this.watch(
      this.store.select(selectCurrentUser),
      (user) => !!testUser && !!user && testUser.id === user.id,
    );
  }

  @Input()
  set isSuperadmin(value: boolean) {
    this.watch(this.store.select(selectIsSuperadmin), (isSuperadmin) =>
      value ? isSuperadmin : !isSuperadmin,
    );
  }

  @Input()
  set isAdmin(value: boolean) {
    this.watch(this.store.select(selectIsAdmin), (isAdmin) =>
      value ? isAdmin : !isAdmin,
    );
  }

  @Input()
  set isModerator(value: boolean) {
    this.watch(this.store.select(selectIsModerator), (isModerator) =>
      value ? isModerator : !isModerator,
    );
  }

  @Input()
  set isMember(value: boolean) {
    this.watch(this.store.select(selectIsMember), (isMember) =>
      value ? isMember : !isMember,
    );
  }

  @Input()
  set isLoggedIn(value: boolean) {
    this.watch(this.store.select(selectIsLoggedIn), (isLoggedIn) =>
      value ? isLoggedIn : !isLoggedIn,
    );
  }

  /** Logged-in non-moderators who may submit line and topo image suggestions. */
  @Input()
  set canSuggest(value: boolean) {
    this.watch(this.store.select(selectCanSuggest), (canSuggest) =>
      value ? canSuggest : !canSuggest,
    );
  }

  /** Moderators, and anyone `canSuggest` matches. */
  @Input()
  set canContributeTopo(value: boolean) {
    this.watch(this.store.select(selectCanContributeTopo), (canContribute) =>
      value ? canContribute : !canContribute,
    );
  }

  @Input()
  set isLoggedOut(value: boolean) {
    this.watch(this.store.select(selectIsLoggedIn), (isLoggedIn) =>
      value ? !isLoggedIn : isLoggedIn,
    );
  }

  /**
   * Shows the template while `show` holds for the store value. Setting an
   * input again replaces the previous subscription instead of adding one.
   */
  private watch<T>(source: Observable<T>, show: (value: T) => boolean) {
    this.subscription?.unsubscribe();
    this.subscription = source
      .pipe(map(show), distinctUntilChanged())
      .subscribe((visible) => this.decideView(visible));
  }

  decideView(show: boolean) {
    if (show) {
      this.showComponent();
    } else {
      this.removeComponent();
    }
    this.cdr.markForCheck();
  }

  removeComponent(): void {
    this.viewContainerRef.clear();
    this.hasView = false;
  }

  showComponent(): void {
    if (this.hasView) {
      return;
    }
    this.viewContainerRef.createEmbeddedView(this.templateRef);
    this.hasView = true;
  }
}
