import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { Actions } from '@ngrx/effects';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { EMPTY, of } from 'rxjs';
import { MenuItem } from '../../shared/models/menu-item';
import {
  selectAuthState,
  selectCurrentUser,
  selectIsModerator,
} from '../../../ngrx/selectors/auth.selectors';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import {
  selectDarkLogoImage,
  selectGymMode,
  selectInstanceName,
  selectInstanceSettingsState,
  selectLogoImage,
  selectSkippedHierarchyLayers,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { LanguageService } from '../../../services/core/language.service';
import { ThemeService } from '../../../services/core/theme.service';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { MenuComponent } from './menu.component';

describe('MenuComponent', () => {
  function systemRouterLinks(user: {
    moderator: boolean;
    admin: boolean;
  }): unknown[] {
    TestBed.configureTestingModule({
      providers: [
        provideMockStore(),
        { provide: Actions, useValue: EMPTY },
        {
          provide: TranslocoService,
          useValue: { translate: (key: string) => key },
        },
        { provide: HlmDialogService, useValue: {} },
        {
          provide: LanguageService,
          useValue: { calculatedLanguage: 'en', renderedLanguage$: EMPTY },
        },
        { provide: ThemeService, useValue: { isDarkMode: signal(false) } },
        {
          provide: MenuItemsService,
          useValue: {
            getMenuItems: () => of([]),
            getCragMenuStructure: () => of([]),
          },
        },
      ],
    }).overrideComponent(MenuComponent, {
      set: { template: '', imports: [] },
    });
    const store = TestBed.inject(MockStore);
    const currentUser = { slug: 'user', member: true, ...user };
    store.overrideSelector(selectAuthState, { user: currentUser } as never);
    store.overrideSelector(selectCurrentUser, currentUser as never);
    store.overrideSelector(selectIsModerator, user.moderator);
    store.overrideSelector(selectIsMobile, false);
    store.overrideSelector(selectGymMode, false);
    store.overrideSelector(selectInstanceSettingsState, {
      loaded: true,
      displayUserGrades: true,
      displayUserRatings: true,
    } as never);
    store.overrideSelector(selectInstanceName, 'Instance');
    store.overrideSelector(selectLogoImage, null);
    store.overrideSelector(selectDarkLogoImage, null);
    store.overrideSelector(selectSkippedHierarchyLayers, 0);

    const fixture = TestBed.createComponent(MenuComponent);
    fixture.detectChanges();

    const systemCategory = fixture.componentInstance
      .userMenuItems()
      .find((item) => item.label === 'menu.systemCategory');
    return ((systemCategory?.items ?? []) as MenuItem[]).map(
      (item) => item.routerLink,
    );
  }

  it('should not offer the admin-only scales page to moderators', () => {
    expect(systemRouterLinks({ moderator: true, admin: false })).toEqual([
      '/pages',
      '/menu-items',
      '/suggestions',
    ]);
  });

  it('should offer the scales page to admins', () => {
    expect(systemRouterLinks({ moderator: true, admin: true })).toEqual([
      '/pages',
      '/app-alerts',
      '/admin-messages',
      '/menu-items',
      '/users',
      '/suggestions',
      '/scales',
      '/instance-settings',
    ]);
  });
});
