import {
  Component,
  DestroyRef,
  inject,
  OnInit,
  TemplateRef,
  ViewChild,
  signal,
  ViewEncapsulation,
} from '@angular/core';

import { ActivatedRoute, Router, RouterOutlet } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';

interface UserDetailTab {
  label: string;
  icon: string;
  routerLink: string;
  routerLinkActiveOptions?: { exact: boolean };
  visible: boolean;
}
import { combineLatest, EMPTY, forkJoin, Subscription, throwError } from 'rxjs';
import { catchError, filter, take } from 'rxjs/operators';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { User } from '../../../models/user';
import { UsersService } from '../../../services/crud/users.service';
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { Store } from '@ngrx/store';
import {
  selectAuthResolved,
  selectCurrentUser,
} from '../../../ngrx/selectors/auth.selectors';

@Component({
  selector: 'lc-user-detail',
  imports: [RouterOutlet, UserAvatarComponent, LoadErrorComponent],
  templateUrl: './user-detail.component.html',
  styleUrl: './user-detail.component.scss',
  encapsulation: ViewEncapsulation.None,
})
export class UserDetailComponent implements OnInit {
  @ViewChild('pageTitle', { read: TemplateRef })
  pageTitleTemplate: TemplateRef<unknown>;

  public readonly user = signal<User | undefined>(undefined);
  /** The user could not be loaded. */
  public readonly loadFailed = signal(false);
  public items: UserDetailTab[];
  private userSlug: string;
  private todosTabVisible = false;
  private languageSubscription?: Subscription;

  private destroyRef = inject(DestroyRef);
  private usersService = inject(UsersService);
  private translocoService = inject(TranslocoService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private languageService = inject(LanguageService);
  private pageTitleService = inject(PageTitleService);
  private store = inject(Store);

  ngOnInit() {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.userSlug = params.get('user-slug');
        this.loadUser();
      });
  }

  /** Loads the user. Also called to try again after a failed load. */
  loadUser(): void {
    const userSlug = this.userSlug;
    this.loadFailed.set(false);
    forkJoin([
      this.usersService.getUser(userSlug).pipe(
        catchError((e) => {
          if (e.status === 404) {
            this.router.navigate(['/not-found']);
            return EMPTY;
          }
          this.loadFailed.set(true);
          return throwError(() => e);
        }),
      ),
    ]).subscribe(([user]) => {
      this.user.set(user);
      this.pageTitleService.setTitle(
        `${user.firstname} ${user.lastname}`.trim(),
        { template: this.pageTitleTemplate },
      );
      combineLatest([
        this.store.select(selectAuthResolved),
        this.store.select(selectCurrentUser),
      ])
        .pipe(
          filter(([resolved]) => resolved),
          take(1),
        )
        .subscribe(([, currentUser]) => {
          this.todosTabVisible =
            !user.todoListPrivate || currentUser?.id === user.id;
          this.buildItems(userSlug);
        });
      // One subscription per shown user, not one more for every user visited.
      this.languageSubscription?.unsubscribe();
      this.languageSubscription = this.languageService.renderedLanguage$
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((rendered) => {
          if (!rendered) return;
          this.buildItems(userSlug);
        });
    });
  }

  private buildItems(userSlug: string) {
    this.items = [
      {
        label: this.translocoService.translate(marker('user.ascents')),
        icon: 'pi pi-fw pi-check-square',
        routerLink: `/users/${userSlug}/ascents`,
        routerLinkActiveOptions: { exact: true },
        visible: true,
      },
      {
        label: this.translocoService.translate(marker('user.charts')),
        icon: 'pi pi-fw pi-chart-bar',
        routerLink: `/users/${userSlug}/charts`,
        routerLinkActiveOptions: { exact: true },
        visible: true,
      },
      {
        label: this.translocoService.translate(marker('user.gallery')),
        icon: 'pi pi-fw pi-images',
        routerLink: `/users/${userSlug}/gallery`,
        visible: true,
      },
      {
        label: this.translocoService.translate(marker('user.todos')),
        icon: 'pi pi-fw pi-list',
        routerLink: `/users/${userSlug}/todos`,
        routerLinkActiveOptions: { exact: true },
        visible: this.todosTabVisible,
      },
    ];
    this.pageTitleService.setTabs(this.items);
  }
}
