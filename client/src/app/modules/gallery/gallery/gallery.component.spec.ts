import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslocoTestingModule, TranslocoDirective } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { of, config, Subject } from 'rxjs';
import { Crag } from '../../../models/crag';
import { GalleryImage } from '../../../models/gallery-image';
import { ObjectType } from '../../../models/object';
import { Tag } from '../../../models/tag';
import { GalleryService } from '../../../services/crud/gallery.service';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { GalleryComponent } from './gallery.component';
import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import type { Mock } from 'vitest';

vi.mock('maplibre-gl', async () => {
  const mock =
    await import('../../shared/forms/controls/coordinates/gps-picker-maplibre.mock');
  return {
    Map: mock.FakeMap,
    Marker: mock.FakeMarker,
    Popup: mock.FakePopup,
  };
});

describe('GalleryComponent', () => {
  let fixture: ComponentFixture<GalleryComponent>;
  let component: GalleryComponent;
  let dialogResult: GalleryImage | undefined;

  function imageTaggedToCrag(id: string, cragSlug: string): GalleryImage {
    const crag = Object.assign(new Crag(), { slug: cragSlug });
    const tag = Object.assign(new Tag(), { object: crag });
    return Object.assign(new GalleryImage(), { id, tags: [tag] });
  }

  async function render(data: { objectType?: ObjectType }) {
    // The image list is under test, not the masonry and dialogs of the template.
    TestBed.overrideComponent(GalleryComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        GalleryComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({}),
        {
          provide: GalleryService,
          useValue: {
            getGalleryImages: vi.fn(() => of({ items: [], hasNext: false })),
          },
        },
        {
          provide: HlmDialogService,
          useValue: { open: vi.fn(() => ({ closed$: of(dialogResult) })) },
        },
        { provide: ConfirmDialogService, useValue: { open: vi.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of(data),
            parent: {
              parent: {
                paramMap: of(convertToParamMap({ 'crag-slug': 'this-crag' })),
              },
            },
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(GalleryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('shows a new image that is tagged to the current object', async () => {
    dialogResult = imageTaggedToCrag('new', 'this-crag');
    await render({ objectType: ObjectType.Crag });

    component.addImage();

    expect(component.images().map((image) => image.id)).toEqual(['new']);
  });

  it('does not show a new image that is not tagged to the current object', async () => {
    dialogResult = imageTaggedToCrag('new', 'other-crag');
    await render({ objectType: ObjectType.Crag });

    component.addImage();

    expect(component.images()).toEqual([]);
  });

  it('shows every new image in the gallery without an object filter', async () => {
    dialogResult = imageTaggedToCrag('new', 'other-crag');
    await render({});

    component.addImage();

    expect(component.images().map((image) => image.id)).toEqual(['new']);
  });
});

describe('GalleryComponent rendered', () => {
  let fixture: ComponentFixture<GalleryComponent>;
  let requests: Subject<unknown>[];
  let onUnhandledError: Mock;

  /** A request that the test answers later. */
  function request(): Subject<unknown> {
    const subject = new Subject<unknown>();
    requests.push(subject);
    return subject;
  }

  beforeEach(async () => {
    requests = [];
    onUnhandledError = vi.fn();
    config.onUnhandledError = onUnhandledError;
    await TestBed.configureTestingModule({
      imports: [
        GalleryComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({}),
        {
          provide: GalleryService,
          useValue: { getGalleryImages: () => request() },
        },
        { provide: HlmDialogService, useValue: { open: vi.fn() } },
        { provide: ConfirmDialogService, useValue: { open: vi.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ objectType: ObjectType.Crag }),
            parent: {
              parent: {
                paramMap: of(convertToParamMap({ 'crag-slug': 'this-crag' })),
              },
            },
          },
        },
      ],
    })
      // The children are not under test.
      .overrideComponent(GalleryComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(GalleryComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function shown() {
    return {
      skeleton: !!element().querySelector(
        'lc-list-skeleton, lc-gallery-image-skeleton',
      ),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('lc-gallery-image'),
      empty: Array.from(element().querySelectorAll('[hlmAlert]')).some(
        (alert) => !alert.closest('[data-cy="load-error"]'),
      ),
    };
  }

  it('offers to try again, and does not claim an empty gallery, when the first page cannot be loaded', async () => {
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(shown()).toEqual({
      skeleton: false,
      error: true,
      content: false,
      empty: false,
    });
    // No "load more" trigger: it would ask for the page again on its own.
    expect(element().querySelector('[lcInfiniteScroll]')).toBeNull();
    expect(requests.length).toBe(1);

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      content: false,
      empty: false,
    });

    requests[1].next({ items: [], hasNext: false });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      content: false,
      empty: true,
    });
  });
});
