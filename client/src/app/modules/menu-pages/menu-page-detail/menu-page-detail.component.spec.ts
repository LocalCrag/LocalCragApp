import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of, Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { MenuPage } from '../../../models/menu-page';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { MenuPagesService } from '../../../services/crud/menu-pages.service';
import { MenuPageDetailComponent } from './menu-page-detail.component';

describe('MenuPageDetailComponent', () => {
  let fixture: ComponentFixture<MenuPageDetailComponent>;
  let requests: Subject<MenuPage>[];
  let navigate: Mock;

  beforeEach(async () => {
    requests = [];
    navigate = vi.fn();
    const paramMap = convertToParamMap({ 'menu-page-slug': 'imprint' });
    await TestBed.configureTestingModule({
      imports: [
        MenuPageDetailComponent,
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
          useValue: { paramMap: of(paramMap), snapshot: { paramMap } },
        },
        { provide: Router, useValue: { navigate } },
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
    fixture = TestBed.createComponent(MenuPageDetailComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: !!element.querySelector('[hlmSkeleton]'),
      error: !!element.querySelector('[data-cy="load-error"]'),
      content: !!element.querySelector('.wysiwyg-content'),
    };
  }

  it('offers to try again when the page cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: true, content: false });
    expect(navigate).not.toHaveBeenCalled();

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: true, error: false, content: false });

    requests[1].next(
      Object.assign(new MenuPage(), { title: 'Imprint', text: '<p>Text</p>' }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
  });

  it('opens the not-found page when the page does not exist', async () => {
    requests[0].error(new HttpErrorResponse({ status: 404 }));
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledWith(['not-found']);
    expect(shown().error).toBe(false);
  });
});
