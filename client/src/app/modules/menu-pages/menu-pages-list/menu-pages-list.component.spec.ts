import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { TranslocoDirective, TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { LoadingState } from '../../../enums/loading-state';
import { MenuPage } from '../../../models/menu-page';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { MenuPagesService } from '../../../services/crud/menu-pages.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { MenuPagesListComponent } from './menu-pages-list.component';

describe('MenuPagesListComponent', () => {
  let fixture: ComponentFixture<MenuPagesListComponent>;
  let component: MenuPagesListComponent;

  async function render(items: Observable<MenuPage[]>) {
    // The loading logic is under test, not the rows of the template.
    TestBed.overrideComponent(MenuPagesListComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        MenuPagesListComponent,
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
        { provide: MenuPagesService, useValue: { getMenuPages: () => items } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(MenuPagesListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('shows the loaded pages', async () => {
    const item = new MenuPage();

    await render(of([item]));

    expect(component.menuPages()).toEqual([item]);
    expect(component.loading()).toBe(LoadingState.DEFAULT);
  });

  it('leaves the loading state when the pages cannot be loaded', async () => {
    await render(throwError(() => new HttpErrorResponse({ status: 500 })));

    expect(component.loading()).toBe(LoadingState.DEFAULT);
  });

  it('stops setting the browser title once it is destroyed', async () => {
    await render(of([]));
    const setTitle = vi.spyOn(TestBed.inject(Title), 'setTitle');
    const store = TestBed.inject(MockStore);

    fixture.destroy();
    store.overrideSelector(selectInstanceName, 'Renamed');
    store.refreshState();

    expect(setTitle).not.toHaveBeenCalled();
  });
});

describe('MenuPagesListComponent rendered', () => {
  let fixture: ComponentFixture<MenuPagesListComponent>;
  let requests: Subject<MenuPage[]>[];

  beforeEach(async () => {
    requests = [];
    // Only the states of the list are under test, not its controls and rows.
    TestBed.overrideComponent(MenuPagesListComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [
        MenuPagesListComponent,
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
    fixture = TestBed.createComponent(MenuPagesListComponent);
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

  it('offers to try again when the pages cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: 1, error: 0, empty: 0, rows: 0 });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: 0, error: 1, empty: 0, rows: 0 });

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: 1, error: 0, empty: 0, rows: 0 });

    requests[1].next([Object.assign(new MenuPage(), { slug: 'p1' })]);
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: 0, error: 0, empty: 0, rows: 1 });
  });

  it('says that there are no pages only after an empty list was loaded', async () => {
    requests[0].next([]);
    requests[0].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: 0, error: 0, empty: 1, rows: 0 });
  });
});
