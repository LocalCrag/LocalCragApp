import { HttpErrorResponse } from '@angular/common/http';
import {
  ApplicationInitStatus,
  NO_ERRORS_SCHEMA,
  Pipe,
  PipeTransform,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { TranslocoDirective, TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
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
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { PostListComponent } from './post-list.component';

@Pipe({ name: 'date' })
class DateStubPipe implements PipeTransform {
  transform(): string {
    return '';
  }
}

@Pipe({ name: 'sanitizeHtml' })
class SanitizeHtmlStubPipe implements PipeTransform {
  transform(): string {
    return '';
  }
}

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

describe('PostListComponent rendered', () => {
  let fixture: ComponentFixture<PostListComponent>;
  let requests: Subject<Post[]>[];

  beforeEach(async () => {
    requests = [];
    // Only the states of the list are under test, not its controls and rows.
    TestBed.overrideComponent(PostListComponent, {
      set: {
        imports: [
          LoadErrorComponent,
          TranslocoDirective,
          DateStubPipe,
          SanitizeHtmlStubPipe,
        ],
        schemas: [NO_ERRORS_SCHEMA],
      },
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
        {
          provide: PostsService,
          useValue: {
            getPosts: () => {
              const request = new Subject<Post[]>();
              requests.push(request);
              return request;
            },
          },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        {
          provide: LanguageService,
          useValue: { renderedLanguage$: of(true) },
        },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(PostListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: element.querySelectorAll('lc-post-list-skeleton').length,
      error: element.querySelectorAll('[data-cy="load-error"]').length,
      empty: element.querySelectorAll('[hlmAlert]:not([variant])').length,
      rows: element.querySelectorAll('.col-span-12').length,
    };
  }

  it('offers to try again when the posts cannot be loaded', async () => {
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

    requests[1].next([Object.assign(new Post(), { slug: 'p1' })]);
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: 0, error: 0, empty: 0, rows: 1 });
  });

  it('says that there are no posts only after an empty list was loaded', async () => {
    requests[0].next([]);
    requests[0].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: 0, error: 0, empty: 1, rows: 0 });
  });
});
