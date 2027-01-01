import type { Mock } from 'vitest';
import { TestBed } from '@angular/core/testing';
import Dexie from 'dexie';
import { of } from 'rxjs';
import { RockExplorerFeature } from '../../../models/rock-explorer-feature';
import { GalleryService } from '../../../services/crud/gallery.service';
import { RockExplorerService } from '../../../services/crud/rock-explorer.service';
import { UploadService } from '../../../services/crud/upload.service';
import { RockExplorerRecordingSession } from '../rock-explorer-recording';
import { RockExplorerDraftStoreService } from './rock-explorer-draft-store.service';
import { RockExplorerDraftSyncService } from './rock-explorer-draft-sync.service';
import { RockExplorerPendingImageService } from './rock-explorer-pending-image.service';
import {
  ROCK_EXPLORER_DB_NAME,
  rockExplorerDraftDb,
  useRockExplorerDraftDbForUser,
} from './rock-explorer-draft.db';

describe('rockExplorerDraftDb (per-user store)', () => {
  let store: RockExplorerDraftStoreService;
  let sync: RockExplorerDraftSyncService;
  let pendingImages: RockExplorerPendingImageService;
  let createFeature: Mock;
  let uploadFile: Mock;

  function session(title: string): RockExplorerRecordingSession {
    const recording = new RockExplorerRecordingSession('device-1');
    recording.tryAppendFix({ lng: 8, lat: 50 });
    recording.tryAppendFix({ lng: 8.001, lat: 50 });
    recording.feature.title = title;
    return recording;
  }

  async function deleteAllDbs(): Promise<void> {
    for (const userId of ['user-a', 'user-b', null]) {
      useRockExplorerDraftDbForUser(userId);
      await rockExplorerDraftDb.delete();
    }
  }

  beforeEach(async () => {
    await deleteAllDbs();
    createFeature = vi.fn(() => {
      const created = new RockExplorerFeature();
      created.id = 'srv-1';
      return of(created);
    });
    uploadFile = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: RockExplorerService,
          useValue: { createFeature, updateFeature: vi.fn() },
        },
        { provide: UploadService, useValue: { uploadFile } },
        { provide: GalleryService, useValue: {} },
      ],
    });
    store = TestBed.inject(RockExplorerDraftStoreService);
    sync = TestBed.inject(RockExplorerDraftSyncService);
    pendingImages = TestBed.inject(RockExplorerPendingImageService);
  });

  afterEach(async () => {
    await deleteAllDbs();
  });

  it('uses one database per user', () => {
    useRockExplorerDraftDbForUser('user-a');
    expect(rockExplorerDraftDb.name).toBe(`${ROCK_EXPLORER_DB_NAME}.user-a`);
    useRockExplorerDraftDbForUser('user-b');
    expect(rockExplorerDraftDb.name).toBe(`${ROCK_EXPLORER_DB_NAME}.user-b`);
  });

  it('hides the drafts and queued photos of the previous user and keeps them for their return', async () => {
    useRockExplorerDraftDbForUser('user-a');
    await store.putSnapshot('L-a', session('Recorded by A'));
    await pendingImages.enqueue('L-a', new Blob(['x']), 50, 8);

    useRockExplorerDraftDbForUser('user-b');
    expect(await store.listByUpdatedAtDesc()).toEqual([]);
    expect(await store.get('L-a')).toBeUndefined();
    expect(await pendingImages.listAllGpsPins()).toEqual([]);

    useRockExplorerDraftDbForUser('user-a');
    expect((await store.get('L-a'))?.title).toBe('Recorded by A');
    expect(await pendingImages.listAllGpsPins()).toHaveLength(1);
  });

  it('does not upload the unsynced draft of the previous user in the next session', async () => {
    useRockExplorerDraftDbForUser('user-a');
    await store.putSnapshot('L-a', session('Recorded by A'));
    await pendingImages.enqueue('L-a', new Blob(['x']), 50, 8);
    await sync.enqueueUpsert('L-a');

    useRockExplorerDraftDbForUser('user-b');
    await sync.flush({ online: true });
    expect(createFeature).not.toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();

    // Still queued for user A.
    useRockExplorerDraftDbForUser('user-a');
    expect(await store.hasPendingOps('L-a')).toBe(true);
    await sync.flush({ online: true });
    expect(createFeature).toHaveBeenCalledTimes(1);
  });

  it('moves drafts from the old shared database to the first user and to nobody else', async () => {
    useRockExplorerDraftDbForUser(null);
    await store.probeOpen();
    await store.putSnapshot('L-old', session('Before the update'));
    await pendingImages.enqueue('L-old', new Blob(['x']), 50, 8);
    await sync.enqueueUpsert('L-old');

    useRockExplorerDraftDbForUser('user-a');
    expect((await store.get('L-old'))?.title).toBe('Before the update');
    expect(await store.hasPendingOps('L-old')).toBe(true);
    expect(await pendingImages.listAllGpsPins()).toHaveLength(1);
    expect(await Dexie.exists(ROCK_EXPLORER_DB_NAME)).toBe(false);

    useRockExplorerDraftDbForUser('user-b');
    expect(await store.listByUpdatedAtDesc()).toEqual([]);
    expect(await pendingImages.listAllGpsPins()).toEqual([]);
  });
});
