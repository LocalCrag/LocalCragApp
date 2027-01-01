import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideMockActions } from '@ngrx/effects/testing';
import { TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { BehaviorSubject, NEVER, of } from 'rxjs';
import type { Mock } from 'vitest';
import { MenuItemPosition } from '../../../enums/menu-item-position';
import { MenuItemType } from '../../../enums/menu-item-type';
import { MenuItem } from '../../../models/menu-item';
import { selectIsModerator } from '../../../ngrx/selectors/auth.selectors';
import {
  selectCopyrightOwner,
  selectSkippedHierarchyLayers,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { LanguageService } from '../../../services/core/language.service';
import { MenuItemsService } from '../../../services/crud/menu-items.service';
import { FooterComponent } from './footer.component';

describe('FooterComponent', () => {
  let fixture: ComponentFixture<FooterComponent>;
  let getMenuItems: Mock;
  let renderedLanguage$: BehaviorSubject<string | null>;

  function menuItem(values: Partial<MenuItem>): MenuItem {
    const item = new MenuItem();
    item.position = MenuItemPosition.BOTTOM;
    return Object.assign(item, values);
  }

  function linkTexts(): string[] {
    const links = fixture.nativeElement.querySelectorAll(
      '.footer-menu a, .footer-menu button',
    ) as NodeListOf<HTMLElement>;
    return Array.from(links).map((link) => link.textContent.trim());
  }

  beforeEach(async () => {
    renderedLanguage$ = new BehaviorSubject<string | null>('en');
    getMenuItems = vi.fn(() =>
      of([
        menuItem({ id: 'news', type: MenuItemType.NEWS }),
        menuItem({
          id: 'url',
          type: MenuItemType.URL,
          title: 'Club',
          url: 'https://example.com',
        }),
      ]),
    );
    await TestBed.configureTestingModule({
      imports: [
        FooterComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: {
            en: { menu: { news: 'News' }, footer: { cookies: 'Cookies' } },
            de: {
              menu: { news: 'Neuigkeiten' },
              footer: { cookies: 'Cookies' },
            },
          },
          translocoConfig: { availableLangs: ['en', 'de'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockActions(() => NEVER),
        provideMockStore({
          selectors: [
            { selector: selectCopyrightOwner, value: 'Owner' },
            { selector: selectSkippedHierarchyLayers, value: 0 },
            { selector: selectIsModerator, value: false },
          ],
        }),
        { provide: MenuItemsService, useValue: { getMenuItems } },
        { provide: LanguageService, useValue: { renderedLanguage$ } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(FooterComponent);
    fixture.detectChanges();
  });

  it('shows the footer menu items, including links to a URL', () => {
    expect(linkTexts()).toEqual(['News', 'Club', 'Cookies']);
  });

  it('translates the footer menu items again when the language changes', () => {
    TestBed.inject(TranslocoService).setActiveLang('de');
    renderedLanguage$.next('de');
    fixture.detectChanges();

    expect(linkTexts()).toEqual(['Neuigkeiten', 'Club', 'Cookies']);
    // The items are not loaded a second time for this.
    expect(getMenuItems).toHaveBeenCalledTimes(1);
  });
});
