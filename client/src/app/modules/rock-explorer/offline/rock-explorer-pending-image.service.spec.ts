import { TestBed } from '@angular/core/testing';
import {
  HttpErrorResponse,
  provideHttpClient,
  withXhr,
} from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import {
  RockExplorerDraftStoreService,
  deleteRockExplorerDraftDb,
} from './rock-explorer-draft-store.service';
import { RockExplorerPendingImageService } from './rock-explorer-pending-image.service';
import { RockExplorerRecordingSession } from '../rock-explorer-recording';
import { rockExplorerDraftDb } from './rock-explorer-draft.db';
import { of, throwError } from 'rxjs';
import { File } from '../../../models/file';
import { GalleryImage } from '../../../models/gallery-image';
import { GalleryService } from '../../../services/crud/gallery.service';
import { UploadService } from '../../../services/crud/upload.service';

describe('RockExplorerPendingImageService', () => {
  let pending: RockExplorerPendingImageService;
  let store: RockExplorerDraftStoreService;

  beforeEach(async () => {
    await deleteRockExplorerDraftDb();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        RockExplorerPendingImageService,
        RockExplorerDraftStoreService,
      ],
    });
    pending = TestBed.inject(RockExplorerPendingImageService);
    store = TestBed.inject(RockExplorerDraftStoreService);
    await store.probeOpen();
  });

  afterEach(async () => {
    await deleteRockExplorerDraftDb();
  });

  it('enqueue stores blob coords and listGpsPins returns them', async () => {
    const blob = new Blob(['img'], { type: 'image/jpeg' });
    const id = await pending.enqueue('local-1', blob, 50.1, 8.2, 'a.jpg');
    expect(id).toBeTruthy();
    const pins = await pending.listGpsPins('local-1');
    expect(pins).toEqual([{ lat: 50.1, lng: 8.2 }]);
    const row = await rockExplorerDraftDb.pendingImages.get(id);
    expect(row?.fileName).toBe('a.jpg');
    expect(row?.blob.size).toBe(blob.size);
  });

  it('deleteLocal cascades pending images', async () => {
    const session = new RockExplorerRecordingSession('d');
    await store.putSnapshot('x', session);
    await pending.enqueue('x', new Blob(['x']), 1, 2);
    expect((await pending.listGpsPins('x')).length).toBe(1);
    await store.deleteLocal('x');
    expect((await pending.listGpsPins('x')).length).toBe(0);
  });

  it('deleteForLocalId clears queue without removing draft', async () => {
    const session = new RockExplorerRecordingSession('d');
    await store.putSnapshot('y', session);
    await pending.enqueue('y', new Blob(['y']), 3, 4);
    await pending.deleteForLocalId('y');
    expect((await pending.listGpsPins('y')).length).toBe(0);
    expect(await store.get('y')).toBeTruthy();
  });

  it('drainForLocalId keeps images whose upload fails and reports them', async () => {
    const upload = TestBed.inject(UploadService);
    const gallery = TestBed.inject(GalleryService);
    const created = new GalleryImage();
    vi.spyOn(upload, 'uploadFile').mockReturnValue(of(new File()));
    vi.spyOn(gallery, 'updateGalleryImage').mockReturnValue(of(created));
    const createGalleryImage = vi
      .spyOn(gallery, 'createGalleryImage')
      .mockReturnValueOnce(of(created))
      .mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 401 })),
      );
    await pending.enqueue('z', new Blob(['a']), 1, 2, 'a.jpg');
    await pending.enqueue('z', new Blob(['b']), 3, 4, 'b.jpg');

    expect(await pending.drainForLocalId('z', 'srv-1')).toBe(1);

    expect(createGalleryImage).toHaveBeenCalledTimes(2);
    expect((await pending.listGpsPins('z')).length).toBe(1);
  });

  it('creates a queued image with its position in a single request', async () => {
    const upload = TestBed.inject(UploadService);
    const gallery = TestBed.inject(GalleryService);
    vi.spyOn(upload, 'uploadFile').mockReturnValue(of(new File()));
    const updateGalleryImage = vi
      .spyOn(gallery, 'updateGalleryImage')
      .mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 500 })),
      );
    const createGalleryImage = vi
      .spyOn(gallery, 'createGalleryImage')
      .mockReturnValue(of(new GalleryImage()));
    await pending.enqueue('s', new Blob(['a']), 50.1, 8.2, 'a.jpg');

    expect(await pending.drainForLocalId('s', 'srv-1')).toBe(0);
    expect(await pending.drainForLocalId('s', 'srv-1')).toBe(0);

    expect(createGalleryImage).toHaveBeenCalledTimes(1);
    const sent = createGalleryImage.mock.calls[0][0];
    expect(sent.lat).toBe(50.1);
    expect(sent.lng).toBe(8.2);
    expect(updateGalleryImage).not.toHaveBeenCalled();
    expect((await pending.listGpsPins('s')).length).toBe(0);
  });
});
