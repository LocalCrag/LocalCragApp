import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';
import { MenuItemPosition } from '../../../enums/menu-item-position';
import { MenuItemType } from '../../../enums/menu-item-type';
import { MenuItem } from '../../../models/menu-item';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { MenuItemsListComponent } from './menu-items-list.component';

describe('MenuItemsListComponent', () => {
  let fixture: ComponentFixture<MenuItemsListComponent>;

  function menuItem(values: Partial<MenuItem>): MenuItem {
    return Object.assign(new MenuItem(), values);
  }

  beforeEach(async () => {
    const menuItems = [
      menuItem({
        id: 'top-url',
        type: MenuItemType.URL,
        position: MenuItemPosition.TOP,
        title: 'Header link',
        url: 'https://example.com/top',
        orderIndex: 0,
      }),
      menuItem({
        id: 'bottom-url',
        type: MenuItemType.URL,
        position: MenuItemPosition.BOTTOM,
        title: 'Footer link',
        url: 'https://example.com/bottom',
        orderIndex: 0,
      }),
    ];
    await TestBed.configureTestingModule({
      imports: [
        MenuItemsListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: { URL: 'URL' } },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          selectors: [
            { selector: selectIsMobile, value: false },
            { selector: selectInstanceName, value: 'Instance' },
          ],
        }),
        {
          provide: MenuItemsService,
          useValue: { getMenuItems: vi.fn(() => of(menuItems)) },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(MenuItemsListComponent);
    fixture.detectChanges();
  });

  it('shows the title of URL items in the header and in the footer list', () => {
    const text = (fixture.nativeElement as HTMLElement).textContent;

    expect(text).toContain('(Header link)');
    expect(text).toContain('(Footer link)');
  });
});
