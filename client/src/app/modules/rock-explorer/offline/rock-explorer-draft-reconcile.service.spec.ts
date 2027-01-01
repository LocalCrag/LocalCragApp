import type { Mock } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { RockExplorerFeature } from '../../../models/rock-explorer-feature';
import { RockExplorerService } from '../../../services/crud/rock-explorer.service';
import {
  RockExplorerRecordingSession,
  getOrCreateRecordingDeviceId,
} from '../rock-explorer-recording';
import { rockExplorerDraftDb } from './rock-explorer-draft.db';
import { RockExplorerDraftReconcileService } from './rock-explorer-draft-reconcile.service';
import {
  RockExplorerDraftStoreService,
  deleteRockExplorerDraftDb,
} from './rock-explorer-draft-store.service';
import { RockExplorerDraftSyncService } from './rock-explorer-draft-sync.service';

function remoteDraft(opts: {
  id: string;
  title: string;
  recordingUpdatedAt: string;
  deviceId?: string;
}): RockExplorerFeature {
  const feature = new RockExplorerFeature();
  feature.id = opts.id;
  feature.title = opts.title;
  feature.status = 'draft';
  feature.recordingDeviceId = opts.deviceId ?? 'remote-device';
  feature.recordingUpdatedAt = opts.recordingUpdatedAt;
  feature.timeCreated = new Date('2026-01-01T00:00:00Z');
  feature.timeUpdated = new Date(opts.recordingUpdatedAt + 'Z');
  feature.paths = [];
  feature.parkingSites = [];
  feature.accessIssues = [];
  feature.topoLinks = [];
  feature.geometry = null;
  return feature;
}

describe('RockExplorerDraftReconcileService', () => {
  let store: RockExplorerDraftStoreService;
  let reconcile: RockExplorerDraftReconcileService;
  let listDrafts: Mock;
  let updateFeature: Mock;

  beforeEach(async () => {
    await deleteRockExplorerDraftDb();
    listDrafts = vi.fn().mockName('listDrafts').mockReturnValue(of([]));
    updateFeature = vi.fn((feature: RockExplorerFeature) => of(feature));

    TestBed.configureTestingModule({
      providers: [
        RockExplorerDraftStoreService,
        RockExplorerDraftSyncService,
        RockExplorerDraftReconcileService,
        {
          provide: RockExplorerService,
          useValue: { listDrafts, updateFeature },
        },
      ],
    });
    store = TestBed.inject(RockExplorerDraftStoreService);
    reconcile = TestBed.inject(RockExplorerDraftReconcileService);
    await store.probeOpen();
  });

  afterEach(async () => {
    await deleteRockExplorerDraftDb();
  });

  it('inserts remote drafts missing from IndexedDB', async () => {
    listDrafts.mockReturnValue(
      of([
        remoteDraft({
          id: 'srv-new',
          title: 'From server',
          recordingUpdatedAt: '2026-08-01T10:00:00',
        }),
      ]),
    );

    const result = await reconcile.pullAndMerge({ online: true });
    expect(result.inserted).toBe(1);
    expect(result.replaced).toBe(0);

    const local = await store.getByServerId('srv-new');
    expect(local?.title).toBe('From server');
    expect(local?.syncStatus).toBe('synced');
    expect(local?.recordingState).toBe('paused');
    expect(local?.updatedAt).toBe(Date.parse('2026-08-01T10:00:00Z'));
  });

  it('replaces idle synced local when server is newer', async () => {
    const session = new RockExplorerRecordingSession('dev-a');
    session.feature.title = 'Old local';
    await store.putSnapshot('L1', session, {
      serverId: 'srv-1',
      syncStatus: 'synced',
      updatedAt: Date.parse('2026-07-01T00:00:00Z'),
      title: 'Old local',
    });

    listDrafts.mockReturnValue(
      of([
        remoteDraft({
          id: 'srv-1',
          title: 'Newer server',
          recordingUpdatedAt: '2026-08-01T00:00:00',
        }),
      ]),
    );

    const result = await reconcile.pullAndMerge({ online: true });
    expect(result.replaced).toBe(1);
    const local = await store.get('L1');
    expect(local?.title).toBe('Newer server');
    expect(local?.syncStatus).toBe('synced');
  });

  it('keeps local with pending ops even when server is newer', async () => {
    const session = new RockExplorerRecordingSession('dev-a');
    session.feature.title = 'Unsynced local';
    await store.putSnapshot('L2', session, {
      serverId: 'srv-2',
      syncStatus: 'synced',
      updatedAt: Date.parse('2026-07-01T00:00:00Z'),
      title: 'Unsynced local',
    });
    await rockExplorerDraftDb.ops.add({
      localId: 'L2',
      kind: 'upsert',
      createdAt: Date.now(),
    });

    listDrafts.mockReturnValue(
      of([
        remoteDraft({
          id: 'srv-2',
          title: 'Server version',
          recordingUpdatedAt: '2026-08-01T00:00:00',
        }),
      ]),
    );

    const result = await reconcile.pullAndMerge({ online: true });
    expect(result.replaced).toBe(0);
    expect((await store.get('L2'))?.title).toBe('Unsynced local');
  });

  it('deletes synced local orphan no longer on server', async () => {
    const session = new RockExplorerRecordingSession('dev-a');
    await store.putSnapshot('L-orphan', session, {
      serverId: 'srv-gone',
      syncStatus: 'synced',
      updatedAt: Date.now(),
    });
    listDrafts.mockReturnValue(of([]));

    const result = await reconcile.pullAndMerge({ online: true });
    expect(result.deleted).toBe(1);
    expect(await store.get('L-orphan')).toBeUndefined();
  });

  it('skips pull when offline', async () => {
    listDrafts.mockReturnValue(
      of([
        remoteDraft({
          id: 'srv-x',
          title: 'X',
          recordingUpdatedAt: '2026-08-01T00:00:00',
        }),
      ]),
    );
    const result = await reconcile.pullAndMerge({ online: false });
    expect(result.inserted).toBe(0);
    expect(listDrafts).not.toHaveBeenCalled();
  });

  it('does not bring back a draft whose delete is still queued', async () => {
    const sync = TestBed.inject(RockExplorerDraftSyncService);
    await sync.enqueueDelete('L-gone', 'srv-gone', 'device-1');
    listDrafts.mockReturnValue(
      of([
        remoteDraft({
          id: 'srv-gone',
          title: 'Deleted offline',
          recordingUpdatedAt: '2026-08-01T10:00:00',
        }),
      ]),
    );

    const result = await reconcile.pullAndMerge({ online: true });

    expect(result.inserted).toBe(0);
    expect(await store.getByServerId('srv-gone')).toBeUndefined();
  });

  it('stores a draft recorded on another device with this device id, so the server lock applies', async () => {
    listDrafts.mockReturnValue(
      of([
        remoteDraft({
          id: 'srv-phone',
          title: 'Recorded on the phone',
          recordingUpdatedAt: '2026-08-01T10:00:00',
          deviceId: 'phone-device',
        }),
      ]),
    );
    await reconcile.pullAndMerge({ online: true });

    const ownDeviceId = getOrCreateRecordingDeviceId();
    const local = await store.getByServerId('srv-phone');
    expect(ownDeviceId).not.toBe('phone-device');
    expect(local?.deviceId).toBe(ownDeviceId);

    // Editing the pulled draft here must identify this device to the server,
    // which answers 409 and opens the lock dialog.
    updateFeature.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409 })),
    );
    const sync = TestBed.inject(RockExplorerDraftSyncService);
    const conflicts: string[] = [];
    sync.deviceLockConflict$.subscribe((e) => conflicts.push(e.serverId!));
    await sync.enqueueUpsert(local!.localId);
    await sync.flush({ online: true });

    expect(updateFeature).toHaveBeenCalledTimes(1);
    const sent = updateFeature.mock.lastCall![0] as RockExplorerFeature;
    expect(sent.recordingDeviceId).toBe(ownDeviceId);
    expect(conflicts).toEqual(['srv-phone']);
  });
});
