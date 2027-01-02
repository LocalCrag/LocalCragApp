import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { Title } from '@angular/platform-browser';
import { TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { EMPTY, throwError } from 'rxjs';
import { catchError, filter, switchMap, take } from 'rxjs/operators';
import { TodoListComponent } from '../../todo/todo-list/todo-list.component';
import { UsersService } from '../../../services/crud/users.service';
import { User } from '../../../models/user';
import {
  selectAuthResolved,
  selectCurrentUser,
} from '../../../ngrx/selectors/auth.selectors';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-user-todos',
  imports: [TodoListComponent, LoadErrorComponent],
  templateUrl: './user-todos.component.html',
})
export class UserTodosComponent implements OnInit {
  public readonly user = signal<User | undefined>(undefined);
  public readonly readOnly = signal(true);
  public readonly ready = signal(false);
  /** The user could not be loaded. */
  public readonly loadFailed = signal(false);

  private usersService = inject(UsersService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private store = inject(Store);
  private title = inject(Title);
  private translocoService = inject(TranslocoService);
  private destroyRef = inject(DestroyRef);

  ngOnInit() {
    this.route.parent.parent.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadUser());
  }

  /** Loads the user. Also called to try again after a failed load. */
  loadUser(): void {
    const userSlug =
      this.route.parent.parent.snapshot.paramMap.get('user-slug');
    this.ready.set(false);
    this.loadFailed.set(false);
    this.usersService
      .getUser(userSlug)
      .pipe(
        catchError((e) => {
          if (e.status === 404) {
            this.router.navigate(['/not-found']);
            return EMPTY;
          }
          this.loadFailed.set(true);
          return throwError(() => e);
        }),
      )
      .subscribe((user) => {
        this.user.set(user);
        this.store
          .select(selectAuthResolved)
          .pipe(
            filter((resolved) => resolved),
            switchMap(() => this.store.select(selectCurrentUser).pipe(take(1))),
            take(1),
          )
          .subscribe((currentUser) => {
            this.readOnly.set(currentUser?.id !== user.id);
            this.ready.set(true);
            this.store
              .select(selectInstanceName)
              .pipe(take(1))
              .subscribe((instanceName) => {
                this.title.setTitle(
                  `${user.firstname} ${user.lastname} / ${this.translocoService.translate(marker('user.todos'))} - ${instanceName}`,
                );
              });
          });
      });
  }
}
