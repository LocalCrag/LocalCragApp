import {
  Component,
  DestroyRef,
  OnInit,
  signal,
  ViewEncapsulation,
  inject,
} from '@angular/core';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { MenuItemPosition } from '../../../enums/menu-item-position';
import { MenuItemType } from '../../../enums/menu-item-type';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';
import { reloadMenus } from '../../../ngrx/actions/core.actions';
import {
  cleanupCredentials,
  newAuthCredentials,
} from '../../../ngrx/actions/auth.actions';
import { forkJoin, Observable, Subscription } from 'rxjs';
import {
  selectCopyrightOwner,
  selectSkippedHierarchyLayers,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { selectIsModerator } from '../../../ngrx/selectors/auth.selectors';
import { isModeratorOnlyMenuItem } from '../../../utility/menu-item-visibility';
import { environment } from '../../../../environments/environment';
import { HlmButton } from '@spartan-ng/helm/button';
import { AsyncPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { map, switchMap, take } from 'rxjs/operators';
import { showCookieAlert } from '../../../ngrx/actions/app-level-alerts.actions';
import { openExternalUrl } from '../../../utility/open-external-url';
import { LanguageService } from '../../../services/core/language.service';

@Component({
  selector: 'lc-footer',
  templateUrl: './footer.component.html',
  styleUrls: ['./footer.component.scss'],
  encapsulation: ViewEncapsulation.None,
  imports: [HlmButton, TranslocoDirective, RouterLink, AsyncPipe],
})
export class FooterComponent implements OnInit {
  public currentYear = new Date().getFullYear();
  public readonly menuItems = signal<
    { id: string; title: string; routerLink: string; link: string }[]
  >([]);
  public copyrightOwner$: Observable<string>;
  /** Release versions are semver and keep a "v" prefix. Next builds are a build id. */
  public versionLabel = /^\d/.test(environment.version)
    ? `v${environment.version}`
    : environment.version;

  private skippedHierarchyLayers$: Observable<number>;
  private menuItemsService = inject(MenuItemsService);
  private store = inject(Store);
  private actions = inject(Actions);
  private translocoService = inject(TranslocoService);
  private languageService = inject(LanguageService);
  private menuSubscription: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.menuSubscription?.unsubscribe());
  }

  ngOnInit() {
    this.copyrightOwner$ = this.store.select(selectCopyrightOwner);
    this.skippedHierarchyLayers$ = this.store.select(
      selectSkippedHierarchyLayers,
    );
    this.buildMenu();
    this.actions
      .pipe(ofType(reloadMenus, newAuthCredentials, cleanupCredentials))
      .subscribe((action) => {
        if (
          action.type === newAuthCredentials.type &&
          !action.initialCredentials
        ) {
          return;
        }
        this.buildMenu();
      });
  }

  buildMenu() {
    this.menuSubscription?.unsubscribe();
    this.menuSubscription = forkJoin([
      this.menuItemsService.getMenuItems(),
      this.skippedHierarchyLayers$.pipe(take(1)),
      this.store.select(selectIsModerator).pipe(take(1)),
    ])
      .pipe(
        // The titles are translated here, so build them again from the loaded
        // items whenever the rendered language changes.
        switchMap((loaded) =>
          this.languageService.renderedLanguage$.pipe(map(() => loaded)),
        ),
      )
      .subscribe(([menuItems, skippedHierarchyLayers, isModerator]) => {
        const skippedHierarchyLayersSlug = `${environment.skippedSlug}/`.repeat(
          skippedHierarchyLayers,
        );
        const menuItemsBottom = menuItems.filter(
          (menuItem) =>
            menuItem.position === MenuItemPosition.BOTTOM &&
            (isModerator || !isModeratorOnlyMenuItem(menuItem.type)),
        );
        const built: {
          id: string;
          title: string;
          routerLink: string;
          link: string;
        }[] = [];
        menuItemsBottom.map((menuItem) => {
          switch (menuItem.type) {
            case MenuItemType.MENU_PAGE:
              built.push({
                id: menuItem.id,
                title: menuItem.menuPage.title,
                routerLink: '/pages/' + menuItem.menuPage.slug,
                link: null,
              });
              break;
            case MenuItemType.NEWS:
              built.push({
                id: menuItem.id,
                title: this.translocoService.translate('menu.news'),
                routerLink: '/news',
                link: null,
              });
              break;
            case MenuItemType.TOPO:
              built.push({
                id: menuItem.id,
                title: this.translocoService.translate('menu.topo'),
                routerLink: '/topo',
                link: null,
              });
              break;
            case MenuItemType.ASCENTS:
              built.push({
                id: menuItem.id,
                title: this.translocoService.translate('menu.ascents'),
                routerLink: '/ascents',
                link: null,
              });
              break;
            case MenuItemType.RANKING:
              built.push({
                id: menuItem.id,
                title: this.translocoService.translate('menu.ranking'),
                routerLink: '/ranking',
                link: null,
              });
              break;
            case MenuItemType.CONTAINER:
              break;
            case MenuItemType.URL:
              built.push({
                id: menuItem.id,
                title: menuItem.title,
                routerLink: null,
                link: menuItem.url,
              });
              break;
            case MenuItemType.GALLERY:
              built.push({
                id: menuItem.id,
                title: this.translocoService.translate('menu.gallery'),
                routerLink: `/topo/${skippedHierarchyLayersSlug}gallery`,
                link: null,
              });
              break;
            case MenuItemType.HISTORY:
              built.push({
                id: menuItem.id,
                title: this.translocoService.translate('menu.history'),
                routerLink: '/history',
                link: null,
              });
              break;
            case MenuItemType.ROCK_EXPLORER:
              built.push({
                id: menuItem.id,
                title: this.translocoService.translate('menu.rockExplorer'),
                routerLink: '/rock-explorer',
                link: null,
              });
              break;
            case MenuItemType.TOPO_QUALITY:
              built.push({
                id: menuItem.id,
                title: this.translocoService.translate('menu.topoQuality'),
                routerLink: '/topo-quality',
                link: null,
              });
              break;
            case MenuItemType.RATING_CONTROVERSIES:
              built.push({
                id: menuItem.id,
                title: this.translocoService.translate(
                  'menu.ratingControversies',
                ),
                routerLink: '/rating-controversies',
                link: null,
              });
              break;
          }
        });
        this.menuItems.set(built);
      });
  }

  openLink(link: string) {
    openExternalUrl(link);
  }

  openCookieSettings() {
    this.store.dispatch(showCookieAlert());
  }
}
