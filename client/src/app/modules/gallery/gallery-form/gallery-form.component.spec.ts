import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DIALOG_DATA } from '@angular/cdk/dialog';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { Observable, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ObjectType } from '../../../models/object';
import { File as LcFile } from '../../../models/file';
import { GalleryImage } from '../../../models/gallery-image';
import { Line } from '../../../models/line';
import { Tag } from '../../../models/tag';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { initialDeviceState } from '../../../ngrx/reducers/device.reducers';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { GalleryService } from '../../../services/crud/gallery.service';
import { SearchService } from '../../../services/crud/search.service';
import { ObjectUtilsService } from '../../../services/utils/object-utils.service';
import { GalleryFormComponent } from './gallery-form.component';

vi.mock('maplibre-gl', async () => {
  const mock =
    await import('../../shared/forms/controls/coordinates/gps-picker-maplibre.mock');
  return {
    Map: mock.FakeMap,
    Marker: mock.FakeMarker,
    Popup: mock.FakePopup,
  };
});

function upload(
  id: string,
  exif: { lat: number; lng: number } | null = null,
): LcFile {
  return Object.assign(new LcFile(), {
    id,
    path: `${id}.jpg`,
    exifLat: exif?.lat ?? null,
    exifLng: exif?.lng ?? null,
  });
}

function line(): Line {
  return Object.assign(new Line(), { id: 'line-1', name: 'Line one' });
}

function existingImage(overrides: Partial<GalleryImage> = {}): GalleryImage {
  const tag = new Tag();
  tag.object = line();
  tag.objectType = ObjectType.Line;
  return Object.assign(new GalleryImage(), {
    id: 'gallery-1',
    image: upload('file-1'),
    description: 'Old',
    lat: 50,
    lng: 8,
    tags: [tag],
    ...overrides,
  });
}

describe('GalleryFormComponent', () => {
  let fixture: ComponentFixture<GalleryFormComponent>;
  let component: GalleryFormComponent;
  let galleryService: { createGalleryImage: Mock; updateGalleryImage: Mock };
  let dialogRef: { close: Mock };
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

  async function render(
    context: Record<string, unknown>,
    target: Observable<unknown> = of(line()),
  ) {
    galleryService = {
      createGalleryImage: vi.fn((image: GalleryImage) => of(image)),
      updateGalleryImage: vi.fn((image: GalleryImage) => of(image)),
    };
    dialogRef = { close: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [
        GalleryFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          initialState: {
            auth: { authResolved: true, user: null },
            device: initialDeviceState,
            instanceSettings: initialInstanceSettingsState,
          },
        }),
        { provide: DIALOG_DATA, useValue: context },
        { provide: BrnDialogRef, useValue: dialogRef },
        { provide: GalleryService, useValue: galleryService },
        { provide: SearchService, useValue: { search: () => of([]) } },
        {
          provide: ObjectUtilsService,
          useValue: { getObject: vi.fn(() => target) },
        },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    dispatch = vi.spyOn(TestBed.inject(MockStore), 'dispatch') as Mock;
    fixture = TestBed.createComponent(GalleryFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function form() {
    return component.galleryImageForm;
  }

  function created(): GalleryImage {
    return galleryService.createGalleryImage.mock.lastCall![0];
  }

  describe('create', () => {
    beforeEach(async () => {
      await render({
        defaultSearchableType: ObjectType.Line,
        defaultSearchableSlug: 'line-one',
      });
    });

    it('pre-tags the object the gallery was opened from', () => {
      const searchables = form().get('searchables')!.value;
      expect(searchables).toHaveLength(1);
      expect(searchables[0].line.id).toBe('line-1');
      expect(form().get('searchables')!.enabled).toBe(true);
    });

    it('requires an image', () => {
      component.saveGalleryImage();
      expect(galleryService.createGalleryImage).not.toHaveBeenCalled();
      expect(form().get('image')!.hasError('required')).toBe(true);
    });

    it('requires at least one tag', () => {
      form().patchValue({ image: upload('f'), searchables: [] });
      component.saveGalleryImage();
      expect(galleryService.createGalleryImage).not.toHaveBeenCalled();
    });

    it('limits the description to the server length', () => {
      form().patchValue({ description: 'x'.repeat(2001) });
      expect(form().get('description')!.hasError('maxlength')).toBe(true);
    });

    it('creates the image with trimmed description and manual coordinates', () => {
      form().patchValue({
        image: upload('f'),
        description: '   ',
        coordinates: { lat: 47, lng: 11 },
      });
      component.saveGalleryImage();
      const image = created();
      expect(image.image.id).toBe('f');
      expect(image.description).toBeNull();
      expect(image.lat).toBe(47);
      expect(image.lng).toBe(11);
      expect(image.tags[0].objectType).toBe(ObjectType.Line);
      expect(dispatch).toHaveBeenCalledWith(
        toastNotification('GALLERY_IMAGE_CREATED'),
      );
      expect(dialogRef.close).toHaveBeenCalledWith(image);
    });

    it('prefills EXIF GPS but keeps it private until the user opts in', () => {
      form()
        .get('image')!
        .setValue(upload('f', { lat: 46, lng: 10 }));
      expect(component.gpsFromExif()).toBe(true);
      expect(form().get('coordinates')!.value).toEqual({ lat: 46, lng: 10 });
      expect(form().get('coordinates')!.disabled).toBe(true);
      expect(form().get('publishGps')!.value).toBe(false);

      component.saveGalleryImage();
      expect(created().lat).toBeNull();
      expect(created().lng).toBeNull();
    });

    it('publishes the EXIF GPS once opted in and then requires coordinates', () => {
      form()
        .get('image')!
        .setValue(upload('f', { lat: 46, lng: 10 }));
      form().get('publishGps')!.setValue(true);
      expect(form().get('coordinates')!.enabled).toBe(true);
      component.saveGalleryImage();
      expect(created().lat).toBe(46);

      form().get('coordinates')!.setValue(null);
      expect(form().get('coordinates')!.hasError('required')).toBe(true);
    });

    it('drops the EXIF prefill when the image is replaced by one without GPS', () => {
      form()
        .get('image')!
        .setValue(upload('f', { lat: 46, lng: 10 }));
      form().get('publishGps')!.setValue(true);
      form().get('image')!.setValue(upload('g'));
      expect(component.gpsFromExif()).toBe(false);
      expect(form().get('coordinates')!.value).toBeNull();
      expect(form().get('publishGps')!.value).toBe(false);
      expect(form().get('coordinates')!.enabled).toBe(true);
    });

    it('stays open when saving fails', () => {
      galleryService.createGalleryImage.mockReturnValue(
        throwError(() => new Error('500')),
      );
      form().patchValue({ image: upload('f') });
      component.saveGalleryImage();
      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
    });
  });

  describe('create without a loadable preset', () => {
    it('unlocks the tags when the object the gallery was opened from fails to load', async () => {
      await render(
        {
          defaultSearchableType: ObjectType.Line,
          defaultSearchableSlug: 'line-one',
        },
        throwError(() => new Error('500')),
      );

      expect(form().get('searchables')!.enabled).toBe(true);
      expect(form().get('searchables')!.value).toEqual([]);
    });
  });

  describe('edit', () => {
    it('prefills tags, description and GPS and locks the image', async () => {
      await render({ galleryImage: existingImage() });
      expect(component.editMode).toBe(true);
      expect(form().get('image')!.disabled).toBe(true);
      expect(form().get('description')!.value).toBe('Old');
      expect(form().get('publishGps')!.value).toBe(true);
      expect(form().get('coordinates')!.value).toEqual({ lat: 50, lng: 8 });
      expect(form().get('searchables')!.value[0].line.id).toBe('line-1');
    });

    it('updates the image without a create toast', async () => {
      await render({ galleryImage: existingImage() });
      form().patchValue({ description: ' New ', coordinates: null });
      component.saveGalleryImage();
      const updated: GalleryImage =
        galleryService.updateGalleryImage.mock.lastCall![0];
      expect(updated.id).toBe('gallery-1');
      expect(updated.image.id).toBe('file-1');
      expect(updated.description).toBe('New');
      expect(updated.lat).toBeNull();
      expect(galleryService.createGalleryImage).not.toHaveBeenCalled();
      expect(dispatch).not.toHaveBeenCalled();
      expect(dialogRef.close).toHaveBeenCalledWith(updated);
    });

    it('does not apply EXIF prefill to an existing image', async () => {
      await render({
        galleryImage: existingImage({
          lat: null,
          lng: null,
          image: upload('file-1', { lat: 1, lng: 2 }),
        }),
      });
      expect(component.gpsFromExif()).toBe(false);
      expect(form().get('coordinates')!.value).toBeNull();
    });
  });
});
