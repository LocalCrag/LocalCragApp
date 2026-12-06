import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  HostListener,
  OnInit,
  signal,
  ViewChild,
  ViewEncapsulation,
  inject,
  DestroyRef,
} from '@angular/core';
import { select, Store } from '@ngrx/store';
import { combineLatest, forkJoin, Observable } from 'rxjs';
import {
  selectAuthState,
  selectCurrentUser,
  selectIsModerator,
} from '../../../ngrx/selectors/auth.selectors';
import {
  cleanupCredentials,
  logout,
  newAuthCredentials,
} from 'src/app/ngrx/actions/auth.actions';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { take, map } from 'rxjs/operators';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import { Actions, ofType } from '@ngrx/effects';
import { reloadMenus } from '../../../ngrx/actions/core.actions';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { MenuItem as NavMenuItem } from '../../../models/menu-item';
import { MenuItemPosition } from '../../../enums/menu-item-position';
import { MenuItemType } from '../../../enums/menu-item-type';
import { nestHeaderMenuItems } from '../../../utility/menu-item-tree';
import { isModeratorOnlyMenuItem } from '../../../utility/menu-item-visibility';
import { MenuItem } from '../../shared/models/menu-item';
import { Crag } from '../../../models/crag';
import {
  selectInstanceName,
  selectDarkLogoImage,
  selectLogoImage,
  selectSkippedHierarchyLayers,
  selectGymMode,
  selectInstanceSettingsState,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { effectiveLogoImage } from '../../../utility/instance-settings-theme';
import { ThemeService } from '../../../services/core/theme.service';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChartColumn,
  lucideCircleAlert,
  lucideCircleCheck,
  lucideFile,
  lucideFlag,
  lucideLogOut,
  lucideMail,
  lucideMap,
  lucideMenu,
  lucideMoon,
  lucideSearch,
  lucideSettings,
  lucideShield,
  lucideSlidersHorizontal,
  lucideSun,
  lucideTriangleAlert,
  lucideUser,
  lucideUserPen,
  lucideUsers,
} from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { File } from '../../../models/file';
import { User } from '../../../models/user';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { SearchDialogComponent } from '../search-dialog/search-dialog.component';
import { environment } from '../../../../environments/environment';
import { HeaderMenuComponent } from '../../shared/components/header-menu/header-menu.component';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { UserAvatarComponent } from '../../shared/components/user-avatar/user-avatar.component';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { LanguageSelectComponent } from '../../shared/forms/controls/language-select/language-select.component';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { LanguageCode } from '../../../utility/types/language';
import { LanguageService } from '../../../services/core/language.service';
import { NotificationBellComponent } from '../notification-bell/notification-bell.component';
import {
  MAX_NAVBAR_COLLAPSE_LEVEL,
  NAVBAR_COLLAPSE_LEVELS,
} from './navbar-collapse';
import { AuthMenuTriggerDirective } from './auth-menu-trigger.directive';

@Component({
  selector: 'lc-menu',
  templateUrl: './menu.component.html',
  styleUrls: ['./menu.component.scss'],
  encapsulation: ViewEncapsulation.None,
  providers: [
    provideIcons({
      lucideChartColumn,
      lucideCircleAlert,
      lucideCircleCheck,
      lucideFile,
      lucideFlag,
      lucideLogOut,
      lucideMail,
      lucideMap,
      lucideMenu,
      lucideMoon,
      lucideSearch,
      lucideSettings,
      lucideShield,
      lucideSlidersHorizontal,
      lucideSun,
      lucideTriangleAlert,
      lucideUser,
      lucideUserPen,
      lucideUsers,
    }),
  ],
  imports: [
    HeaderMenuComponent,
    AsyncPipe,
    RouterLink,
    TranslocoDirective,
    NgIcon,
    HlmButton,
    HlmDropdownMenuImports,
    UserAvatarComponent,
    HasPermissionDirective,
    FormControlDirective,
    LanguageSelectComponent,
    ReactiveFormsModule,
    FormsModule,
    NotificationBellComponent,
    AuthMenuTriggerDirective,
  ],
})
export class MenuComponent implements OnInit, AfterViewInit {
  @ViewChild(HeaderMenuComponent)
  headerMenu?: HeaderMenuComponent;

  readonly items = signal<MenuItem[]>([]);
  readonly userMenuItems = signal<MenuItem[]>([]);
  isMobile$: Observable<boolean>;
  logoImage$: Observable<File>;
  instanceName$: Observable<string>;
  currentUser$: Observable<User>;
  skippedHierarchyLayers$: Observable<number>;
  language: LanguageCode;
  /**
   * How many optional header controls are currently hidden (0 = all visible).
   * Recomputed from scratch on resize and layout changes; see `reconcileNavbarOverflow()`.
   */
  readonly navbarCollapseLevel = signal(0);

  /** Threshold constants for `showNavbarElement()` in the template. */
  readonly navbarCollapseLevels = NAVBAR_COLLAPSE_LEVELS;

  private menuItemsService = inject(MenuItemsService);
  private translocoService = inject(TranslocoService);
  private dialogService = inject(HlmDialogService);
  private actions = inject(Actions);
  private store = inject(Store);
  private languageService = inject(LanguageService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  readonly themeService = inject(ThemeService);
  private readonly isDarkMode$ = toObservable(this.themeService.isDarkMode);
  private navbarResizeObserver?: ResizeObserver;
  private isReconcilingNavbarOverflow = false;

  ngOnInit() {
    this.logoImage$ = combineLatest([
      this.store.select(selectLogoImage),
      this.store.select(selectDarkLogoImage),
      this.isDarkMode$,
    ]).pipe(
      map(([logo, darkLogo, isDarkMode]) =>
        effectiveLogoImage(logo, darkLogo, isDarkMode),
      ),
    );
    this.instanceName$ = this.store.pipe(select(selectInstanceName));
    this.isMobile$ = this.store.pipe(select(selectIsMobile));
    this.currentUser$ = this.store.pipe(select(selectCurrentUser));
    this.skippedHierarchyLayers$ = this.store.select(
      selectSkippedHierarchyLayers,
    );
    this.language = this.languageService.calculatedLanguage;
    this.buildMenu();
    this.buildUserMenu();

    // Recompute menus whenever the rendered language changes.
    this.languageService.renderedLanguage$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((rendered) => {
        if (!rendered) return;
        // update two-letter language selector for the UI (strip possible -gym suffix)
        this.language = rendered.split('-')[0] as LanguageCode;
        this.cdr.markForCheck();
        this.recomputeMenus();
      });

    // Also recompute menus when core actions update menus or auth credentials change.
    this.actions
      .pipe(
        ofType(reloadMenus, newAuthCredentials, cleanupCredentials),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((action) => {
        // Prevent loading menus if new credentials come from token refresh
        if (
          action.type === newAuthCredentials.type &&
          !action.initialCredentials
        ) {
          return;
        }
        this.recomputeMenus();
      });
  }

  ngAfterViewInit() {
    this.reconcileNavbarOverflow();
    if (!window.ResizeObserver || !this.headerMenu) {
      return;
    }
    this.navbarResizeObserver = new ResizeObserver(() => {
      this.reconcileNavbarOverflow();
    });
    this.navbarResizeObserver.observe(
      this.headerMenu.elementRef.nativeElement as HTMLElement,
    );
    this.destroyRef.onDestroy(() => this.navbarResizeObserver?.disconnect());
  }

  @HostListener('window:resize')
  onWindowResize() {
    this.reconcileNavbarOverflow();
  }

  /** Whether an optional header control should render at the current collapse level. */
  showNavbarElement(threshold: number): boolean {
    return this.navbarCollapseLevel() < threshold;
  }

  /**
   * Fits the top navigation to the available width using a two-stage collapse strategy.
   *
   * **Stage 1 — link menu:** Try the full horizontal link menu first
   * (`overflowDetected = false`). If the menubar overflows, collapse the dynamic
   * nav links into the burger menu (`overflowDetected = true`). This frees horizontal
   * space without hiding search, logo, or other end-slot controls.
   *
   * **Stage 2 — optional controls:** If the menubar still overflows with the burger
   * menu, increase `navbarCollapseLevel` one step at a time, hiding elements in the
   * order defined by {@link NAVBAR_COLLAPSE_LEVELS}: theme toggle → language select →
   * notifications → search → logo.
   *
   * Each pass starts from the most expanded state so controls reappear automatically
   * when the viewport grows. A `ResizeObserver` on the menubar and window resize
   * events trigger reconciliation; auth and menu model changes schedule a pass as well.
   *
   * Projected start/end template content lives in this component, so collapse state
   * and change detection are owned here rather than in `HeaderMenuComponent`.
   */
  private reconcileNavbarOverflow() {
    if (!this.headerMenu || this.isReconcilingNavbarOverflow) {
      return;
    }

    this.isReconcilingNavbarOverflow = true;
    try {
      // Stage 1a: prefer the full horizontal link menu with all controls visible.
      this.navbarCollapseLevel.set(0);
      this.headerMenu.setOverflowDetected(false);
      this.cdr.detectChanges();

      if (!this.headerMenu.isOverflowing()) {
        return;
      }

      // Stage 1b: collapse nav links into the burger menu.
      this.headerMenu.setOverflowDetected(true);
      this.cdr.detectChanges();

      // Stage 2: hide optional controls one by one until the menubar fits.
      while (
        this.headerMenu.isOverflowing() &&
        this.navbarCollapseLevel() < MAX_NAVBAR_COLLAPSE_LEVEL
      ) {
        this.navbarCollapseLevel.update((level) => level + 1);
        this.cdr.detectChanges();
      }
    } finally {
      this.isReconcilingNavbarOverflow = false;
    }
  }

  /**
   * Recompute both the main and user menus.
   */
  private recomputeMenus() {
    this.buildMenu();
    this.buildUserMenu();
  }

  updateLanguage(language: LanguageCode) {
    this.language = language;
    this.languageService.setPreferredLanguage(language);
  }

  toggleGuestColorScheme(): void {
    this.themeService.toggleGuestColorScheme();
  }

  buildUserMenu() {
    combineLatest([
      this.store.select(selectAuthState),
      this.store.select(selectGymMode),
      this.store.select(selectInstanceSettingsState),
    ])
      .pipe(take(1))
      .subscribe(([authState, gymMode, instanceSettings]) => {
        if (authState.user) {
          const items: MenuItem[] = [];

          // Only add the system category for moderators
          if (authState.user.moderator) {
            const systemItems: MenuItem[] = [
              {
                icon: 'lucideFile',
                label: this.translocoService.translate(
                  marker('menu.menuPages'),
                ),
                routerLink: '/pages',
              },
              {
                icon: 'lucideMenu',
                label: this.translocoService.translate(marker('menu.menus')),
                routerLink: '/menu-items',
              },
              {
                icon: 'lucideSlidersHorizontal',
                label: this.translocoService.translate(marker('menu.scales')),
                routerLink: '/scales',
              },
              {
                icon: 'lucideSettings',
                label: this.translocoService.translate(
                  marker('menu.instanceSettings'),
                ),
                routerLink: '/instance-settings',
              },
            ];

            if (!gymMode) {
              const scalesIndex = systemItems.findIndex(
                (item) => item.routerLink === '/scales',
              );
              const insertAt =
                scalesIndex === -1 ? systemItems.length : scalesIndex;
              systemItems.splice(insertAt, 0, {
                icon: 'lucideFlag',
                label: this.translocoService.translate(
                  marker('menu.suggestions'),
                ),
                routerLink: '/suggestions',
              });
            }

            if (authState.user.admin) {
              systemItems.splice(2, 0, {
                icon: 'lucideUsers',
                label: this.translocoService.translate(marker('menu.users')),
                routerLink: '/users',
                routerLinkActiveOptions: { exact: true },
              });
              systemItems.splice(1, 0, {
                icon: 'lucideTriangleAlert',
                label: this.translocoService.translate(
                  marker('menu.appAlerts'),
                ),
                routerLink: '/app-alerts',
              });
              systemItems.splice(2, 0, {
                icon: 'lucideMail',
                label: this.translocoService.translate(
                  marker('menu.adminMessages'),
                ),
                routerLink: '/admin-messages',
              });
            }

            items.push({
              label: this.translocoService.translate(
                marker('menu.systemCategory'),
              ),
              items: systemItems,
            });
          }

          // Account category is always present
          const accountItems: MenuItem[] = [
            {
              icon: 'lucideUser',
              label: this.translocoService.translate(
                marker('menu.accountDetail'),
              ),
              routerLink: `/users/${authState.user.slug}`,
            },
            {
              icon: 'lucideCircleCheck',
              label: this.translocoService.translate(marker('menu.todos')),
              routerLink: `/todos`,
            },
            {
              icon: 'lucideUserPen',
              label: this.translocoService.translate(marker('menu.account')),
              routerLink: '/account',
            },
            {
              icon: 'lucideShield',
              label: this.translocoService.translate(
                marker('menu.changePassword'),
              ),
              routerLink: '/change-password',
            },
            {
              id: 'auth-menu-logout',
              label: this.translocoService.translate(marker('menu.logout')),
              icon: 'lucideLogOut',
              command: this.logout.bind(this),
            },
          ];
          items.push({
            label: this.translocoService.translate(
              marker('menu.accountCategory'),
            ),
            items: accountItems,
          });

          const toolItems: MenuItem[] = [];
          if (authState.user.member && !gymMode) {
            toolItems.push({
              icon: 'lucideMap',
              label: this.translocoService.translate(
                marker('menu.rockExplorer'),
              ),
              routerLink: '/rock-explorer',
            });
          }
          if (authState.user.member) {
            toolItems.push({
              icon: 'lucideChartColumn',
              label: this.translocoService.translate(
                marker('menu.topoQuality'),
              ),
              routerLink: '/topo-quality',
            });
          }
          const authorGradesShown =
            instanceSettings.loaded && !instanceSettings.displayUserGrades;
          const authorRatingsShown =
            instanceSettings.loaded && !instanceSettings.displayUserRatings;
          if (
            authState.user.moderator &&
            (authorGradesShown || authorRatingsShown)
          ) {
            toolItems.push({
              icon: 'lucideCircleAlert',
              label: this.translocoService.translate(
                marker('menu.ratingControversies'),
              ),
              routerLink: '/rating-controversies',
            });
          }
          if (toolItems.length > 0) {
            items.push({
              label: this.translocoService.translate(
                marker('menu.toolsCategory'),
              ),
              items: toolItems,
            });
          }

          // If the only group present is the account category, unwrap it so
          // the user menu receives a flat list of entries instead of
          // a single grouped object with a label.
          if (items.length === 1 && Array.isArray(items[0].items)) {
            this.userMenuItems.set(items[0].items as MenuItem[]);
          } else {
            this.userMenuItems.set(items);
          }
        }
        queueMicrotask(() => this.reconcileNavbarOverflow());
      });
  }

  buildMenu() {
    forkJoin([
      this.menuItemsService.getMenuItems(),
      this.menuItemsService.getCragMenuStructure(),
      this.skippedHierarchyLayers$.pipe(take(1)),
      this.store.select(selectIsModerator).pipe(take(1)),
    ]).subscribe(([menuItems, crags, skippedHierarchyLayers, isModerator]) => {
      const skippedHierarchyLayersSlug = `${environment.skippedSlug}/`.repeat(
        skippedHierarchyLayers,
      );
      const menuItemsTop = menuItems.filter(
        (menuItem) =>
          menuItem.position === MenuItemPosition.TOP &&
          (isModerator || !isModeratorOnlyMenuItem(menuItem.type)),
      );
      this.items.set(
        nestHeaderMenuItems(
          menuItemsTop,
          (menuItem) =>
            this.toPrimeMenuItem(menuItem, skippedHierarchyLayersSlug),
          this.buildCragNavigationMenu(crags),
        ) as MenuItem[],
      );
      queueMicrotask(() => this.reconcileNavbarOverflow());
    });
  }

  private toPrimeMenuItem(
    menuItem: NavMenuItem,
    skippedHierarchyLayersSlug: string,
  ): ReturnType<typeof nestHeaderMenuItems>[number] {
    switch (menuItem.type) {
      case MenuItemType.MENU_PAGE:
        return {
          label: menuItem.menuPage.title,
          icon: `pi pi-fw ${menuItem.icon}`,
          routerLink: '/pages/' + menuItem.menuPage.slug,
        };
      case MenuItemType.NEWS:
        return {
          label: this.translocoService.translate(marker('menu.news')),
          icon: 'pi pi-fw pi-megaphone',
          routerLink: '/news',
        };
      case MenuItemType.URL:
        return {
          label: menuItem.title,
          url: menuItem.url,
          icon: `pi pi-fw ${menuItem.icon}`,
        };
      case MenuItemType.CONTAINER:
        return {
          label: menuItem.title,
          icon: menuItem.icon ? `pi pi-fw ${menuItem.icon}` : undefined,
        };
      case MenuItemType.TOPO:
        return {
          label: this.translocoService.translate(marker('menu.topo')),
          icon: 'pi pi-fw pi-map',
          routerLink: '/topo/crags',
        };
      case MenuItemType.ASCENTS:
        return {
          label: this.translocoService.translate(marker('menu.ascents')),
          icon: 'pi pi-fw pi-check-square',
          routerLink: '/ascents',
        };
      case MenuItemType.RANKING:
        return {
          label: this.translocoService.translate(marker('menu.ranking')),
          icon: 'pi pi-fw pi-trophy',
          routerLink: '/ranking',
        };
      case MenuItemType.GALLERY:
        return {
          label: this.translocoService.translate(marker('menu.gallery')),
          icon: 'pi pi-fw pi-images',
          routerLink: `/topo/${skippedHierarchyLayersSlug}gallery`,
        };
      case MenuItemType.HISTORY:
        return {
          label: this.translocoService.translate(marker('menu.history')),
          icon: 'pi pi-fw pi-clock',
          routerLink: '/history',
        };
      case MenuItemType.ROCK_EXPLORER:
        return {
          label: this.translocoService.translate(marker('menu.rockExplorer')),
          icon: 'pi pi-fw pi-map',
          routerLink: '/rock-explorer',
        };
      case MenuItemType.TOPO_QUALITY:
        return {
          label: this.translocoService.translate(marker('menu.topoQuality')),
          icon: 'pi pi-fw pi-chart-bar',
          routerLink: '/topo-quality',
        };
      case MenuItemType.RATING_CONTROVERSIES:
        return {
          label: this.translocoService.translate(
            marker('menu.ratingControversies'),
          ),
          icon: 'pi pi-fw pi-exclamation-circle',
          routerLink: '/rating-controversies',
        };
    }
  }

  buildCragNavigationMenu(crags: Crag[]) {
    let cragItems = [];
    crags.map((crag) => {
      cragItems.push({
        label: crag.name,
        routerLink: `/topo/${crag.slug}/sectors`,
        slug: crag.slug,
        items: crag.sectors.map((sector) => {
          return {
            label: sector.name,
            routerLink: `/topo/${crag.slug}/${sector.slug}/areas`,
            slug: sector.slug,
            items: sector.areas.map((area) => {
              return {
                label: area.name,
                slug: area.slug,
                routerLink: `/topo/${crag.slug}/${sector.slug}/${area.slug}/topo-images`,
              };
            }),
          };
        }),
      });
    });
    while (
      cragItems.length > 0 &&
      cragItems[0].slug == environment.skippedSlug
    ) {
      // Pop skippedSlug items
      cragItems = cragItems[0].items;
    }
    return cragItems;
  }

  /**
   * Logs out the user.
   */
  logout() {
    this.store.dispatch(logout({ isAutoLogout: false, silent: false }));
  }

  openSearch() {
    this.dialogService.open(SearchDialogComponent, {
      showCloseButton: false,
      contentClass:
        'search-dialog w-[min(40rem,calc(100vw-2rem))] max-w-none sm:max-w-[40rem]',
    });
  }
}
