import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { HlmDialogService } from '@spartan-ng/helm/dialog';
import { of } from 'rxjs';
import { Crag } from '../../../models/crag';
import { GalleryImage } from '../../../models/gallery-image';
import { ObjectType } from '../../../models/object';
import { Tag } from '../../../models/tag';
import { GalleryService } from '../../../services/crud/gallery.service';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { GalleryComponent } from './gallery.component';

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
