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
import { Post } from '../../../models/post';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { PostsService } from '../../../services/crud/posts.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { PostFormComponent } from './post-form.component';

describe('PostFormComponent', () => {
  let fixture: ComponentFixture<PostFormComponent>;
  let component: PostFormComponent;
  let service: { getPost: Mock; createPost: Mock; updatePost: Mock };
  let navigate: Mock;

  async function render(postSlug?: string) {
    const existing = Object.assign(new Post(), {
      slug: 'the-post',
      title: 'Old',
      text: 'Old text',
    });
    service = {
      getPost: vi.fn(() => of(existing)),
      createPost: vi.fn((item: Post) => of(item)),
      updatePost: vi.fn((item: Post) => of(item)),
    };
    navigate = vi.fn();
    // The save logic is under test, not the inputs of the template.
    TestBed.overrideComponent(PostFormComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        PostFormComponent,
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
                postSlug ? { 'post-slug': postSlug } : {},
              ),
            },
          },
        },
        { provide: Router, useValue: { navigate } },
        { provide: PostsService, useValue: service },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(PostFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.postForm.patchValue({ title: 'Title', text: 'Text' });
  }

  function failure() {
    return throwError(() => new HttpErrorResponse({ status: 400 }));
  }

  it('leaves the loading state when creating fails, so saving can be retried', async () => {
    await render();
    service.createPost.mockReturnValueOnce(failure());

    component.savePost();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.savePost();

    expect(service.createPost).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith(['/news']);
  });

  it('leaves the loading state when updating fails, so saving can be retried', async () => {
    await render('existing');
    service.updatePost.mockReturnValueOnce(failure());

    component.savePost();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.savePost();

    expect(service.updatePost).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith(['/news']);
  });

  it.each([undefined, 'existing'])(
    'stops setting the browser title once it is destroyed (%s)',
    async (postSlug) => {
      await render(postSlug);
      const setTitle = vi.spyOn(TestBed.inject(Title), 'setTitle');
      const store = TestBed.inject(MockStore);

      fixture.destroy();
      store.overrideSelector(selectInstanceName, 'Renamed');
      store.refreshState();

      expect(setTitle).not.toHaveBeenCalled();
    },
  );
});

describe('PostFormComponent rendered in edit mode', () => {
  let fixture: ComponentFixture<PostFormComponent>;
  let requests: Subject<Post>[];
  let unhandledError: Mock;

  beforeEach(async () => {
    requests = [];
    // Where RxJS sends an error that no subscriber handles.
    unhandledError = vi.fn();
    config.onUnhandledError = unhandledError;
    // Only the states of the page are under test, not the form controls.
    TestBed.overrideComponent(PostFormComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [
        PostFormComponent,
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
            snapshot: { paramMap: convertToParamMap({ 'post-slug': 'x' }) },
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
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(PostFormComponent);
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

  it('offers to try again when the post to edit cannot be loaded', async () => {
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
      Object.assign(new Post(), { slug: 'x', title: 'T', text: 'X' }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ form: true, error: false });
    expect(fixture.componentInstance.postForm.enabled).toBe(true);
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

  it('opens the not-found page when the post does not exist', async () => {
    requests[0].error(new HttpErrorResponse({ status: 404 }));
    await fixture.whenStable();

    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([
      '/not-found',
    ]);
    expect(shown()).toEqual({ form: true, error: false });
  });
});
