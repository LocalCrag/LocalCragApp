import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LoadingState } from '../../../enums/loading-state';
import { Post } from '../../../models/post';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { PostsService } from '../../../services/crud/posts.service';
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
