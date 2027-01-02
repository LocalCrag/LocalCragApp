import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoTestingModule,
} from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { config, of, Subject, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LoadingState } from '../../../enums/loading-state';
import { MenuPage } from '../../../models/menu-page';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { MenuPagesService } from '../../../services/crud/menu-pages.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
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

describe('MenuPagesFormComponent rendered in edit mode', () => {
  let fixture: ComponentFixture<MenuPagesFormComponent>;
  let requests: Subject<MenuPage>[];
  let unhandledError: Mock;

  beforeEach(async () => {
    requests = [];
    // Where RxJS sends an error that no subscriber handles.
    unhandledError = vi.fn();
    config.onUnhandledError = unhandledError;
    // Only the states of the page are under test, not the form controls.
    TestBed.overrideComponent(MenuPagesFormComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
        schemas: [NO_ERRORS_SCHEMA],
      },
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
              paramMap: convertToParamMap({ 'menu-page-slug': 'x' }),
            },
          },
        },
        { provide: Router, useValue: { navigate: vi.fn() } },
        {
          provide: MenuPagesService,
          useValue: {
            getMenuPage: () => {
              const request = new Subject<MenuPage>();
              requests.push(request);
              return request;
            },
          },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(MenuPagesFormComponent);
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
      error: !!element.querySelector('[data-cy="load-error"]'),
    };
  }

  it('offers to try again when the page to edit cannot be loaded', async () => {
    expect(shown()).toEqual({ form: true, error: false });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ form: false, error: true });
    // The failure is still reported.
    await vi.waitFor(() => expect(unhandledError).toHaveBeenCalledTimes(1));

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ form: true, error: false });

    requests[1].next(
      Object.assign(new MenuPage(), { slug: 'x', title: 'T', text: 'X' }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ form: true, error: false });
    expect(fixture.componentInstance.menuPageForm.enabled).toBe(true);
    expect(fixture.componentInstance.loadingState()).toBe(LoadingState.DEFAULT);
  });

  it('offers to try again after the session ended, without reporting an error', async () => {
    requests[0].error(new HttpErrorResponse({ status: 401 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ form: false, error: true });
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve));
    expect(unhandledError).not.toHaveBeenCalled();
  });

  it('opens the not-found page when the page does not exist', async () => {
    requests[0].error(new HttpErrorResponse({ status: 404 }));
    await fixture.whenStable();

    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([
      '/not-found',
    ]);
    expect(shown()).toEqual({ form: true, error: false });
  });
});
