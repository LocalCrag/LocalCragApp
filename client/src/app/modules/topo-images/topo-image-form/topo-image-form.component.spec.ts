import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { config, Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { MapMarkerType } from '../../../enums/map-marker-type';
import { Area } from '../../../models/area';
import { File as LcFile } from '../../../models/file';
import { MapMarker } from '../../../models/map-marker';
import { TopoImage } from '../../../models/topo-image';
import { User } from '../../../models/user';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { initialDeviceState } from '../../../ngrx/reducers/device.reducers';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { ApiService } from '../../../services/core/api.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { AreasService } from '../../../services/crud/areas.service';
import { TopoImagesService } from '../../../services/crud/topo-images.service';
import { UploadService } from '../../../services/crud/upload.service';
import { TopoImageFormComponent } from './topo-image-form.component';

vi.mock('maplibre-gl', async () => {
  const mock =
    await import('../../shared/forms/controls/coordinates/gps-picker-maplibre.mock');
  return {
    Map: mock.FakeMap,
    Marker: mock.FakeMarker,
    Popup: mock.FakePopup,
  };
});

function lcFile(id: string): LcFile {
  return Object.assign(new LcFile(), {
    id,
    path: `${id}.jpg`,
    thumbnailM: `${id}_m.jpg`,
  });
}

function marker(id: string, lat: number, lng: number): MapMarker {
  return Object.assign(new MapMarker(), {
    id,
    coordinates: { lat, lng },
  });
}

function topoImage(overrides: Partial<TopoImage> = {}): TopoImage {
  return Object.assign(new TopoImage(), {
    id: 'topo-1',
    title: 'Main wall',
    description: '<p>Left</p>',
    image: lcFile('file-1'),
    mapMarker: marker('marker-1', 50, 8),
    publicationStatus: 'published',
    createdById: 'someone',
    ...overrides,
  });
}

function upload(name: string, type = 'image/jpeg', size = 10): File {
  return new File([new Uint8Array(size)], name, { type });
}

type RenderOptions = {
  imageId?: string;
  topoImage?: TopoImage;
  topoImageError?: unknown;
  moderator?: boolean;
  siblings?: TopoImage[];
};

describe('TopoImageFormComponent', () => {
  let fixture: ComponentFixture<TopoImageFormComponent>;
  let component: TopoImageFormComponent;
  let topoImagesService: {
    getTopoImage: Mock;
    getTopoImages: Mock;
    addTopoImage: Mock;
    updateTopoImage: Mock;
  };
  let uploadService: {
    uploadFileWithProgress: Mock;
    saveFileFocusIfChanged: Mock;
  };
  let navigate: Mock;
  let dispatch: Mock;

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function render(options: RenderOptions = {}) {
    topoImagesService = {
      getTopoImage: vi.fn(() =>
        options.topoImageError
          ? throwError(() => options.topoImageError)
          : of(options.topoImage ?? topoImage()),
      ),
      getTopoImages: vi.fn(() => of(options.siblings ?? [])),
      addTopoImage: vi.fn((image: TopoImage) =>
        of(Object.assign(new TopoImage(), image, { id: 'new' })),
      ),
      updateTopoImage: vi.fn((image: TopoImage) => of(image)),
    };
    let uploadCount = 0;
    uploadService = {
      uploadFileWithProgress: vi.fn(
        () =>
          new Observable((subscriber) => {
            uploadCount += 1;
            subscriber.next({ loaded: 50, total: 100 });
            subscriber.next({
              loaded: 100,
              total: 100,
              file: lcFile(`uploaded-${uploadCount}`),
            });
            subscriber.complete();
          }),
      ),
      saveFileFocusIfChanged: vi.fn(() => of(null)),
    };
    const user = Object.assign(new User(), {
      id: 'me',
      moderator: options.moderator ?? true,
    });
    const parent = Object.assign(new Area(), { id: 'area-id', slug: 'area' });
    await TestBed.configureTestingModule({
      imports: [
        TopoImageFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {}, 'topoImage/en': {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          initialState: {
            auth: { authResolved: true, user },
            device: initialDeviceState,
            instanceSettings: {
              ...initialInstanceSettingsState,
              maxImageSize: 1,
            },
          },
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({
                'crag-slug': 'crag',
                'sector-slug': 'sector',
                'area-slug': 'area',
                ...(options.imageId ? { 'image-id': options.imageId } : {}),
              }),
            },
          },
        },
        { provide: TopoImagesService, useValue: topoImagesService },
        { provide: AreasService, useValue: { getArea: () => of(parent) } },
        { provide: UploadService, useValue: uploadService },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        {
          provide: ApiService,
          useValue: { uploader: { uploadFile: () => '/api/uploader' } },
        },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true) as Mock;
    dispatch = vi.spyOn(TestBed.inject(MockStore), 'dispatch') as Mock;
    fixture = TestBed.createComponent(TopoImageFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent!.replace(
      /\s+/g,
      ' ',
    );
  }

  describe('create', () => {
    it('tells non-moderators that new topo images become drafts', async () => {
      await render({ moderator: false });
      expect(text()).toContain('addTopoImageDraftNotice');
    });

    it('does not show the draft notice to moderators', async () => {
      await render();
      expect(text()).not.toContain('addTopoImageDraftNotice');
    });

    it('uploads accepted images one after another and adds a detail form per image', async () => {
      await render();
      component.addTopoFiles([
        upload('a.jpg'),
        upload('notes.txt', 'text/plain'),
        upload('huge.jpg', 'image/jpeg', 1048577),
        upload('b.png', 'image/png'),
      ]);
      expect(uploadService.uploadFileWithProgress).toHaveBeenCalledTimes(2);
      expect(component.images.length).toBe(2);
      expect(component.images.at(0).get('image')!.value.id).toBe('uploaded-1');
      expect(component.showProgressBar()).toBe(false);
    });

    it('ignores a selection without acceptable files', async () => {
      await render();
      component.addTopoFiles([upload('notes.txt', 'text/plain')]);
      expect(uploadService.uploadFileWithProgress).not.toHaveBeenCalled();
    });

    it('switches the progress bar to indeterminate once the upload is done', async () => {
      await render();
      component.startProgress();
      component.setProgress({ progress: 40 });
      expect(component.progress()).toBe(40);
      component.setProgress({ progress: 100 });
      expect(component.progressMode()).toBe('indeterminate');
      expect(component.progress()).toBeNull();
    });

    it('removes a detail form when its image is removed', async () => {
      await render();
      component.addTopoFiles([upload('a.jpg'), upload('b.jpg')]);
      component.images.at(0).get('image')!.setValue(null);
      expect(component.images.length).toBe(1);
      expect(component.images.at(0).get('image')!.value.id).toBe('uploaded-2');
    });

    it('requires at least one image', async () => {
      await render();
      component.saveTopoImage();
      expect(component.imagesTouched).toBe(true);
      expect(topoImagesService.addTopoImage).not.toHaveBeenCalled();
    });

    it('validates the title length per image', async () => {
      await render();
      component.addTopoFiles([upload('a.jpg')]);
      component.images.at(0).get('title')!.setValue('x'.repeat(121));
      component.saveTopoImage();
      expect(topoImagesService.addTopoImage).not.toHaveBeenCalled();
    });

    it('creates every image with its marker and returns to the topo list', async () => {
      await render();
      component.addTopoFiles([upload('a.jpg'), upload('b.jpg')]);
      component.images.at(0).patchValue({
        title: 'Left',
        coordinates: { lat: 50, lng: 8 },
      });
      component.saveTopoImage();

      expect(topoImagesService.addTopoImage).toHaveBeenCalledTimes(2);
      const [first, areaSlug] = topoImagesService.addTopoImage.mock
        .calls[0] as [TopoImage, string];
      expect(areaSlug).toBe('area');
      expect(first.title).toBe('Left');
      expect(first.image.id).toBe('uploaded-1');
      expect(first.mapMarker!.coordinates).toEqual({ lat: 50, lng: 8 });
      expect(first.mapMarker!.type).toBe(MapMarkerType.TOPO_IMAGE);
      expect(first.mapMarker!.id).toBeUndefined();
      const second = topoImagesService.addTopoImage.mock.calls[1][0];
      expect(second.mapMarker).toBeNull();
      expect(uploadService.saveFileFocusIfChanged).toHaveBeenCalledTimes(2);
      expect(dispatch).toHaveBeenCalledWith(
        toastNotification('TOPO_IMAGES_ADDED'),
      );
      expect(navigate).toHaveBeenCalledWith([
        '/topo',
        'crag',
        'sector',
        'area',
        'topo-images',
      ]);
    });

    it('uses the singular toast for one image', async () => {
      await render();
      component.addTopoFiles([upload('a.jpg')]);
      component.saveTopoImage();
      expect(dispatch).toHaveBeenCalledWith(
        toastNotification('TOPO_IMAGE_ADDED'),
      );
    });

    it('keeps only the images that failed to save so they can be retried', async () => {
      await render();
      component.addTopoFiles([upload('a.jpg'), upload('b.jpg')]);
      topoImagesService.addTopoImage
        .mockReturnValueOnce(of(new TopoImage()))
        .mockReturnValueOnce(throwError(() => new Error('500')));
      component.saveTopoImage();
      expect(component.images.length).toBe(1);
      expect(component.images.at(0).get('image')!.value.id).toBe('uploaded-2');
      expect(navigate).not.toHaveBeenCalled();
      expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
    });

    it('uploads the remaining images when one upload fails', async () => {
      await render();
      const succeed =
        uploadService.uploadFileWithProgress.getMockImplementation()!;
      uploadService.uploadFileWithProgress
        .mockImplementationOnce(succeed)
        .mockImplementationOnce(() => throwError(() => new Error('500')));
      component.addTopoFiles([
        upload('a.jpg'),
        upload('b.jpg'),
        upload('c.jpg'),
        upload('d.jpg'),
        upload('e.jpg'),
      ]);
      expect(uploadService.uploadFileWithProgress).toHaveBeenCalledTimes(5);
      expect(component.images.length).toBe(4);
      expect(component.showProgressBar()).toBe(false);
    });
  });

  describe('edit', () => {
    it('prefills the form and keeps the image itself locked', async () => {
      await render({ imageId: 'topo-1' });
      expect(component.editMode).toBe(true);
      const form = component.topoImageForm;
      expect(form.get('title')!.value).toBe('Main wall');
      expect(form.get('coordinates')!.value).toEqual({ lat: 50, lng: 8 });
      expect(form.get('image')!.disabled).toBe(true);
      expect(form.get('title')!.enabled).toBe(true);
    });

    it('updates the topo image and keeps the existing marker id', async () => {
      await render({ imageId: 'topo-1' });
      component.topoImageForm.patchValue({
        title: 'Renamed',
        coordinates: { lat: 51, lng: 9 },
      });
      component.saveTopoImage();
      const updated: TopoImage =
        topoImagesService.updateTopoImage.mock.lastCall![0];
      expect(updated.id).toBe('topo-1');
      expect(updated.title).toBe('Renamed');
      expect(updated.mapMarker!.id).toBe('marker-1');
      expect(updated.mapMarker!.coordinates).toEqual({ lat: 51, lng: 9 });
      expect(updated.image.id).toBe('file-1');
      expect(uploadService.saveFileFocusIfChanged).toHaveBeenCalledWith(
        updated.image,
      );
      expect(dispatch).toHaveBeenCalledWith(
        toastNotification('TOPO_IMAGE_UPDATED'),
      );
    });

    it('leaves the loading state when the update fails', async () => {
      await render({ imageId: 'topo-1' });
      topoImagesService.updateTopoImage.mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 400 })),
      );
      component.saveTopoImage();
      expect(topoImagesService.updateTopoImage).toHaveBeenCalledTimes(1);
      expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
      expect(navigate).not.toHaveBeenCalled();

      // The form can be saved again.
      component.saveTopoImage();
      expect(dispatch).toHaveBeenCalledWith(
        toastNotification('TOPO_IMAGE_UPDATED'),
      );
    });

    it('removes the marker when the coordinates are cleared', async () => {
      await render({ imageId: 'topo-1' });
      component.topoImageForm.patchValue({ coordinates: null });
      component.saveTopoImage();
      expect(
        topoImagesService.updateTopoImage.mock.lastCall![0].mapMarker,
      ).toBeNull();
    });

    it('shows sibling topo images, but not the edited one, as reference markers', async () => {
      await render({
        imageId: 'topo-1',
        siblings: [
          topoImage(),
          topoImage({ id: 'topo-2', title: ' Right ' }),
          topoImage({ id: 'topo-3', mapMarker: null }),
        ],
      });
      expect(component.areaReferenceMarkers()).toEqual([
        {
          id: 'topo-2',
          lat: 50,
          lng: 8,
          imageUrl: 'file-1_m.jpg',
          title: 'Right',
        },
      ]);
    });

    it('shows the move button only to moderators', async () => {
      await render({ imageId: 'topo-1' });
      expect(text()).toContain('moveTopoImageButtonLabel');
    });

    it('sends non-moderators away from published topo images', async () => {
      await render({ imageId: 'topo-1', moderator: false });
      expect(navigate).toHaveBeenCalledWith(['']);
      expect(component.topoImage).toBeUndefined();
    });

    it('lets members edit their own draft without the move button', async () => {
      await render({
        imageId: 'topo-1',
        moderator: false,
        topoImage: topoImage({ publicationStatus: 'draft', createdById: 'me' }),
      });
      expect(navigate).not.toHaveBeenCalled();
      expect(component.topoImage.id).toBe('topo-1');
      fixture.detectChanges();
      expect(text()).not.toContain('moveTopoImageButtonLabel');
    });

    it("sends moderators to the suggestion review for someone else's draft", async () => {
      await render({
        imageId: 'topo-1',
        topoImage: topoImage({ publicationStatus: 'draft' }),
      });
      expect(navigate).toHaveBeenCalledWith(['/suggestions'], {
        queryParams: { topoImage: 'topo-1' },
      });
    });

    it('shows the not-found page for an unknown topo image', async () => {
      await render({
        imageId: 'missing',
        topoImageError: new HttpErrorResponse({ status: 404 }),
      });
      expect(navigate).toHaveBeenCalledWith(['/not-found']);
    });
  });

  it('cancel returns to the topo image list', async () => {
    await render();
    component.cancel();
    expect(navigate).toHaveBeenCalledWith([
      '/topo',
      'crag',
      'sector',
      'area',
      'topo-images',
    ]);
  });

  it.each([
    ['create', undefined],
    ['edit', 'topo-1'],
  ])(
    'stops following the instance settings when the %s form is destroyed',
    async (_mode, imageId) => {
      await render({ imageId });
      const store = TestBed.inject(MockStore);
      const setTitle = vi.spyOn(TestBed.inject(Title), 'setTitle');
      const settings = (maxImageSize: number, instanceName: string) => ({
        auth: { authResolved: true, user: null },
        device: initialDeviceState,
        instanceSettings: {
          ...initialInstanceSettingsState,
          maxImageSize,
          instanceName,
        },
      });

      store.setState(settings(2, 'Renamed'));
      expect(setTitle).toHaveBeenCalledTimes(1);
      const maxImageSize = component.maxImageSize;

      fixture.destroy();
      store.setState(settings(3, 'Renamed again'));

      expect(setTitle).toHaveBeenCalledTimes(1);
      expect(component.maxImageSize).toBe(maxImageSize);
    },
  );

  describe('when the topo image to edit cannot be loaded', () => {
    let onUnhandledError: Mock;

    beforeEach(() => {
      // What RxJS reports here is what reaches the global error handler.
      onUnhandledError = vi.fn();
      config.onUnhandledError = onUnhandledError;
    });

    afterEach(() => {
      config.onUnhandledError = null;
    });

    function element(): HTMLElement {
      return fixture.nativeElement;
    }

    async function reported(): Promise<unknown[]> {
      await new Promise((resolve) => setTimeout(resolve));
      return onUnhandledError.mock.calls.map(([error]) => error.status);
    }

    async function tryAgain() {
      element()
        .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
        .click();
      await fixture.whenStable();
    }

    function shown() {
      const form = element().querySelector('form');
      return {
        error: !!element().querySelector('[data-cy="load-error"]'),
        form: !!form && !form.hidden,
      };
    }

    it('offers to try again in place of the disabled form', async () => {
      await render({
        imageId: 'topo-1',
        topoImageError: new HttpErrorResponse({ status: 500 }),
      });

      expect(shown()).toEqual({ error: true, form: false });
      expect(navigate).not.toHaveBeenCalled();
      expect(await reported()).toEqual([500]);

      await tryAgain();

      expect(shown()).toEqual({ error: true, form: false });
      expect(await reported()).toEqual([500, 500]);

      topoImagesService.getTopoImage.mockReturnValue(of(topoImage()));
      await tryAgain();

      expect(topoImagesService.getTopoImage).toHaveBeenCalledTimes(3);
      expect(shown()).toEqual({ error: false, form: true });
      expect(component.topoImageForm.enabled).toBe(true);
      expect(component.topoImage.id).toBe(topoImage().id);
    });

    it('treats an ended session like any failed load, without reporting it', async () => {
      await render({
        imageId: 'topo-1',
        topoImageError: new HttpErrorResponse({ status: 401 }),
      });

      expect(shown()).toEqual({ error: true, form: false });
      expect(navigate).not.toHaveBeenCalled();
      expect(await reported()).toEqual([]);
    });

    it('shows the form of a new topo image right away', async () => {
      await render();

      expect(shown()).toEqual({ error: false, form: true });
    });
  });
});
