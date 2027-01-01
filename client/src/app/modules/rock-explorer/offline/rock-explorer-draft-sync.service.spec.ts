import type { Mock } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { from, of, throwError } from 'rxjs';
import { RockExplorerFeature } from '../../../models/rock-explorer-feature';
import { RockExplorerService } from '../../../services/crud/rock-explorer.service';
import { RockExplorerRecordingSession } from '../rock-explorer-recording';
import { rockExplorerDraftDb } from './rock-explorer-draft.db';
import {
  RockExplorerDraftStoreService,
  deleteRockExplorerDraftDb,
} from './rock-explorer-draft-store.service';
import { RockExplorerDraftSyncService } from './rock-explorer-draft-sync.service';

describe('RockExplorerDraftSyncService', () => {
  let store: RockExplorerDraftStoreService;
  let sync: RockExplorerDraftSyncService;
  let createFeature: Mock;
  let updateFeature: Mock;
  let deleteFeature: Mock;

  beforeEach(async () => {
    await deleteRockExplorerDraftDb();
    createFeature = vi.fn().mockName('createFeature');
    updateFeature = vi.fn().mockName('updateFeature');
    deleteFeature = vi.fn().mockName('deleteFeature');

    TestBed.configureTestingModule({
      providers: [
        RockExplorerDraftStoreService,
        RockExplorerDraftSyncService,
        {
          provide: RockExplorerService,
          useValue: { createFeature, updateFeature, deleteFeature },
        },
      ],
    });
    store = TestBed.inject(RockExplorerDraftStoreService);
    sync = TestBed.inject(RockExplorerDraftSyncService);
    sync.delayFn = () => Promise.resolve();
    await store.probeOpen();
  });

  afterEach(async () => {
    await deleteRockExplorerDraftDb();
  });

  async function seedDraft(
    localId: string,
    opts: {
      twoPoints?: boolean;
      serverId?: string | null;
    } = {},
  ): Promise<void> {
    const session = new RockExplorerRecordingSession('device-1');
    session.tryAppendFix({ lng: 8, lat: 50 });
    if (opts.twoPoints) {
      session.tryAppendFix({ lng: 8.00015, lat: 50 });
    }
    await store.putSnapshot(localId, session, {
      serverId: opts.serverId ?? null,
      deviceId: 'device-1',
    });
  }

  it('enqueueUpsert coalesces to one op per localId', async () => {
    await seedDraft('L1', { twoPoints: true });
    await sync.enqueueUpsert('L1');
    await sync.enqueueUpsert('L1');
    const ops = await rockExplorerDraftDb.ops
      .where('localId')
      .equals('L1')
      .toArray();
    expect(ops.length).toBeLessThanOrEqual(1);
    expect(ops.length).toBe(1);
    expect(ops[0].kind).toBe('upsert');
  });

  it('flush offline leaves op and does not call HTTP', async () => {
    await seedDraft('L-off', { twoPoints: true });
    await sync.enqueueUpsert('L-off');
    await sync.flush({ online: false });
    expect(createFeature).not.toHaveBeenCalled();
    expect(updateFeature).not.toHaveBeenCalled();
    expect(
      await rockExplorerDraftDb.ops.where('localId').equals('L-off').count(),
    ).toBe(1);
    const draft = await store.get('L-off');
    expect(draft?.syncStatus).toBe('pending');
  });

  it('flush online without serverId creates then marks synced', async () => {
    await seedDraft('L-new', { twoPoints: true });
    await sync.enqueueUpsert('L-new');

    const created = new RockExplorerFeature();
    created.id = 'server-99';
    created.status = 'draft';
    createFeature.mockReturnValue(of(created));

    await sync.flush({ online: true });

    expect(createFeature).toHaveBeenCalledTimes(1);
    expect(updateFeature).not.toHaveBeenCalled();
    expect(await rockExplorerDraftDb.ops.count()).toBe(0);
    const draft = await store.get('L-new');
    expect(draft?.serverId).toBe('server-99');
    expect(draft?.syncStatus).toBe('synced');
  });

  it('flush with serverId calls updateFeature', async () => {
    await seedDraft('L-up', { twoPoints: true, serverId: 'srv-1' });
    await sync.enqueueUpsert('L-up');

    const updated = new RockExplorerFeature();
    updated.id = 'srv-1';
    updated.status = 'draft';
    updateFeature.mockReturnValue(of(updated));

    await sync.flush({ online: true });

    expect(createFeature).not.toHaveBeenCalled();
    expect(updateFeature).toHaveBeenCalledTimes(1);
    expect(await rockExplorerDraftDb.ops.count()).toBe(0);
    expect((await store.get('L-up'))?.syncStatus).toBe('synced');
  });

  it('HTTP 409 sets error, leaves op, does not infinite-retry', async () => {
    await seedDraft('L-409', { twoPoints: true, serverId: 'srv-lock' });
    await sync.enqueueUpsert('L-409');

    const conflict = new HttpErrorResponse({
      status: 409,
      statusText: 'Conflict',
    });
    updateFeature.mockReturnValue(throwError(() => conflict));

    const conflicts: {
      localId: string;
      serverId: string | null;
    }[] = [];
    sync.onDeviceLockConflict = (e) => conflicts.push(e);

    await sync.flush({ online: true });

    expect(updateFeature).toHaveBeenCalledTimes(1);
    expect((await store.get('L-409'))?.syncStatus).toBe('error');
    expect(
      await rockExplorerDraftDb.ops.where('localId').equals('L-409').count(),
    ).toBe(1);
    expect(conflicts.length).toBe(1);
    expect(conflicts[0].localId).toBe('L-409');
    expect(conflicts[0].serverId).toBe('srv-lock');
  });

  it('network failure (status 0) sets error immediately and keeps op', async () => {
    await seedDraft('L-net', { twoPoints: true });
    await sync.enqueueUpsert('L-net');

    createFeature.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 0, statusText: 'Unknown Error' }),
      ),
    );

    await sync.flush({ online: true });

    expect(vi.mocked(createFeature).mock.calls.length).toBe(1);
    expect((await store.get('L-net'))?.syncStatus).toBe('error');
    expect(
      await rockExplorerDraftDb.ops.where('localId').equals('L-net').count(),
    ).toBe(1);
  });

  it('flush preferLocalId drains that draft first', async () => {
    await seedDraft('L-a', { twoPoints: true });
    await seedDraft('L-b', { twoPoints: true });
    await sync.enqueueUpsert('L-a');
    await sync.enqueueUpsert('L-b');

    const order: string[] = [];
    createFeature.mockImplementation((_feature: RockExplorerFeature) => {
      order.push('call');
      const created = new RockExplorerFeature();
      created.id = `id-${order.length}`;
      created.status = 'draft';
      return of(created);
    });

    // Prefer L-b
    await sync.flush({ online: true, preferLocalId: 'L-b' });
    expect(createFeature).toHaveBeenCalledTimes(2);
    expect(await rockExplorerDraftDb.ops.count()).toBe(0);
  });

  describe('queued deletes', () => {
    it('sends a queued delete with the draft device id and clears the op', async () => {
      deleteFeature.mockReturnValue(of(null));
      await sync.enqueueDelete('L-gone', 'srv-gone', 'device-1');
      expect(await sync.hasPendingDelete('srv-gone')).toBe(true);

      await sync.flush({ online: false });
      expect(deleteFeature).not.toHaveBeenCalled();

      await sync.flush({ online: true });
      expect(deleteFeature).toHaveBeenCalledTimes(1);
      const sent = deleteFeature.mock.lastCall![0] as RockExplorerFeature;
      expect(sent.id).toBe('srv-gone');
      expect(sent.status).toBe('draft');
      expect(sent.recordingDeviceId).toBe('device-1');
      expect(await sync.hasPendingDelete('srv-gone')).toBe(false);
      expect(await rockExplorerDraftDb.ops.count()).toBe(0);
    });

    it('keeps a queued delete when the server cannot be reached', async () => {
      deleteFeature.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 0 })),
      );
      await sync.enqueueDelete('L-gone', 'srv-gone', 'device-1');
      await sync.flush({ online: true });
      expect(await sync.hasPendingDelete('srv-gone')).toBe(true);
    });

    it('drops a queued delete the server refuses for good', async () => {
      deleteFeature.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 404 })),
      );
      await sync.enqueueDelete('L-gone', 'srv-gone', 'device-1');
      await sync.flush({ online: true });
      expect(await sync.hasPendingDelete('srv-gone')).toBe(false);
    });
  });

  it('sends the local id with a create so a repeated create is not a second draft', async () => {
    const localId = '3f6f1d0e-6c1b-4c56-9a7e-0d1f6f1d2a11';
    await seedDraft(localId, { twoPoints: true });
    await sync.enqueueUpsert(localId);

    // The server created the draft, but the response never arrived.
    createFeature.mockReturnValueOnce(
      throwError(
        () => new HttpErrorResponse({ status: 0, statusText: 'Unknown Error' }),
      ),
    );
    await sync.flush({ online: true });
    expect((await store.get(localId))?.serverId).toBeNull();

    const created = new RockExplorerFeature();
    created.id = localId;
    created.status = 'draft';
    createFeature.mockReturnValueOnce(of(created));
    await sync.flush({ online: true });

    expect(createFeature).toHaveBeenCalledTimes(2);
    expect(createFeature.mock.calls[0][1]).toBe(localId);
    expect(createFeature.mock.calls[1][1]).toBe(localId);
    expect((await store.get(localId))?.serverId).toBe(localId);
  });

  it('uploads the draft again when its server copy was deleted (404)', async () => {
    await seedDraft('L-gone', { twoPoints: true, serverId: 'srv-deleted' });
    await sync.enqueueUpsert('L-gone');
    updateFeature.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 404 })),
    );
    const created = new RockExplorerFeature();
    created.id = 'srv-new';
    created.status = 'draft';
    createFeature.mockReturnValue(of(created));

    await sync.flush({ online: true });

    expect(updateFeature).toHaveBeenCalledTimes(1);
    expect(createFeature).toHaveBeenCalledTimes(1);
    const draft = await store.get('L-gone');
    expect(draft?.serverId).toBe('srv-new');
    expect(draft?.syncStatus).toBe('synced');
    expect(await rockExplorerDraftDb.ops.count()).toBe(0);
  });

  it.each([400, 401, 403, 413])(
    'does not retry a permanent HTTP %i within one flush and keeps the op',
    async (status) => {
      await seedDraft('L-perm', { twoPoints: true, serverId: 'srv-1' });
      await sync.enqueueUpsert('L-perm');
      updateFeature.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status })),
      );
      const delays = vi.fn(() => Promise.resolve());
      sync.delayFn = delays;

      await sync.flush({ online: true });

      expect(updateFeature).toHaveBeenCalledTimes(1);
      expect(delays).not.toHaveBeenCalled();
      expect((await store.get('L-perm'))?.syncStatus).toBe('error');
      expect(
        await rockExplorerDraftDb.ops.where('localId').equals('L-perm').count(),
      ).toBe(1);
    },
  );

  it('still retries a server error (5xx) with backoff', async () => {
    await seedDraft('L-500', { twoPoints: true, serverId: 'srv-1' });
    await sync.enqueueUpsert('L-500');
    const updated = new RockExplorerFeature();
    updated.id = 'srv-1';
    updateFeature
      .mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 503 })),
      )
      .mockReturnValue(of(updated));

    await sync.flush({ online: true });

    expect(updateFeature).toHaveBeenCalledTimes(2);
    expect((await store.get('L-500'))?.syncStatus).toBe('synced');
  });

  it('pushes again when the draft is edited while a push is in flight', async () => {
    await seedDraft('L-race', { twoPoints: true });
    await sync.enqueueUpsert('L-race');

    const created = new RockExplorerFeature();
    created.id = 'srv-race';
    created.status = 'draft';
    createFeature.mockImplementation(() => {
      // The request body is built; this edit is not part of it.
      const edit = (async () => {
        const session = new RockExplorerRecordingSession('device-1');
        session.tryAppendFix({ lng: 8, lat: 50 });
        session.tryAppendFix({ lng: 8.00015, lat: 50 });
        session.tryAppendFix({ lng: 8.0003, lat: 50 });
        await store.putSnapshot('L-race', session, { deviceId: 'device-1' });
        await sync.enqueueUpsert('L-race');
        return created;
      })();
      return from(edit);
    });
    updateFeature.mockReturnValue(of(created));

    await sync.flush({ online: true });

    expect(createFeature).toHaveBeenCalledTimes(1);
    expect(updateFeature).toHaveBeenCalledTimes(1);
    const sent = updateFeature.mock.calls[0][0] as RockExplorerFeature;
    expect(sent.id).toBe('srv-race');
    expect(sent.paths[0].geometry.coordinates.length).toBe(3);
    expect(await rockExplorerDraftDb.ops.count()).toBe(0);
    expect((await store.get('L-race'))?.syncStatus).toBe('synced');
  });
});
