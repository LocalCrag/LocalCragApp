import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Observable, of, throwError } from 'rxjs';
import { LoadingState } from '../../../enums/loading-state';
import { Post } from '../../../models/post';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import {
  selectBgImage,
  selectInstanceName,
} from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { LanguageService } from '../../../services/core/language.service';
import { PostsService } from '../../../services/crud/posts.service';
import { PostListComponent } from './post-list.component';

describe('PostListComponent', () => {
  let fixture: ComponentFixture<PostListComponent>;
  let component: PostListComponent;

  async function render(items: Observable<Post[]>) {
    // The loading logic is under test, not the rows of the template.
    TestBed.overrideComponent(PostListComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        PostListComponent,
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
            { selector: selectBgImage, value: null },
          ],
        }),
        { provide: PostsService, useValue: { getPosts: () => items } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        {
          provide: LanguageService,
          useValue: { renderedLanguage$: of(true) },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(PostListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('shows the loaded posts', async () => {
    const item = new Post();

    await render(of([item]));

    expect(component.posts()).toEqual([item]);
    expect(component.loading()).toBe(LoadingState.DEFAULT);
  });

  it('leaves the loading state when the posts cannot be loaded', async () => {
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
