/**
 * Sync chrome / sessions list status.
 *
 * Keys built at runtime, listed for transloco-keys-manager:
 * t(rockExplorer.syncStatus.pending)
 * t(rockExplorer.syncStatus.syncing)
 * t(rockExplorer.syncStatus.synced)
 * t(rockExplorer.syncStatus.error)
 */
export type DraftSyncStatus = 'pending' | 'syncing' | 'synced' | 'error';

/**
 * Full local session snapshot for IndexedDB (NOT API serialize).
 * Preserves open 0–1 vertex GPS paths and client-only session fields.
 */
export interface RockExplorerDraftSnapshot {
  /** Plain JSON clone of the feature including all paths. */
  feature: Record<string, unknown>;
  /** Client-only pause/resume — not synced to the API. */
  recordingState: 'recording' | 'paused';
  activePathId: string | null;
  keptSinceSync: number;
  lastSyncAtMs: number;
  lastKept: { lng: number; lat: number } | null;
}

/** IndexedDB drafts table row. */
export interface RockExplorerDraftRecord {
  localId: string;
  serverId: string | null;
  deviceId: string;
  title: string | null;
  recordingState: 'recording' | 'paused';
  syncStatus: DraftSyncStatus;
  updatedAt: number;
  snapshot: RockExplorerDraftSnapshot;
}

/**
 * Outbound op queue row — read-at-drain (no heavy payload).
 * Coalesce to at most one upsert per localId.
 * A delete op outlives its local draft row, so it carries what the request needs.
 */
export interface RockExplorerOpRecord {
  id?: number;
  localId: string;
  kind: 'upsert' | 'delete';
  createdAt: number;
  /** Delete ops only: server feature to delete. */
  serverId?: string;
  /** Delete ops only: device id for the server's draft lock. */
  deviceId?: string;
}

/** Queued geotagged image waiting for draft serverId. */
export interface RockExplorerPendingImageRecord {
  id: string;
  localId: string;
  blob: Blob;
  mimeType: string;
  fileName: string;
  lat: number;
  lng: number;
  createdAt: number;
}
