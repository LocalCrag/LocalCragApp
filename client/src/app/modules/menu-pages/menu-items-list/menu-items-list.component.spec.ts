import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoTestingModule,
} from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of, Subject, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LoadingState } from '../../../enums/loading-state';
import { MenuItemPosition } from '../../../enums/menu-item-position';
import { MenuItemType } from '../../../enums/menu-item-type';
import { MenuItem } from '../../../models/menu-item';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { MenuItemsListComponent } from './menu-items-list.component';

describe('MenuItemsListComponent', () => {
  let fixture: ComponentFixture<MenuItemsListComponent>;
  let getMenuItems: Mock;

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
    getMenuItems = vi.fn(() => of(menuItems));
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
          useValue: { getMenuItems },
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

  it('leaves the loading state when the menu items cannot be loaded', () => {
    getMenuItems.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );
    const failed = TestBed.createComponent(MenuItemsListComponent);

    failed.detectChanges();

    expect(failed.componentInstance.loading()).toBe(LoadingState.DEFAULT);
  });

  it('stops setting the browser title once it is destroyed', () => {
    const setTitle = vi.spyOn(TestBed.inject(Title), 'setTitle');
    const store = TestBed.inject(MockStore);

    fixture.destroy();
    store.overrideSelector(selectInstanceName, 'Renamed');
    store.refreshState();

    expect(setTitle).not.toHaveBeenCalled();
  });
});

describe('MenuItemsListComponent rendered', () => {
  let fixture: ComponentFixture<MenuItemsListComponent>;
  let requests: Subject<MenuItem[]>[];

  beforeEach(async () => {
    requests = [];
    // Only the states of the list are under test, not its controls and rows.
    TestBed.overrideComponent(MenuItemsListComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [
        MenuItemsListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            { selector: selectIsMobile, value: false },
            { selector: selectInstanceName, value: 'Instance' },
          ],
        }),
        {
          provide: MenuItemsService,
          useValue: {
            getMenuItems: () => {
              const request = new Subject<MenuItem[]>();
              requests.push(request);
              return request;
            },
          },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(MenuItemsListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: element.querySelectorAll('lc-menu-list-skeleton').length,
      error: element.querySelectorAll('[data-cy="load-error"]').length,
      empty: element.querySelectorAll('[hlmAlert]:not([variant])').length,
      rows: element.querySelectorAll('.col-span-12').length,
    };
  }

  it('offers to try again when the menu items cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: 2, error: 0, empty: 0, rows: 0 });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: 0, error: 1, empty: 0, rows: 0 });

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: 2, error: 0, empty: 0, rows: 0 });

    requests[1].next([
      Object.assign(new MenuItem(), {
        id: 'top',
        type: MenuItemType.URL,
        position: MenuItemPosition.TOP,
        orderIndex: 0,
      }),
    ]);
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: 0, error: 0, empty: 1, rows: 1 });
  });

  it('says that there are no menu items only after an empty list was loaded', async () => {
    requests[0].next([]);
    requests[0].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: 0, error: 0, empty: 2, rows: 0 });
  });
});
