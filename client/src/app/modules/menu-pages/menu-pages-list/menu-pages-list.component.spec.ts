import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Observable, of, throwError } from 'rxjs';
import { LoadingState } from '../../../enums/loading-state';
import { MenuPage } from '../../../models/menu-page';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { MenuPagesService } from '../../../services/crud/menu-pages.service';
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
