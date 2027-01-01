import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';
import type { Mock } from 'vitest';
import { MenuItemPosition } from '../../../enums/menu-item-position';
import { MenuItemType } from '../../../enums/menu-item-type';
import { MenuItem } from '../../../models/menu-item';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { PageTitleService } from '../../../services/core/page-title.service';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { MenuPagesService } from '../../../services/crud/menu-pages.service';
import { MenuItemsFormComponent } from './menu-items-form.component';

describe('MenuItemsFormComponent', () => {
  let fixture: ComponentFixture<MenuItemsFormComponent>;
  let component: MenuItemsFormComponent;
  let createMenuItem: Mock;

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

  async function render() {
    createMenuItem = vi.fn((menuItem: MenuItem) => of(menuItem));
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
            snapshot: { paramMap: convertToParamMap({ position: 'top' }) },
          },
        },
        {
          provide: MenuItemsService,
          useValue: { getMenuItems: () => of([]), createMenuItem },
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
});
