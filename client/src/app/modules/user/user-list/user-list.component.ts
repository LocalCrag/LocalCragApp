import {
  Component,
  OnInit,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LoadingState } from '../../../enums/loading-state';
import { forkJoin } from 'rxjs';
import { Store } from '@ngrx/store';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import {
  selectCurrentUser,
  selectIsAdmin,
} from '../../../ngrx/selectors/auth.selectors';
import { User } from '../../../models/user';
import {
  UsersService,
  type UserListPageQuery,
} from '../../../services/crud/users.service';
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
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowDown,
  lucideArrowUp,
  lucideChevronsUpDown,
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
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmPaginationImports } from '@spartan-ng/helm/pagination';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import {
  columnVisibilityFeature,
  createColumnHelper,
  createSortedRowModel,
  injectTable,
  isFunction,
  type Row,
  rowSortingFeature,
  type SortingState,
  sortFn_alphanumeric,
  tableFeatures,
} from '@tanstack/angular-table';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

const userTableFeatures = tableFeatures({
  columnVisibilityFeature,
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric },
});

type UserTableFeatures = typeof userTableFeatures;

const columnHelper = createColumnHelper<UserTableFeatures, User>();

type UserRoleFilter =
  'all' | 'superadmin' | 'admin' | 'moderator' | 'member' | 'user';

function highestRole(user: User): Exclude<UserRoleFilter, 'all'> {
  if (user.superadmin) {
    return 'superadmin';
  }
  if (user.admin) {
    return 'admin';
  }
  if (user.moderator) {
    return 'moderator';
  }
  if (user.member) {
    return 'member';
  }
  return 'user';
}

function roleRank(user: User): number {
  switch (highestRole(user)) {
    case 'superadmin':
      return 4;
    case 'admin':
      return 3;
    case 'moderator':
      return 2;
    case 'member':
      return 1;
    default:
      return 0;
  }
}

function sortByNumber(
  rowA: Row<UserTableFeatures, User>,
  rowB: Row<UserTableFeatures, User>,
  columnId: string,
) {
  const left = Number(rowA.getValue(columnId) ?? 0);
  const right = Number(rowB.getValue(columnId) ?? 0);
  if (left === right) {
    return 0;
  }
  return left > right ? 1 : -1;
}

function sortByTime(
  rowA: Row<UserTableFeatures, User>,
  rowB: Row<UserTableFeatures, User>,
  columnId: string,
) {
  const leftValue = rowA.getValue(columnId) as Date | null;
  const rightValue = rowB.getValue(columnId) as Date | null;
  const left =
    leftValue instanceof Date ? leftValue.getTime() : Number.NEGATIVE_INFINITY;
  const right =
    rightValue instanceof Date
      ? rightValue.getTime()
      : Number.NEGATIVE_INFINITY;
  if (left === right) {
    return 0;
  }
  return left > right ? 1 : -1;
}

const userColumns = columnHelper.columns([
  columnHelper.accessor('fullname', { id: 'name' }),
  columnHelper.accessor((user) => roleRank(user), {
    id: 'role',
    sortFn: sortByNumber,
  }),
  columnHelper.accessor('lastSeenAt', {
    id: 'lastSeen',
    sortFn: sortByTime,
    sortDescFirst: true,
  }),
  columnHelper.accessor('ascentCount', {
    id: 'ascents',
    sortFn: sortByNumber,
    sortDescFirst: true,
  }),
  columnHelper.accessor('commentCount', {
    id: 'comments',
    sortFn: sortByNumber,
    sortDescFirst: true,
  }),
  columnHelper.accessor('galleryUploadCount', {
    id: 'gallery',
    sortFn: sortByNumber,
    sortDescFirst: true,
  }),
  columnHelper.accessor('reactionCount', {
    id: 'reactions',
    sortFn: sortByNumber,
    sortDescFirst: true,
  }),
  columnHelper.display({ id: 'actions', enableSorting: false }),
]);

@Component({
  selector: 'lc-user-list',
  imports: [
    ...HlmDropdownMenuImports,
    ...HlmTableImports,
    ...HlmPaginationImports,
    TranslocoDirective,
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
    ...HlmSelectImports,
    NgIcon,
    LoadErrorComponent,
  ],
  templateUrl: './user-list.component.html',
  styleUrl: './user-list.component.scss',
  providers: [
    provideIcons({
      lucideArrowDown,
      lucideArrowUp,
      lucideChevronsUpDown,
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
  /**
   * Keys built at runtime, listed for transloco-keys-manager:
   * t(users.list.columnUser)
   * t(users.list.columnRole)
   * t(users.list.columnLastSeen)
   * t(users.list.columnAscents)
   * t(users.list.columnComments)
   * t(users.list.columnGallery)
   * t(users.list.columnReactions)
   */
  readonly columnLabelKey: Record<string, string> = {
    name: 'columnUser',
    role: 'columnRole',
    lastSeen: 'columnLastSeen',
    ascents: 'columnAscents',
    comments: 'columnComments',
    gallery: 'columnGallery',
    reactions: 'columnReactions',
  };
  readonly countColumnIds = new Set([
    'ascents',
    'comments',
    'gallery',
    'reactions',
  ]);

  public readonly users = signal<User[]>([]);
  public readonly total = signal(0);
  public readonly currentPage = signal(1);
  public readonly pageSize = signal(20);
  public searchQuery = '';
  public readonly roleFilter = signal<UserRoleFilter>('all');
  private readonly appliedSearch = signal('');
  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private requestId = 0;
  readonly roleFilterOptions: UserRoleFilter[] = [
    'all',
    'superadmin',
    'admin',
    'moderator',
    'member',
    'user',
  ];
  private readonly roleFilterTranslateKey: Record<UserRoleFilter, string> = {
    all: marker('users.list.roleFilterAll'),
    superadmin: marker('users.list.roleFilterSuperadmin'),
    admin: marker('users.list.roleFilterAdmin'),
    moderator: marker('users.list.roleFilterModerator'),
    member: marker('users.list.roleFilterMember'),
    user: marker('users.list.roleFilterUser'),
  };
  roleFilterLabel = (value: UserRoleFilter | null): string =>
    this.translocoService.translate(
      this.roleFilterTranslateKey[value ?? 'all'],
    );
  public readonly loading = signal(LoadingState.LOADING);
  /** The users could not be loaded and there are none to show. */
  public readonly loadFailed = signal(false);
  public loadingStates = LoadingState;
  public readonly currentUser = signal<User | undefined>(undefined);
  public userActionItems: MenuItem[] = [];

  private readonly sorting = signal<SortingState>([
    { id: 'name', desc: false },
  ]);
  protected readonly table = injectTable(() => ({
    features: userTableFeatures,
    columns: userColumns,
    data: this.users(),
    getRowId: (user: User) => user.id,
    onSortingChange: (updater) => {
      if (isFunction(updater)) {
        this.sorting.update(updater);
      } else {
        this.sorting.set(updater);
      }
      this.currentPage.set(1);
    },
    state: {
      sorting: this.sorting(),
    },
  }));

  private isAdmin = false;
  private clickedUser: User | null = null;
  private usersService = inject(UsersService);
  private store = inject(Store);
  private translocoService = inject(TranslocoService);
  private pageTitleService = inject(PageTitleService);
  private dialogService = inject(HlmDialogService);
  private rightsDialogRef: BrnDialogRef | undefined;
  private readonly pageLoad = effect(() => {
    const query = this.currentQuery();
    untracked(() => this.fetchUsers(query));
  });

  ngOnInit() {
    this.pageTitleService.setTitle(
      this.translocoService.translate(marker('users.list.userListTitle')),
    );
    forkJoin([
      this.store.select(selectCurrentUser).pipe(take(1)),
      this.store.select(selectIsAdmin).pipe(take(1)),
    ]).subscribe(([currentUser, isAdmin]) => {
      this.currentUser.set(currentUser);
      this.isAdmin = isAdmin;
    });
  }

  refreshData() {
    this.fetchUsers(this.currentQuery());
  }

  onSearchChange(query: string) {
    this.searchQuery = query;
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.appliedSearch.set(query.trim());
      this.currentPage.set(1);
    }, 300);
  }

  onRoleFilterChange(role: UserRoleFilter) {
    this.roleFilter.set(role);
    this.currentPage.set(1);
  }

  onPageChange(page: number) {
    this.currentPage.set(page);
  }

  onPageSizeChange(pageSize: number) {
    this.pageSize.set(pageSize);
    this.currentPage.set(1);
  }

  hasActiveFilter(): boolean {
    return this.searchQuery.trim().length > 0 || this.roleFilter() !== 'all';
  }

  private currentQuery(): UserListPageQuery {
    const sort = this.sorting()[0];
    return {
      page: this.currentPage(),
      perPage: this.pageSize(),
      q: this.appliedSearch(),
      role: this.roleFilter(),
      sort: sort?.id ?? 'name',
      order: sort?.desc ? 'desc' : 'asc',
    };
  }

  private fetchUsers(query: UserListPageQuery) {
    const requestId = ++this.requestId;
    if (query.page === 1) {
      this.users.set([]);
      this.total.set(0);
    }
    this.loading.set(LoadingState.LOADING);
    this.loadFailed.set(false);
    this.usersService.getUserPage(query).subscribe({
      next: (page) => {
        if (requestId !== this.requestId) {
          return;
        }
        this.users.set(page.items);
        this.total.set(page.total);
        this.loading.set(LoadingState.DEFAULT);
      },
      error: () => {
        if (requestId !== this.requestId) {
          return;
        }
        this.loading.set(LoadingState.DEFAULT);
        this.loadFailed.set(!this.users().length);
      },
    });
  }

  isCountColumn(columnId: string): boolean {
    return this.countColumnIds.has(columnId);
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
        visible: user.activated,
        command: () => {
          this.openRightsDialog(user);
        },
      },
      {
        icon: 'pi pi-fw pi-shield',
        label: this.translocoService.translate(
          marker('usersMenu.clearAuthenticator'),
        ),
        // Own authenticator is turned off in account settings, which ask for the password.
        visible:
          this.isAdmin &&
          user.totpEnabled &&
          user.id !== this.currentUser()?.id,
        command: () => {
          this.confirmClearAuthenticator(user);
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

  resendUserCreatedMail(user: User) {
    this.usersService.resendUserCreateMail(user).subscribe(() => {
      this.store.dispatch(toastNotification('CREATE_USER_MAIL_SENT'));
    });
  }

  confirmClearAuthenticator(user: User) {
    this.confirmDialog.open({
      title: this.translocoService.translate(
        marker('users.askClearAuthenticatorTitle'),
      ),
      message: this.translocoService.translate(
        marker('users.askClearAuthenticator'),
        { username: user.fullname },
      ),
      acceptLabel: this.translocoService.translate(
        marker('users.yesClearAuthenticator'),
      ),
      rejectLabel: this.translocoService.translate(
        marker('users.noDontDelete'),
      ),
      destructive: true,
      accept: () => {
        this.usersService.clearAuthenticator(user).subscribe(() => {
          this.store.dispatch(toastNotification('AUTHENTICATOR_CLEARED'));
          this.refreshData();
        });
      },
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
}
