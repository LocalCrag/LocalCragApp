import {
  Component,
  DestroyRef,
  inject,
  OnInit,
  ViewChild,
  signal,
} from '@angular/core';
import { FormDirective } from '../../shared/forms/form.directive';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { LoadingState } from '../../../enums/loading-state';
import { MenuPage } from '../../../models/menu-page';
import { Store } from '@ngrx/store';
import { ActivatedRoute, Router } from '@angular/router';
import { MenuPagesService } from '../../../services/crud/menu-pages.service';
import { Title } from '@angular/platform-browser';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoService,
} from '@jsverse/transloco';
import { marker } from '@jsverse/transloco-keys-manager/marker';
import { catchError } from 'rxjs/operators';
import { EMPTY, forkJoin, Observable, of, throwError } from 'rxjs';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { MenuItem } from '../../../models/menu-item';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { MenuItemType } from '../../../enums/menu-item-type';

import { MenuItemPosition } from '../../../enums/menu-item-position';
import { getInstanceEquivalentFromList } from '../../../utility/array-operations';
import { reloadMenus } from '../../../ngrx/actions/core.actions';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { httpUrlValidator } from '../../../utility/validators/http-url.validator';
import { ControlGroupDirective } from '../../shared/forms/control-group.directive';
import { FormControlDirective } from '../../shared/forms/form-control.directive';
import { IfErrorDirective } from '../../shared/forms/if-error.directive';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmSelectImports } from '@spartan-ng/helm/select';
import { HlmInput } from '@spartan-ng/helm/input';
import {
  lucideNameFromPrimeIcon,
  sharedLucideIcons,
} from '../../shared/utils/prime-icon';
import { NgIcon } from '@ng-icons/core';
import { provideIcons } from '@ng-icons/core';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { lucideBan, lucideSave, lucideTrash2 } from '@ng-icons/lucide';
import { LoadingButtonComponent } from '../../shared/components/loading-button/loading-button.component';
import {
  buildMenuItemTree,
  descendantIds,
  flattenMenuItemTree,
} from '../../../utility/menu-item-tree';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

@Component({
  selector: 'lc-menu-items-form',
  imports: [
    LoadingButtonComponent,
    TranslocoDirective,
    ReactiveFormsModule,
    TranslocoPipe,
    FormDirective,
    ControlGroupDirective,
    FormControlDirective,
    IfErrorDirective,
    HlmButton,
    ...HlmSelectImports,
    HlmInput,
    NgIcon,
    LoadErrorComponent,
  ],
  templateUrl: './menu-items-form.component.html',
  styleUrl: './menu-items-form.component.scss',
  providers: [
    provideIcons({ ...sharedLucideIcons, lucideBan, lucideSave, lucideTrash2 }),
  ],
})
export class MenuItemsFormComponent implements OnInit {
  private confirmDialog = inject(ConfirmDialogService);
  @ViewChild(FormDirective) formDirective: FormDirective;

  public menuItemForm: FormGroup;
  public loadingState = signal(LoadingState.LOADING);
  public loadingStates = LoadingState;
  public menuItem: MenuItem;
  public menuPages = signal<MenuPage[] | undefined>(undefined);
  public menuItems: MenuItem[] = [];
  public parentOptions = signal<MenuItem[]>([]);
  public topPosition = MenuItemPosition.TOP;
  public editMode = signal(false);
  /** The data the form is built from could not be loaded. */
  public readonly loadFailed = signal(false);
  public containerType = MenuItemType.CONTAINER;
  public types = [
    MenuItemType.CONTAINER,
    MenuItemType.MENU_PAGE,
    MenuItemType.TOPO,
    MenuItemType.ASCENTS,
    MenuItemType.RANKING,
    MenuItemType.GALLERY,
    MenuItemType.NEWS,
    MenuItemType.HISTORY,
    MenuItemType.ROCK_EXPLORER,
    MenuItemType.TOPO_QUALITY,
    MenuItemType.RATING_CONTROVERSIES,
    MenuItemType.URL,
  ];
  public positions = [MenuItemPosition.TOP, MenuItemPosition.BOTTOM];
  protected lucideNameFromPrimeIcon = lucideNameFromPrimeIcon;
  public icons = [
    marker('pi-book'),
    marker('pi-building'),
    marker('pi-calendar'),
    marker('pi-camera'),
    marker('pi-cloud'),
    marker('pi-envelope'),
    marker('pi-flag'),
    marker('pi-globe'),
    marker('pi-home'),
    marker('pi-shield'),
    marker('pi-wallet'),
    marker('pi-clock'),
    marker('pi-shopping-bag'),
    marker('pi-instagram'),
    marker('pi-youtube'),
    marker('pi-folder'),
  ];

  private destroyRef = inject(DestroyRef);
  private fb = inject(FormBuilder);
  private store = inject(Store);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private menuPagesService = inject(MenuPagesService);
  private menuItemsService = inject(MenuItemsService);
  private title = inject(Title);
  private translocoService = inject(TranslocoService);
  private pageTitleService = inject(PageTitleService);

  /**
   * Builds the form on component initialization.
   */
  ngOnInit() {
    this.loadFormData();
  }

  /**
   * Loads what the form is built from. Also called to try again after a
   * failed load.
   */
  loadFormData(): void {
    this.loadFailed.set(false);
    const menuItemId = this.route.snapshot.paramMap.get('menu-item-id');
    let menuItemRequest: Observable<MenuItem> = of(null);
    if (menuItemId) {
      menuItemRequest = this.menuItemsService.getMenuItem(menuItemId).pipe(
        catchError((e) => {
          if (e.status === 404) {
            this.router.navigate(['/not-found']);
            return EMPTY;
          }
          return throwError(() => e);
        }),
      );
    }
    forkJoin([
      menuItemRequest,
      this.menuPagesService.getMenuPages(),
      this.menuItemsService.getMenuItems(),
    ])
      .pipe(
        catchError((e) => {
          this.loadFailed.set(true);
          // An ended session is handled by the login flow, it is not an
          // error to report.
          return e.status === 401 ? EMPTY : throwError(() => e);
        }),
      )
      .subscribe(([menuItem, menuPages, menuItems]) => {
        this.menuPages.set(menuPages);
        this.menuItems = menuItems;
        this.buildForm();
        if (menuItem) {
          this.store
            .select(selectInstanceName)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((instanceName) => {
              this.title.setTitle(
                `${this.translocoService.translate(marker('editMenuItemFormBrowserTitle'))} - ${instanceName}`,
              );
            });
          this.editMode.set(true);
          this.setPageTitle();
          this.menuItemForm.disable();
          this.menuItem = menuItem;
          this.refreshParentOptions();
          this.setFormValue();
          this.loadingState.set(LoadingState.DEFAULT);
        } else {
          this.refreshParentOptions();
          this.setPageTitle();
          this.store
            .select(selectInstanceName)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe((instanceName) => {
              this.title.setTitle(
                `${this.translocoService.translate(marker('menuItemFormBrowserTitle'))} - ${instanceName}`,
              );
            });
          this.loadingState.set(LoadingState.DEFAULT);
        }
      });
  }

  private setPageTitle(): void {
    this.pageTitleService.setTitle(
      this.translocoService.translate(
        this.editMode()
          ? marker('menuItems.menuItemForm.editMenuItemTitle')
          : marker('menuItems.menuItemForm.createMenuItemTitle'),
      ),
    );
  }

  /**
   * Builds the menu item form.
   */
  private buildForm() {
    const positionParam = this.route.snapshot.paramMap.get('position');
    const position =
      positionParam === 'top' ? MenuItemPosition.TOP : MenuItemPosition.BOTTOM;
    this.menuItemForm = this.fb.group({
      type: [MenuItemType.MENU_PAGE, [Validators.required]],
      position: [position, [Validators.required]],
      menuPage: [null],
      icon: [null],
      url: [null],
      title: [null],
      parent: [null],
    });
    this.menuItemForm
      .get('type')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.setValidators();
      });
    this.menuItemForm
      .get('position')
      .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.syncParentControl();
      });
    this.setValidators();
    this.syncParentControl();
  }

  readonly translateOption = (value: string): string =>
    value ? this.translocoService.translate(value) : '';

  readonly menuPageLabel = (page: MenuPage | null): string => page?.title ?? '';

  readonly parentLabel = (item: MenuItem | null): string =>
    item ? this.menuItemOptionLabel(item) : '';

  menuItemOptionLabel(menuItem: MenuItem): string {
    const typeLabel = this.translocoService.translate(menuItem.type);
    const indent = '\u00a0\u00a0'.repeat(menuItem.depth ?? 0);
    if (menuItem.type === MenuItemType.MENU_PAGE && menuItem.menuPage) {
      return `${indent}${typeLabel} (${menuItem.menuPage.title})`;
    }
    if (
      (menuItem.type === MenuItemType.URL ||
        menuItem.type === MenuItemType.CONTAINER) &&
      menuItem.title
    ) {
      return `${indent}${typeLabel} (${menuItem.title})`;
    }
    return `${indent}${typeLabel}`;
  }

  get detachesChildren(): boolean {
    return (
      this.editMode() &&
      this.hasChildren &&
      this.menuItemForm?.get('position')?.value !== MenuItemPosition.TOP
    );
  }

  private get hasChildren(): boolean {
    if (!this.menuItem?.id) {
      return false;
    }
    return this.menuItems.some((item) => item.parentId === this.menuItem.id);
  }

  private refreshParentOptions() {
    const topItems = this.menuItems.filter(
      (item) => item.position === MenuItemPosition.TOP,
    );
    const excluded = new Set<string>();
    if (this.menuItem?.id) {
      excluded.add(this.menuItem.id);
      descendantIds(this.menuItems, this.menuItem.id).forEach((id) =>
        excluded.add(id),
      );
    }
    this.parentOptions.set(
      flattenMenuItemTree(buildMenuItemTree(topItems))
        .filter(
          (row) =>
            !excluded.has(row.item.id) && row.item.type !== MenuItemType.TOPO,
        )
        .map((row) => {
          row.item.depth = row.depth;
          row.item.selectLabel = this.menuItemOptionLabel(row.item);
          return row.item;
        }),
    );
  }

  /**
   * A container only exists to hold nested header items, so the footer is not available.
   */
  get positionOptions(): MenuItemPosition[] {
    return this.menuItemForm?.get('type')?.value === MenuItemType.CONTAINER
      ? [MenuItemPosition.TOP]
      : this.positions;
  }

  /** Nesting is header-only. Footer items keep a null parent. */
  private syncParentControl() {
    const parent = this.menuItemForm.get('parent');
    if (this.menuItemForm.get('position').value !== MenuItemPosition.TOP) {
      parent.setValue(null, { emitEvent: false });
      parent.disable({ emitEvent: false });
      return;
    }
    parent.enable({ emitEvent: false });
  }

  private setValidators() {
    if (this.menuItemForm.get('type').value === MenuItemType.MENU_PAGE) {
      this.menuItemForm.get('menuPage').setValidators([Validators.required]);
      this.menuItemForm.get('menuPage').enable();
      const menuPages = this.menuPages() ?? [];
      this.menuItemForm
        .get('menuPage')
        .setValue(menuPages.length > 0 ? menuPages[0] : null);
      this.menuItemForm
        .get('icon')
        .setValidators([Validators.required, Validators.maxLength(120)]);
      this.menuItemForm.get('icon').enable();
      this.menuItemForm.get('icon').setValue(this.icons[0]);
      this.menuItemForm.get('url').setValidators([]);
      this.menuItemForm.get('url').disable();
      this.menuItemForm.get('url').setValue(null);
      this.menuItemForm.get('title').setValidators([]);
      this.menuItemForm.get('title').disable();
      this.menuItemForm.get('title').setValue(null);
    } else if (this.menuItemForm.get('type').value === MenuItemType.URL) {
      this.menuItemForm
        .get('url')
        .setValidators([
          Validators.required,
          httpUrlValidator(),
          Validators.maxLength(120),
        ]);
      this.menuItemForm.get('url').enable();
      this.menuItemForm
        .get('title')
        .setValidators([Validators.required, Validators.maxLength(120)]);
      this.menuItemForm.get('title').enable();
      this.menuItemForm
        .get('icon')
        .setValidators([Validators.required, Validators.maxLength(120)]);
      this.menuItemForm.get('icon').enable();
      this.menuItemForm.get('icon').setValue(this.icons[0]);
      this.menuItemForm.get('menuPage').setValidators([]);
      this.menuItemForm.get('menuPage').disable();
      this.menuItemForm.get('menuPage').setValue(null);
    } else if (this.menuItemForm.get('type').value === MenuItemType.CONTAINER) {
      if (this.menuItemForm.get('position').value !== MenuItemPosition.TOP) {
        this.menuItemForm.get('position').setValue(MenuItemPosition.TOP);
      }
      this.menuItemForm
        .get('title')
        .setValidators([Validators.required, Validators.maxLength(120)]);
      this.menuItemForm.get('title').enable();
      this.menuItemForm
        .get('icon')
        .setValidators([Validators.required, Validators.maxLength(120)]);
      this.menuItemForm.get('icon').enable();
      this.menuItemForm.get('icon').setValue('pi-folder');
      this.menuItemForm.get('url').setValidators([]);
      this.menuItemForm.get('url').disable();
      this.menuItemForm.get('url').setValue(null);
      this.menuItemForm.get('menuPage').setValidators([]);
      this.menuItemForm.get('menuPage').disable();
      this.menuItemForm.get('menuPage').setValue(null);
    } else {
      this.menuItemForm.get('menuPage').setValidators([]);
      this.menuItemForm.get('menuPage').disable();
      this.menuItemForm.get('menuPage').setValue(null);
      this.menuItemForm.get('icon').setValidators([]);
      this.menuItemForm.get('icon').disable();
      this.menuItemForm.get('icon').setValue(null);
      this.menuItemForm.get('url').setValidators([]);
      this.menuItemForm.get('url').disable();
      this.menuItemForm.get('url').setValue(null);
      this.menuItemForm.get('title').setValidators([]);
      this.menuItemForm.get('title').disable();
      this.menuItemForm.get('title').setValue(null);
    }
  }

  /**
   * Sets the form value based on an input sector and enables the form afterward.
   */
  private setFormValue() {
    this.menuItemForm.enable();
    this.menuItemForm.patchValue({
      type: this.menuItem.type,
      position: this.menuItem.position,
      icon: this.menuItem.icon,
      url: this.menuItem.url,
      title: this.menuItem.title,
      menuPage: getInstanceEquivalentFromList(
        this.menuItem.menuPage,
        this.menuPages() ?? [],
      ),
      parent:
        this.parentOptions().find(
          (item) => item.id === this.menuItem.parentId,
        ) ?? null,
    });
    this.syncParentControl();
  }

  /**
   * Cancels the form.
   */
  cancel() {
    this.router.navigate(['/menu-items']);
  }

  /**
   * Saves the menu page and navigates to the menu page list.
   */
  public saveMenuItem() {
    if (this.menuItemForm.valid) {
      this.loadingState.set(LoadingState.LOADING);
      const menuItem = new MenuItem();
      menuItem.type = this.menuItemForm.get('type').value;
      menuItem.position = this.menuItemForm.get('position').value;
      menuItem.menuPage = this.menuItemForm.get('menuPage').value;
      menuItem.icon = this.menuItemForm.get('icon').value;
      menuItem.url = this.menuItemForm.get('url').value;
      menuItem.title = this.menuItemForm.get('title').value;
      menuItem.parentId = this.menuItemForm.get('parent').value?.id ?? null;
      if (this.menuItem) {
        menuItem.id = this.menuItem.id;
        this.menuItemsService.updateMenuItem(menuItem).subscribe({
          next: () => {
            this.store.dispatch(toastNotification('MENU_ITEM_UPDATED'));
            this.router.navigate(['/menu-items']);
            this.loadingState.set(LoadingState.DEFAULT);
            this.store.dispatch(reloadMenus());
          },
          error: () => this.loadingState.set(LoadingState.DEFAULT),
        });
      } else {
        this.menuItemsService.createMenuItem(menuItem).subscribe({
          next: () => {
            this.store.dispatch(toastNotification('MENU_ITEM_CREATED'));
            this.router.navigate(['/menu-items']);
            this.loadingState.set(LoadingState.DEFAULT);
            this.store.dispatch(reloadMenus());
          },
          error: () => this.loadingState.set(LoadingState.DEFAULT),
        });
      }
    } else {
      this.formDirective.markAsTouched();
    }
  }

  /**
   * Asks if the menu item should really get deleted.
   * @param event Click event.
   */
  confirmDeleteMenuItem(_event: Event) {
    this.confirmDialog.open({
      message: this.translocoService.translate(
        marker('menuItems.askReallyWantToDeleteMenuItem'),
      ),
      acceptLabel: this.translocoService.translate(
        marker('menuItems.yesDelete'),
      ),
      rejectLabel: this.translocoService.translate(
        marker('menuItems.noDontDelete'),
      ),
      destructive: true,
      accept: () => {
        this.deleteMenuItem();
      },
    });
  }

  /**
   * Deletes the menu item and navigates to the menu items list.
   */
  public deleteMenuItem() {
    this.menuItemsService.deleteMenuItem(this.menuItem).subscribe(() => {
      this.store.dispatch(toastNotification('MENU_ITEM_DELETED'));
      this.store.dispatch(reloadMenus());
      this.router.navigate(['/menu-items']);
      this.loadingState.set(LoadingState.DEFAULT);
    });
  }
}
