import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LoadingState } from '../../../enums/loading-state';
import { MenuPage } from '../../../models/menu-page';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { MenuPagesService } from '../../../services/crud/menu-pages.service';
import { MenuPagesFormComponent } from './menu-pages-form.component';

describe('MenuPagesFormComponent', () => {
  let fixture: ComponentFixture<MenuPagesFormComponent>;
  let component: MenuPagesFormComponent;
  let service: {
    getMenuPage: Mock;
    createMenuPage: Mock;
    updateMenuPage: Mock;
  };
  let navigate: Mock;

  async function render(menuPageSlug?: string) {
    const existing = Object.assign(new MenuPage(), {
      slug: 'the-page',
      title: 'Old',
      text: 'Old text',
    });
    service = {
      getMenuPage: vi.fn(() => of(existing)),
      createMenuPage: vi.fn((item: MenuPage) => of(item)),
      updateMenuPage: vi.fn((item: MenuPage) => of(item)),
    };
    navigate = vi.fn();
    // The save logic is under test, not the inputs of the template.
    TestBed.overrideComponent(MenuPagesFormComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        MenuPagesFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectInstanceName, value: 'Instance' }],
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap(
                menuPageSlug ? { 'menu-page-slug': menuPageSlug } : {},
              ),
            },
          },
        },
        { provide: Router, useValue: { navigate } },
        { provide: MenuPagesService, useValue: service },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(MenuPagesFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.menuPageForm.patchValue({ title: 'Title', text: 'Text' });
  }

  function failure() {
    return throwError(() => new HttpErrorResponse({ status: 400 }));
  }

  it('leaves the loading state when creating fails, so saving can be retried', async () => {
    await render();
    service.createMenuPage.mockReturnValueOnce(failure());

    component.saveMenuPage();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveMenuPage();

    expect(service.createMenuPage).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith(['/pages']);
  });

  it('leaves the loading state when updating fails, so saving can be retried', async () => {
    await render('existing');
    service.updateMenuPage.mockReturnValueOnce(failure());

    component.saveMenuPage();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveMenuPage();

    expect(service.updateMenuPage).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith(['/pages']);
  });

  it.each([undefined, 'existing'])(
    'stops setting the browser title once it is destroyed (%s)',
    async (menuPageSlug) => {
      await render(menuPageSlug);
      const setTitle = vi.spyOn(TestBed.inject(Title), 'setTitle');
      const store = TestBed.inject(MockStore);

      fixture.destroy();
      store.overrideSelector(selectInstanceName, 'Renamed');
      store.refreshState();

      expect(setTitle).not.toHaveBeenCalled();
    },
  );
});
