import Dexie, { type EntityTable } from 'dexie';
import { BehaviorSubject } from 'rxjs';
import type {
  RockExplorerDraftRecord,
  RockExplorerOpRecord,
  RockExplorerPendingImageRecord,
} from './rock-explorer-draft.types';

/**
 * Base database name. Every user gets an own database named
 * `<base>.<user id>`; the bare name is the store from before drafts were
 * bound to a user (and the one used while no user is set, e.g. in tests).
 */
export const ROCK_EXPLORER_DB_NAME = 'localcrag.rockExplorer';

export type RockExplorerDraftDb = Dexie & {
  drafts: EntityTable<RockExplorerDraftRecord, 'localId'>;
  ops: EntityTable<RockExplorerOpRecord, 'id'>;
  pendingImages: EntityTable<RockExplorerPendingImageRecord, 'id'>;
};

function createDraftDb(name: string): RockExplorerDraftDb {
  const db = new Dexie(name) as RockExplorerDraftDb;
  db.version(1).stores({
    drafts: 'localId, serverId, updatedAt, syncStatus, deviceId',
    ops: '++id, localId, createdAt',
  });
  db.version(2).stores({
    drafts: 'localId, serverId, updatedAt, syncStatus, deviceId',
    ops: '++id, localId, createdAt',
    pendingImages: 'id, localId, createdAt',
  });
  return db;
}

/**
 * Move the drafts of the old database that was shared by all users of the
 * browser into the database of the user who opens Rock Explorer first, so no
 * unsynced recording is lost by the update. Best effort: on failure the old
 * database is kept for the next attempt.
 */
async function adoptUnscopedDrafts(target: RockExplorerDraftDb): Promise<void> {
  try {
    if (!(await Dexie.exists(ROCK_EXPLORER_DB_NAME))) {
      return;
    }
    const unscoped = createDraftDb(ROCK_EXPLORER_DB_NAME);
    const [drafts, ops, pendingImages] = await Promise.all([
      unscoped.drafts.toArray(),
      unscoped.ops.toArray(),
      unscoped.pendingImages.toArray(),
    ]);
    await target.transaction(
      'rw',
      target.drafts,
      target.ops,
      target.pendingImages,
      async () => {
        await target.drafts.bulkPut(drafts);
        await target.ops.bulkPut(ops);
        await target.pendingImages.bulkPut(pendingImages);
      },
    );
    await unscoped.delete();
  } catch {
    // Keep the old database; the drafts of this user's own database still work.
  }
}

let activeUserId: string | null = null;
let activeDb = createDraftDb(ROCK_EXPLORER_DB_NAME);

/** Emits the user id whose drafts {@link rockExplorerDraftDb} currently holds. */
export const rockExplorerDraftDbUser$ = new BehaviorSubject<string | null>(
  null,
);

/**
 * Bind the local draft store to a user. Drafts, queued sync ops and queued
 * photos are kept per user, so on a shared browser one user never sees or
 * uploads what another user recorded. Nothing is deleted on a user change:
 * the previous user's unsynced work waits in their own database.
 */
export function useRockExplorerDraftDbForUser(userId: string | null): void {
  if (userId === activeUserId) {
    return;
  }
  activeUserId = userId;
  if (userId) {
    const db = createDraftDb(`${ROCK_EXPLORER_DB_NAME}.${userId}`);
    // Runs before any queued read or write on the new database.
    db.on('ready', (vipDb) =>
      adoptUnscopedDrafts(vipDb as RockExplorerDraftDb),
    );
    activeDb = db;
  } else {
    activeDb = createDraftDb(ROCK_EXPLORER_DB_NAME);
  }
  rockExplorerDraftDbUser$.next(userId);
}

/**
 * Dexie DB for Rock Explorer offline drafts + outbox of the current user.
 * A stable reference that always forwards to the database selected with
 * {@link useRockExplorerDraftDbForUser}.
 */
export const rockExplorerDraftDb = new Proxy({} as RockExplorerDraftDb, {
  get: (_target, property) => {
    const value = Reflect.get(activeDb, property) as unknown;
    return typeof value === 'function' ? value.bind(activeDb) : value;
  },
});
