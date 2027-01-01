import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LoadingState } from '../../../enums/loading-state';
import { MenuItemPosition } from '../../../enums/menu-item-position';
import { MenuItemType } from '../../../enums/menu-item-type';
import { MenuItem } from '../../../models/menu-item';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { PageTitleService } from '../../../services/core/page-title.service';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { MenuPagesService } from '../../../services/crud/menu-pages.service';
import { MenuItemsFormComponent } from './menu-items-form.component';

describe('MenuItemsFormComponent', () => {
  let fixture: ComponentFixture<MenuItemsFormComponent>;
  let component: MenuItemsFormComponent;
  let createMenuItem: Mock;
  let updateMenuItem: Mock;

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function render(menuItemId?: string) {
    createMenuItem = vi.fn((menuItem: MenuItem) => of(menuItem));
    updateMenuItem = vi.fn((menuItem: MenuItem) => of(menuItem));
    const existing = Object.assign(new MenuItem(), {
      id: 'item-id',
      type: MenuItemType.NEWS,
      position: MenuItemPosition.TOP,
    });
    await TestBed.configureTestingModule({
      imports: [
        MenuItemsFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({
                position: 'top',
                ...(menuItemId ? { 'menu-item-id': menuItemId } : {}),
              }),
            },
          },
        },
        {
          provide: MenuItemsService,
          useValue: {
            getMenuItems: () => of([]),
            getMenuItem: () => of(existing),
            createMenuItem,
            updateMenuItem,
          },
        },
        { provide: MenuPagesService, useValue: { getMenuPages: () => of([]) } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(MenuItemsFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('offers every menu item type', async () => {
    await render();
    expect([...component.types].sort()).toEqual(
      Object.values(MenuItemType).sort(),
    );
  });

  it.each([
    MenuItemType.ROCK_EXPLORER,
    MenuItemType.TOPO_QUALITY,
    MenuItemType.RATING_CONTROVERSIES,
  ])('creates a %s menu item without further fields', async (type) => {
    await render();
    component.menuItemForm.get('type').setValue(type);
    expect(component.menuItemForm.valid).toBe(true);

    component.saveMenuItem();

    expect(createMenuItem).toHaveBeenCalledTimes(1);
    const saved = createMenuItem.mock.calls[0][0] as MenuItem;
    expect(saved.type).toBe(type);
    expect(saved.position).toBe(MenuItemPosition.TOP);
  });

  function failure() {
    return throwError(() => new HttpErrorResponse({ status: 400 }));
  }

  it('leaves the loading state when creating fails, so saving can be retried', async () => {
    await render();
    component.menuItemForm.get('type').setValue(MenuItemType.NEWS);
    createMenuItem.mockReturnValueOnce(failure());

    component.saveMenuItem();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);

    component.saveMenuItem();

    expect(createMenuItem).toHaveBeenCalledTimes(2);
  });

  it('leaves the loading state when updating fails, so saving can be retried', async () => {
    await render('item-id');
    updateMenuItem.mockReturnValueOnce(failure());

    component.saveMenuItem();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);

    component.saveMenuItem();

    expect(updateMenuItem).toHaveBeenCalledTimes(2);
  });

  it.each([undefined, 'item-id'])(
    'stops setting the browser title once it is destroyed (%s)',
    async (menuItemId) => {
      await render(menuItemId);
      const setTitle = vi.spyOn(TestBed.inject(Title), 'setTitle');
      const store = TestBed.inject(MockStore);

      fixture.destroy();
      store.overrideSelector(selectInstanceName, 'Renamed');
      store.refreshState();

      expect(setTitle).not.toHaveBeenCalled();
    },
  );
});
