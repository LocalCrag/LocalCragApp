import { HttpErrorResponse } from '@angular/common/http';
import { NO_ERRORS_SCHEMA, Pipe, PipeTransform } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  Router,
} from '@angular/router';
import { TranslocoDirective, TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { BehaviorSubject, config, of, Subject, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { Post } from '../../../models/post';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { PostsService } from '../../../services/crud/posts.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { PostDetailComponent } from './post-detail.component';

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

describe('PostDetailComponent', () => {
  let fixture: ComponentFixture<PostDetailComponent>;
  let component: PostDetailComponent;
  let paramMap: BehaviorSubject<ParamMap>;
  let getPost: Mock;
  let navigate: Mock;
  let unhandledError: Mock;

  function post(slug: string): Post {
    return Object.assign(new Post(), { slug, title: slug });
  }

  function failure(status: number) {
    return throwError(() => new HttpErrorResponse({ status }));
  }

  beforeEach(() => {
    // Where RxJS sends an error that no subscriber handles.
    unhandledError = vi.fn();
    config.onUnhandledError = unhandledError;
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  async function render() {
    paramMap = new BehaviorSubject(convertToParamMap({ 'post-slug': 'first' }));
    navigate = vi.fn();
    // The loading of the post is under test, not its text and comments.
    TestBed.overrideComponent(PostDetailComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [PostDetailComponent],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectInstanceName, value: 'Instance' }],
        }),
        { provide: ActivatedRoute, useValue: { paramMap } },
        { provide: Router, useValue: { navigate } },
        { provide: PostsService, useValue: { getPost } },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(PostDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('shows the post of the route', async () => {
    getPost = vi.fn((slug: string) => of(post(slug)));

    await render();

    expect(component.post().slug).toBe('first');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the not-found page for a missing post and still loads the next one', async () => {
    getPost = vi.fn((slug: string) => of(post(slug)));
    getPost.mockReturnValueOnce(failure(404));

    await render();

    expect(navigate).toHaveBeenCalledWith(['/not-found']);
    expect(component.post()).toBeNull();

    paramMap.next(convertToParamMap({ 'post-slug': 'second' }));

    expect(component.post().slug).toBe('second');
    await new Promise((resolve) => setTimeout(resolve));
    expect(unhandledError).not.toHaveBeenCalled();
  });

  it('still reports other failures of the post request', async () => {
    getPost = vi.fn(() => failure(500));

    await render();

    expect(navigate).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(unhandledError).toHaveBeenCalledTimes(1));
  });
});

describe('PostDetailComponent rendered', () => {
  let fixture: ComponentFixture<PostDetailComponent>;
  let requests: Subject<Post>[];
  let unhandledError: Mock;

  beforeEach(async () => {
    requests = [];
    // Where RxJS sends an error that no subscriber handles.
    unhandledError = vi.fn();
    config.onUnhandledError = unhandledError;
    // Only the states of the page are under test, not the post and comments.
    TestBed.overrideComponent(PostDetailComponent, {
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
        PostDetailComponent,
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
            paramMap: new BehaviorSubject(
              convertToParamMap({ 'post-slug': 'first' }),
            ),
          },
        },
        { provide: Router, useValue: { navigate: vi.fn() } },
        {
          provide: PostsService,
          useValue: {
            getPost: () => {
              const request = new Subject<Post>();
              requests.push(request);
              return request;
            },
          },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(PostDetailComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      error: !!element.querySelector('[data-cy="load-error"]'),
      content: !!element.querySelector('.wysiwyg-content'),
    };
  }

  it('offers to try again when the post cannot be loaded', async () => {
    expect(shown()).toEqual({ error: false, content: false });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ error: true, content: false });
    // The failure is still reported.
    await vi.waitFor(() => expect(unhandledError).toHaveBeenCalledTimes(1));

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ error: false, content: false });

    requests[1].next(Object.assign(new Post(), { slug: 'first', title: 'T' }));
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ error: false, content: true });
  });
});
