import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AscentListComponent } from '../../ascent/ascent-list/ascent-list.component';
import { UsersService } from '../../../services/crud/users.service';
import { TranslocoService } from '@jsverse/transloco';
import { ActivatedRoute, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { Title } from '@angular/platform-browser';
import { User } from '../../../models/user';

import { EMPTY, throwError } from 'rxjs';
import { catchError, take } from 'rxjs/operators';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { AscentListSkeletonComponent } from '../../ascent/ascent-list-skeleton/ascent-list-skeleton.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-user-ascents',
  imports: [
    AscentListComponent,
    AscentListSkeletonComponent,
    LoadErrorComponent,
  ],
  templateUrl: './user-ascents.component.html',
  styleUrl: './user-ascents.component.scss',
})
export class UserAscentsComponent implements OnInit {
  public readonly user = signal<User | undefined>(undefined);
  /** The user could not be loaded. */
  public readonly loadFailed = signal(false);

  private usersService = inject(UsersService);
  private translocoService = inject(TranslocoService);
  private router = inject(Router);
  private store = inject(Store);
  private title = inject(Title);
  private route = inject(ActivatedRoute);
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
          .select(selectInstanceName)
          .pipe(take(1))
          .subscribe((instanceName) => {
            this.title.setTitle(
              `${user.firstname} ${user.lastname} / ${this.translocoService.translate(marker('ascents'))} - ${instanceName}`,
            );
          });
      });
  }
}
