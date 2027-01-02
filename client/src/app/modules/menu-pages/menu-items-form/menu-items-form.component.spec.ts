import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoTestingModule,
} from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { config, of, Subject, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LoadingState } from '../../../enums/loading-state';
import { MenuItemPosition } from '../../../enums/menu-item-position';
import { MenuItemType } from '../../../enums/menu-item-type';
import { MenuItem } from '../../../models/menu-item';
import { MenuPage } from '../../../models/menu-page';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { PageTitleService } from '../../../services/core/page-title.service';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { MenuPagesService } from '../../../services/crud/menu-pages.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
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

describe('MenuItemsFormComponent rendered', () => {
  let fixture: ComponentFixture<MenuItemsFormComponent>;
  let requests: Subject<MenuPage[]>[];
  let unhandledError: Mock;

  beforeEach(async () => {
    requests = [];
    // Where RxJS sends an error that no subscriber handles.
    unhandledError = vi.fn();
    config.onUnhandledError = unhandledError;
    // Only the states of the page are under test, not the form controls.
    TestBed.overrideComponent(MenuItemsFormComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
        schemas: [NO_ERRORS_SCHEMA],
      },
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
        provideMockStore({
          initialState: { instanceSettings: initialInstanceSettingsState },
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ position: 'top' }) },
          },
        },
        { provide: Router, useValue: { navigate: vi.fn() } },
        {
          provide: MenuItemsService,
          useValue: { getMenuItems: () => of([]) },
        },
        {
          provide: MenuPagesService,
          useValue: {
            getMenuPages: () => {
              const request = new Subject<MenuPage[]>();
              requests.push(request);
              return request;
            },
          },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(MenuItemsFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      form: !!element.querySelector('form'),
      actions: !!element.querySelector('.form-actions'),
      error: !!element.querySelector('[data-cy="load-error"]'),
    };
  }

  it('offers to try again when the data for the form cannot be loaded', async () => {
    expect(shown()).toEqual({ form: false, actions: true, error: false });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ form: false, actions: false, error: true });
    // The failure is still reported.
    await vi.waitFor(() => expect(unhandledError).toHaveBeenCalledTimes(1));

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ form: false, actions: true, error: false });

    requests[1].next([]);
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ form: true, actions: true, error: false });
    expect(fixture.componentInstance.loadingState()).toBe(LoadingState.DEFAULT);
  });

  it('does not report an ended session as an error', async () => {
    requests[0].error(new HttpErrorResponse({ status: 401 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ form: false, actions: false, error: true });
    await new Promise((resolve) => setTimeout(resolve));
    expect(unhandledError).not.toHaveBeenCalled();
  });
});
