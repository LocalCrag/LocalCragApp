import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  ParamMap,
  Router,
} from '@angular/router';
import { provideMockStore } from '@ngrx/store/testing';
import { BehaviorSubject, config, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { Post } from '../../../models/post';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { PostsService } from '../../../services/crud/posts.service';
import { PostDetailComponent } from './post-detail.component';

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
