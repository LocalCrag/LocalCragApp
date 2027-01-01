import { Injectable, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, firstValueFrom } from 'rxjs';
import { RockExplorerFeature } from '../../../models/rock-explorer-feature';
import { RockExplorerService } from '../../../services/crud/rock-explorer.service';
import { RockExplorerRecordingSession } from '../rock-explorer-recording';
import { rockExplorerDraftDb } from './rock-explorer-draft.db';
import { RockExplorerDraftStoreService } from './rock-explorer-draft-store.service';
import { RockExplorerPendingImageService } from './rock-explorer-pending-image.service';
import type { RockExplorerOpRecord } from './rock-explorer-draft.types';

export type DeviceLockConflictEvent = {
  localId: string;
  serverId: string | null;
};

export type FlushOptions = {
  preferLocalId?: string;
  /** Override online check (tests). */
  online?: boolean;
};

const MAX_TRANSIENT_ATTEMPTS = 5;
const BACKOFF_START_MS = 1000;
const BACKOFF_MAX_MS = 30_000;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Coalesced outbound upsert queue + flush against RockExplorerService.
 * Soft multi-tab: per-tab in-flight guard only (no BroadcastChannel).
 */
@Injectable({
  providedIn: 'root',
})
export class RockExplorerDraftSyncService {
  private readonly store = inject(RockExplorerDraftStoreService);
  private readonly api = inject(RockExplorerService);
  private readonly pendingImages = inject(RockExplorerPendingImageService);
  private readonly db = rockExplorerDraftDb;

  private flushInFlight = false;

  /** Drafts that were enqueued again since their last push started. */
  private readonly editedSincePush = new Set<string>();

  /** Emitted when HTTP 409 device lock stops drain for a draft. */
  readonly deviceLockConflict$ = new Subject<DeviceLockConflictEvent>();

  /** Optional hook for host (same as Subject for convenience). */
  onDeviceLockConflict: ((e: DeviceLockConflictEvent) => void) | null = null;

  /** Test seam: replace to skip real delays. */
  delayFn: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms));

  isOnline(): boolean {
    return typeof navigator !== 'undefined' && navigator.onLine;
  }

  /**
   * Id to send when a draft is created on the server. The local id doubles as
   * the server id, so every create of the same draft addresses the same row.
   */
  createIdFor(localId: string): string | undefined {
    return UUID_PATTERN.test(localId) ? localId : undefined;
  }

  /**
   * Ensure at most one upsert op per localId (coalesce).
   */
  async enqueueUpsert(localId: string): Promise<void> {
    this.editedSincePush.add(localId);
    const existing = await this.db.ops.where('localId').equals(localId).first();
    if (existing) {
      await this.db.ops.update(existing.id!, { createdAt: Date.now() });
      return;
    }
    const op: RockExplorerOpRecord = {
      localId,
      kind: 'upsert',
      createdAt: Date.now(),
    };
    await this.db.ops.add(op);
  }

  /**
   * Queue the server delete of a draft whose local row is already gone
   * (deleted while offline). Sent by the next flush.
   */
  async enqueueDelete(
    localId: string,
    serverId: string,
    deviceId: string,
  ): Promise<void> {
    await this.db.ops.add({
      localId,
      kind: 'delete',
      createdAt: Date.now(),
      serverId,
      deviceId,
    });
  }

  /** True while a queued delete for this server draft has not been sent yet. */
  async hasPendingDelete(serverId: string): Promise<boolean> {
    const ops = await this.db.ops.toArray();
    return ops.some((op) => op.kind === 'delete' && op.serverId === serverId);
  }

  /**
   * Drain ops FIFO; optional preferLocalId first (Sync now).
   */
  async flush(options: FlushOptions = {}): Promise<void> {
    if (this.flushInFlight) {
      return;
    }
    const online =
      options.online !== undefined ? options.online : this.isOnline();
    if (!online) {
      return;
    }

    this.flushInFlight = true;
    try {
      const ops = await this.orderedOps(options.preferLocalId);
      for (const op of ops) {
        const result = await this.drainOp(op);
        if (result === 'conflict') {
          // Stop further retries for this draft; continue other drafts
          continue;
        }
      }
    } finally {
      this.flushInFlight = false;
    }
  }

  private async orderedOps(
    preferLocalId?: string,
  ): Promise<RockExplorerOpRecord[]> {
    const all = await this.db.ops.orderBy('createdAt').toArray();
    if (!preferLocalId) {
      return all;
    }
    const preferred = all.filter((o) => o.localId === preferLocalId);
    const rest = all.filter((o) => o.localId !== preferLocalId);
    return [...preferred, ...rest];
  }

  private async drainOp(
    op: RockExplorerOpRecord,
  ): Promise<'ok' | 'conflict' | 'failed'> {
    if (op.kind === 'delete') {
      return this.drainDeleteOp(op);
    }
    const draft = await this.store.get(op.localId);
    if (!draft) {
      if (op.id != null) {
        await this.db.ops.delete(op.id);
      }
      return 'ok';
    }

    await this.store.patch(op.localId, { syncStatus: 'syncing' });

    let opId = op.id;
    let attempt = 0;
    let backoff = BACKOFF_START_MS;

    while (attempt < MAX_TRANSIENT_ATTEMPTS) {
      attempt += 1;
      try {
        this.editedSincePush.delete(op.localId);
        await this.pushDraft(draft.localId);
        if (opId != null) {
          await this.db.ops.delete(opId);
        }
        if (this.editedSincePush.has(op.localId)) {
          // Edited while the request was in flight: what was sent is stale.
          // Keep an op queued and push again instead of marking it synced.
          opId = await this.requeueUpsert(op.localId);
          attempt = 0;
          backoff = BACKOFF_START_MS;
          continue;
        }
        await this.store.patch(op.localId, { syncStatus: 'synced' });
        return 'ok';
      } catch (err) {
        if (this.isDeviceLockConflict(err)) {
          const serverId = (await this.store.get(op.localId))?.serverId ?? null;
          await this.store.patch(op.localId, { syncStatus: 'error' });
          const event: DeviceLockConflictEvent = {
            localId: op.localId,
            serverId,
          };
          this.deviceLockConflict$.next(event);
          this.onDeviceLockConflict?.(event);
          // Leave op queued; do not retry this flush cycle
          return 'conflict';
        }
        // Status 0 / unreachable: fail immediately so sync chrome turns red
        // (retries only help for transient 5xx / timeouts with a real response).
        // A 4xx answer will not change on retry either: one request per flush.
        if (
          this.isNetworkFailure(err) ||
          this.isPermanentFailure(err) ||
          attempt >= MAX_TRANSIENT_ATTEMPTS
        ) {
          await this.store.patch(op.localId, { syncStatus: 'error' });
          return 'failed';
        }
        await this.store.patch(op.localId, { syncStatus: 'pending' });
        await this.delayFn(Math.min(backoff, BACKOFF_MAX_MS));
        backoff = Math.min(backoff * 2, BACKOFF_MAX_MS);
      }
    }

    await this.store.patch(op.localId, { syncStatus: 'error' });
    return 'failed';
  }

  private async drainDeleteOp(
    op: RockExplorerOpRecord,
  ): Promise<'ok' | 'failed'> {
    if (op.serverId) {
      const feature = new RockExplorerFeature();
      feature.id = op.serverId;
      feature.status = 'draft';
      feature.recordingDeviceId = op.deviceId ?? null;
      try {
        await firstValueFrom(this.api.deleteFeature(feature));
      } catch (err) {
        // Unreachable or server error: keep the op for the next flush.
        // Any other answer (gone, locked, not allowed) will not change on retry.
        const status = err instanceof HttpErrorResponse ? err.status : 0;
        if (status === 0 || status >= 500) {
          return 'failed';
        }
      }
    }
    if (op.id != null) {
      await this.db.ops.delete(op.id);
    }
    return 'ok';
  }

  private async pushDraft(localId: string): Promise<void> {
    const draft = await this.store.get(localId);
    if (!draft) {
      return;
    }
    const session = RockExplorerRecordingSession.hydrateFromSnapshot(
      draft.snapshot,
      draft.deviceId,
    );
    const feature = session.feature;
    // HTTP body uses serialize (≥2 verts); keep full paths in IDB snapshot only
    feature.paths = session.pathsForSerialize();
    feature.status = 'draft';
    feature.recordingDeviceId = draft.deviceId;

    if (draft.serverId) {
      feature.id = draft.serverId;
      try {
        await firstValueFrom(this.api.updateFeature(feature));
      } catch (err) {
        if (!this.isGoneOnServer(err)) {
          throw err;
        }
        // The server draft was deleted (feature panel, other device) while
        // this one still has unsent changes: upload it again as a new draft
        // instead of sending updates to a 404 forever.
        draft.serverId = null;
        await this.store.patch(localId, { serverId: null });
      }
    }
    if (!draft.serverId) {
      // The local id doubles as the server id, so a create that is sent again
      // after its response was lost does not leave a second server draft.
      const created = await firstValueFrom(
        this.api.createFeature(feature, this.createIdFor(localId)),
      );
      await this.store.patch(localId, {
        serverId: created.id,
        syncStatus: 'syncing',
      });
      // Keep live feature id aligned for subsequent updates in same drain
      draft.serverId = created.id;
    }

    if (draft.serverId) {
      try {
        await this.pendingImages.drainForLocalId(localId, draft.serverId);
      } catch {
        // Image drain is best-effort; draft sync already succeeded.
      }
    }
  }

  private isDeviceLockConflict(err: unknown): boolean {
    return err instanceof HttpErrorResponse && err.status === 409;
  }

  private isGoneOnServer(err: unknown): boolean {
    return err instanceof HttpErrorResponse && err.status === 404;
  }

  /** Client errors other than lock conflict, request timeout and rate limit. */
  private isPermanentFailure(err: unknown): boolean {
    return (
      err instanceof HttpErrorResponse &&
      err.status >= 400 &&
      err.status < 500 &&
      ![408, 409, 429].includes(err.status)
    );
  }

  private isNetworkFailure(err: unknown): boolean {
    return err instanceof HttpErrorResponse && err.status === 0;
  }

  /** Make sure an upsert op is queued for the draft and return its id. */
  private async requeueUpsert(localId: string): Promise<number | undefined> {
    const existing = await this.db.ops
      .where('localId')
      .equals(localId)
      .filter((o) => o.kind === 'upsert')
      .first();
    if (existing) {
      return existing.id;
    }
    return this.db.ops.add({ localId, kind: 'upsert', createdAt: Date.now() });
  }
}
