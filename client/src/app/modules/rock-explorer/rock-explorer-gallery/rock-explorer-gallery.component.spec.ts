import { HttpErrorResponse } from '@angular/common/http';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoDirective, TranslocoTestingModule } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { toast } from '@spartan-ng/brain/sonner';
import { Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { GalleryImage } from '../../../models/gallery-image';
import { RockExplorerFeature } from '../../../models/rock-explorer-feature';
import { selectCurrentUser } from '../../../ngrx/selectors/auth.selectors';
import { GalleryService } from '../../../services/crud/gallery.service';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { RockExplorerGalleryComponent } from './rock-explorer-gallery.component';

// The coordinates control of the edit mode loads the map library, which
// does not run in jsdom.
vi.mock('maplibre-gl', async () => {
  const mock =
    await import('../../shared/forms/controls/coordinates/gps-picker-maplibre.mock');
  return {
    Map: mock.FakeMap,
    Marker: mock.FakeMarker,
    Popup: mock.FakePopup,
  };
});

type Page = { items: GalleryImage[]; hasNext: boolean };

describe('RockExplorerGalleryComponent', () => {
  let fixture: ComponentFixture<RockExplorerGalleryComponent>;
  let requests: Subject<Page>[];
  let toastError: Mock;

  beforeEach(async () => {
    requests = [];
    toastError = vi.spyOn(toast, 'error').mockReturnValue('') as Mock;
    // Only the states of the strip are under test, not the images and the
    // edit mode.
    TestBed.overrideComponent(RockExplorerGalleryComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [
        RockExplorerGalleryComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectCurrentUser, value: null }],
        }),
        {
          provide: GalleryService,
          useValue: {
            getGalleryImages: () => {
              const request = new Subject<Page>();
              requests.push(request);
              return request;
            },
          },
        },
        { provide: ConfirmDialogService, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RockExplorerGalleryComponent);
    fixture.componentRef.setInput(
      'object',
      RockExplorerFeature.deserialize({ id: 'feature-1' }),
    );
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: !!element.querySelector('lc-gallery-image-skeleton'),
      error: !!element.querySelector('[data-cy="load-error"]'),
      empty: !!element.querySelector('[hlmAlert]:not([variant])'),
      images: element.querySelectorAll('.rock-explorer-gallery__thumb').length,
    };
  }

  it('offers to try again when the images cannot be loaded', async () => {
    const loading = { skeleton: true, error: false, empty: false, images: 0 };
    expect(shown()).toEqual(loading);

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: true,
      empty: false,
      images: 0,
    });
    // The panel shows the error itself, so there is no toast on top of it.
    expect(toastError).not.toHaveBeenCalled();

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual(loading);

    requests[1].next({
      items: [
        Object.assign(new GalleryImage(), {
          id: 'image-1',
          image: { thumbnailM: 'm.jpg' },
        }),
      ],
      hasNext: false,
    });
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: false,
      images: 1,
    });
  });

  it('shows no load error while the device is offline', async () => {
    requests[0].error(new HttpErrorResponse({ status: 0 }));
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: true,
      images: 0,
    });
    expect(toastError).toHaveBeenCalledTimes(1);
  });
});
