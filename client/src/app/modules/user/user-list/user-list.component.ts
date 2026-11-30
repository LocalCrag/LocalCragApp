import {
  ChangeDetectorRef,
  Component,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LoadingState } from '../../../enums/loading-state';
import { NgClass } from '@angular/common';
import { forkJoin } from 'rxjs';
import { Store } from '@ngrx/store';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import {
  selectCurrentUser,
  selectIsAdmin,
} from '../../../ngrx/selectors/auth.selectors';
import { User } from '../../../models/user';
import { UsersService } from '../../../services/crud/users.service';
import { FormsModule } from '@angular/forms';
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { UserRoleTagComponent } from '../../shared/components/user-role-tag/user-role-tag.component';
import { take } from 'rxjs/operators';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { UserListSkeletonComponent } from '../user-list-skeleton/user-list-skeleton.component';
import { DatePipe } from '../../shared/pipes/date.pipe';
import { PageTitleService } from '../../../services/core/page-title.service';
import { RouterLink } from '@angular/router';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { MenuItem } from '../../shared/models/menu-item';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmAlert, HlmAlertDescription } from '@spartan-ng/helm/alert';
import { HlmInput } from '@spartan-ng/helm/input';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import {
  lucideArrowDownAZ,
  lucideArrowDownZA,
  lucideEllipsisVertical,
  lucideInfo,
  lucideSend,
  lucideShield,
  lucideTrash,
} from '@ng-icons/lucide';
import { lucideNameFromPrimeIcon } from '../../shared/utils/prime-icon';
import {
  UserRightsDialogComponent,
  userPromotionTarget,
} from './user-rights-dialog.component';

interface SelectItem<T = any> {
  label?: string;
  value?: T;
  [key: string]: any;
}

import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';

@Component({
  selector: 'lc-user-list',
  imports: [
    ...HlmSelectImports,
    ...HlmDropdownMenuImports,
    TranslocoDirective,
    NgClass,
    FormsModule,
    UserAvatarComponent,
    UserRoleTagComponent,
    UserListSkeletonComponent,
    DatePipe,
    RouterLink,
    HlmButton,
    HlmAlert,
    HlmAlertDescription,
    HlmInput,
    NgIcon,
  ],
  templateUrl: './user-list.component.html',
  styleUrl: './user-list.component.scss',
  providers: [
    provideIcons({
      lucideArrowDownAZ,
      lucideArrowDownZA,
      lucideEllipsisVertical,
      lucideInfo,
      lucideSend,
      lucideShield,
      lucideTrash,
    }),
  ],
})
export class UserListComponent implements OnInit {
  private confirmDialog = inject(ConfirmDialogService);
  readonly menuIcon = lucideNameFromPrimeIcon;

  public users: User[] = [];
  public readonly filteredUsers = signal<User[] | null>(null);
  public searchQuery = '';
  public readonly loading = signal(LoadingState.LOADING);
  public loadingStates = LoadingState;
  public readonly sortOptions = signal<SelectItem[]>([]);
  public sortKey: SelectItem;
  public sortOrder: number;
  public sortField: string;
  public readonly currentUser = signal<User | undefined>(undefined);
  public userActionItems: MenuItem[] = [];

  private isAdmin = false;
  private clickedUser: User | null = null;
  private usersService = inject(UsersService);
  private store = inject(Store);
  private translocoService = inject(TranslocoService);
  private pageTitleService = inject(PageTitleService);
  private dialogService = inject(HlmDialogService);
  private changeDetector = inject(ChangeDetectorRef);
  private rightsDialogRef: BrnDialogRef | undefined;

  ngOnInit() {
    this.pageTitleService.setTitle(
      this.translocoService.translate(marker('users.list.userListTitle')),
    );
    this.refreshData();
  }

  refreshData() {
    forkJoin([
      this.usersService.getUsers(),
      this.store.select(selectCurrentUser).pipe(take(1)),
      this.store.select(selectIsAdmin).pipe(take(1)),
    ]).subscribe(([users, currentUser, isAdmin]) => {
      this.currentUser.set(currentUser);
      this.isAdmin = isAdmin;
      this.users = users;
      this.applyFilter();
      this.loading.set(LoadingState.DEFAULT);
      this.sortOptions.set([
        {
          icon: 'lucideArrowDownAZ',
          label: this.translocoService.translate(marker('sortAZ')),
          value: '!fullname',
        },
        {
          icon: 'lucideArrowDownZA',
          label: this.translocoService.translate(marker('sortZA')),
          value: 'fullname',
        },
      ]);
      this.sortKey = this.sortOptions()[0];
      this.changeDetector.markForCheck();
    });
  }

  onSearchChange(query: string) {
    this.searchQuery = query;
    this.applyFilter();
  }

  applyFilter() {
    const q = this.searchQuery.trim().toLocaleLowerCase();
    if (!q) {
      this.filteredUsers.set(this.users);
      return;
    }
    this.filteredUsers.set(
      this.users.filter((user) => {
        const name = (user.fullname ?? '').toLocaleLowerCase();
        const email = (user.email ?? '').toLocaleLowerCase();
        return name.includes(q) || email.includes(q);
      }),
    );
  }

  isUserActionsEnabled(user: User): boolean {
    const currentUser = this.currentUser();
    if (!currentUser || currentUser.id === user.id) {
      return false;
    }
    // Superadmins (and other admins for non-superadmin viewers): show menu disabled
    if (user.superadmin || (user.admin && !currentUser.superadmin)) {
      return false;
    }
    return true;
  }

  openUserActions(event: Event, user: User) {
    event.preventDefault();
    event.stopPropagation();
    this.clickedUser = user;
    this.userActionItems = this.buildUserActionItems();
  }

  private buildUserActionItems(): MenuItem[] {
    const user = this.clickedUser;
    if (!user) {
      return [];
    }
    return [
      {
        icon: 'pi pi-fw pi-shield',
        label: this.translocoService.translate(
          marker('usersMenu.rightsAndRoles'),
        ),
        command: () => {
          this.openRightsDialog(user);
        },
      },
      {
        icon: 'pi pi-fw pi-send',
        label: this.translocoService.translate(
          marker('usersMenu.resendUserCreatedMail'),
        ),
        visible: !user.activated,
        command: () => {
          this.resendUserCreatedMail(user);
        },
      },
      {
        icon: 'pi pi-fw pi-trash',
        label: this.translocoService.translate(marker('usersMenu.delete')),
        command: () => {
          this.confirmDeleteUser(user);
        },
        visible: this.isAdmin,
      },
    ];
  }

  /**
   * Sets the sort field and order.
   * @param event Sort change event.
   */
  onSortChange(event: any) {
    const value = event.value.value;
    if (value.indexOf('!') === 0) {
      this.sortOrder = 1;
      this.sortField = value.substring(1, value.length);
    } else {
      this.sortOrder = -1;
      this.sortField = value;
    }
  }

  resendUserCreatedMail(user: User) {
    this.usersService.resendUserCreateMail(user).subscribe(() => {
      this.store.dispatch(toastNotification('CREATE_USER_MAIL_SENT'));
    });
  }

  confirmDeleteUser(user: User) {
    this.confirmDialog.open({
      title: this.translocoService.translate(
        marker('users.askReallyWantToDeleteUserTitle'),
      ),
      message: this.translocoService.translate(
        marker('users.askReallyWantToDeleteUser'),
        { username: user.fullname },
      ),
      acceptLabel: this.translocoService.translate(marker('users.yesDelete')),
      rejectLabel: this.translocoService.translate(
        marker('users.noDontDelete'),
      ),
      destructive: true,
      accept: () => {
        this.deleteUser(user);
      },
    });
  }

  deleteUser(user: User) {
    this.usersService.deleteUser(user).subscribe(() => {
      this.store.dispatch(toastNotification('USER_DELETED'));
      this.refreshData();
    });
  }

  openRightsDialog(user: User) {
    this.rightsDialogRef?.close();
    this.rightsDialogRef = this.dialogService.open<boolean>(
      UserRightsDialogComponent,
      {
        title: this.translocoService.translate(
          marker('users.list.rightsDialogTitle'),
        ),
        contentClass: 'sm:max-w-md',
        context: {
          userId: user.id,
          role: userPromotionTarget(user),
          suggestionsEnabled: user.suggestionsEnabled,
        },
      },
    );
    this.rightsDialogRef.closed$.subscribe((saved) => {
      if (saved) {
        this.refreshData();
      }
    });
  }

  sortClientList<T>(items: T[] | null | undefined): T[] {
    if (!items || !this.sortField) {
      return items ?? [];
    }
    const direction = this.sortOrder ?? 1;
    return [...items].sort((a: any, b: any) => {
      const left = a?.[this.sortField];
      const right = b?.[this.sortField];
      if (left === right) {
        return 0;
      }
      if (left == null) {
        return 1;
      }
      if (right == null) {
        return -1;
      }
      return left > right ? direction : -direction;
    });
  }
}
