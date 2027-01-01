import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslocoService } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { toast } from '@spartan-ng/brain/sonner';
import { FeatureCollection, Geometry, Polygon } from 'geojson';
import { Observable, firstValueFrom, from, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { RockExplorerFeature } from '../../models/rock-explorer-feature';
import { Tag } from '../../models/tag';
import { selectShowOfflineAlert } from '../../ngrx/selectors/app-level-alerts.selectors';
import { selectCurrentUser } from '../../ngrx/selectors/auth.selectors';
import { GalleryService } from '../../services/crud/gallery.service';
import { RockExplorerService } from '../../services/crud/rock-explorer.service';
import { UploadService } from '../../services/crud/upload.service';
import { RockExplorerImageLocations } from './map/rock-explorer-image-locations';
import { RockExplorerMapLayers } from './map/rock-explorer-map-layers';
import { RockExplorerDraftReconcileService } from './offline/rock-explorer-draft-reconcile.service';
import {
  RockExplorerDraftStoreService,
  deleteRockExplorerDraftDb,
} from './offline/rock-explorer-draft-store.service';
import { RockExplorerDraftSyncService } from './offline/rock-explorer-draft-sync.service';
import {
  rockExplorerDraftDb,
  useRockExplorerDraftDbForUser,
} from './offline/rock-explorer-draft.db';
import { RockExplorerPendingImageService } from './offline/rock-explorer-pending-image.service';
import { RockExplorerRecordingSession } from './rock-explorer-recording';
import {
  RockExplorerRecordingFacade,
  RockExplorerRecordingFacadeHost,
} from './rock-explorer-recording.facade';
import { RockExplorerUiService } from './rock-explorer-ui.service';

vi.mock('maplibre-gl', () => ({
  LngLatBounds: class {
    private coords: unknown[] = [];
    extend(coord: unknown) {
      this.coords.push(coord);
      return this;
    }
    isEmpty() {
      return this.coords.length === 0;
    }
  },
}));

type GeoCallback = (pos: GeolocationPosition) => void;

class FakeGeolocation {
  private nextId = 1;
  readonly watchers = new Map<number, GeoCallback>();
  readonly denied = new Map<number, (error: { code: number }) => void>();
  watchPosition = vi.fn(
    (success: GeoCallback, error: (error: { code: number }) => void) => {
      const id = this.nextId++;
      this.watchers.set(id, success);
      this.denied.set(id, error);
      return id;
    },
  );
  clearWatch = vi.fn((id: number) => {
    this.watchers.delete(id);
    this.denied.delete(id);
  });
  getCurrentPosition = vi.fn((success: GeoCallback) => {
    success(position(8, 50));
  });

  emit(lng: number, lat: number): void {
    for (const watcher of [...this.watchers.values()]) {
      watcher(position(lng, lat));
    }
  }

  /** GeolocationPositionError codes: 1 denied, 2 unavailable, 3 timeout. */
  fail(code: number): void {
    for (const error of [...this.denied.values()]) {
      error({ code });
    }
  }

  deny(): void {
    this.fail(1);
  }
}

function position(lng: number, lat: number): GeolocationPosition {
  return {
    coords: { longitude: lng, latitude: lat },
    timestamp: Date.now(),
  } as GeolocationPosition;
}

/** Three fixes ≥5 m apart that span a triangle. */
const TRIANGLE: [number, number][] = [
  [8, 50],
  [8.001, 50],
  [8.001, 50.001],
];

describe('RockExplorerRecordingFacade', () => {
  let ui: RockExplorerUiService;
  let store: RockExplorerDraftStoreService;
  let sync: RockExplorerDraftSyncService;
  let mockStore: MockStore;
  let geo: FakeGeolocation;
  let originalGeolocation: PropertyDescriptor | undefined;
  let online: boolean;
  let api: {
    createFeature: Mock;
    updateFeature: Mock;
    publishFeature: Mock;
    deleteFeature: Mock;
    cloneFeature: Mock;
    listDrafts: Mock;
  };
  let pendingImages: {
    listGpsPins: Mock;
    listAllGpsPins: Mock;
    enqueue: Mock;
    drainForLocalId: Mock;
  };
  let reconcile: { pullAndMerge: Mock };
  let layers: Record<
    | 'setPaths'
    | 'clearDraft'
    | 'ensureMiscOverlayLayers'
    | 'setLocalDrafts'
    | 'clearLocalDrafts',
    Mock
  >;
  let images: {
    data: FeatureCollection<Geometry>;
    loadFeature: Mock;
    refreshDraftPins: Mock;
    clearLivePins: Mock;
    appendLivePin: Mock;
  };
  let map: { easeTo: Mock; fitBounds: Mock };
  let host: RockExplorerRecordingFacadeHost;
  let facade: RockExplorerRecordingFacade;
  let toasts: Record<
    'warning' | 'error' | 'info' | 'success' | 'message',
    Mock
  >;

  function createFacade(): RockExplorerRecordingFacade {
    return TestBed.runInInjectionContext(
      () => new RockExplorerRecordingFacade(host),
    );
  }

  function serverFeature(id: string): RockExplorerFeature {
    const feature = new RockExplorerFeature();
    feature.id = id;
    feature.status = 'draft';
    return feature;
  }

  beforeEach(async () => {
    await deleteRockExplorerDraftDb();
    online = true;
    geo = new FakeGeolocation();
    originalGeolocation = Object.getOwnPropertyDescriptor(
      navigator,
      'geolocation',
    );
    Object.defineProperty(navigator, 'geolocation', {
      value: geo,
      configurable: true,
    });

    toasts = {
      warning: vi.spyOn(toast, 'warning').mockReturnValue('') as Mock,
      error: vi.spyOn(toast, 'error').mockReturnValue('') as Mock,
      info: vi.spyOn(toast, 'info').mockReturnValue('') as Mock,
      success: vi.spyOn(toast, 'success').mockReturnValue('') as Mock,
      message: vi.spyOn(toast, 'message').mockReturnValue('') as Mock,
    };

    api = {
      createFeature: vi.fn(() => of(serverFeature('srv-1'))),
      updateFeature: vi.fn((f: RockExplorerFeature) => of(f)),
      publishFeature: vi.fn((f: RockExplorerFeature) => {
        const published = serverFeature(f.id);
        published.status = 'published';
        return of(published);
      }),
      deleteFeature: vi.fn(() => of(null)),
      cloneFeature: vi.fn(() => of(serverFeature('srv-clone'))),
      listDrafts: vi.fn(() => of([])),
    };
    pendingImages = {
      listGpsPins: vi.fn().mockResolvedValue([]),
      listAllGpsPins: vi.fn().mockResolvedValue([]),
      enqueue: vi.fn().mockResolvedValue('pending-1'),
      drainForLocalId: vi.fn().mockResolvedValue(0),
    };
    reconcile = {
      pullAndMerge: vi
        .fn()
        .mockResolvedValue({ inserted: 0, replaced: 0, deleted: 0 }),
    };

    TestBed.configureTestingModule({
      providers: [
        RockExplorerUiService,
        provideMockStore({
          selectors: [
            { selector: selectShowOfflineAlert, value: false },
            { selector: selectCurrentUser, value: null },
          ],
        }),
        { provide: RockExplorerService, useValue: api },
        { provide: RockExplorerPendingImageService, useValue: pendingImages },
        { provide: RockExplorerDraftReconcileService, useValue: reconcile },
        { provide: GalleryService, useValue: {} },
        { provide: UploadService, useValue: {} },
        {
          provide: TranslocoService,
          useValue: { translate: (key: string) => key },
        },
      ],
    });
    ui = TestBed.inject(RockExplorerUiService);
    store = TestBed.inject(RockExplorerDraftStoreService);
    sync = TestBed.inject(RockExplorerDraftSyncService);
    mockStore = TestBed.inject(MockStore);
    sync.delayFn = () => Promise.resolve();
    vi.spyOn(sync, 'isOnline').mockImplementation(() => online);
    await store.probeOpen();

    layers = {
      setPaths: vi.fn(),
      clearDraft: vi.fn(),
      ensureMiscOverlayLayers: vi.fn(),
      setLocalDrafts: vi.fn(),
      clearLocalDrafts: vi.fn(),
    };
    images = {
      data: { type: 'FeatureCollection', features: [] },
      loadFeature: vi.fn(),
      refreshDraftPins: vi.fn().mockResolvedValue(undefined),
      clearLivePins: vi.fn(),
      appendLivePin: vi.fn(),
    };
    map = { easeTo: vi.fn(), fitBounds: vi.fn() };
    host = {
      map: map as unknown as RockExplorerRecordingFacadeHost['map'],
      layers: layers as unknown as RockExplorerMapLayers,
      ui,
      images: images as unknown as RockExplorerImageLocations,
      cdr: { markForCheck: vi.fn() } as never,
      destroyRef: TestBed.inject(DestroyRef),
      openConfirm: vi.fn(),
      reloadFeatures: vi.fn(),
      applyFeatureToPanel: vi.fn(),
      openEditPanel: vi.fn(),
      closePanel: vi.fn(),
      cancelPathDraw: vi.fn(),
      setRockExplorerDrawMode: vi.fn(),
      fitMapToPositions: vi.fn(),
      triggerGeolocate: vi.fn(),
      getRecordImageInputElement: () => undefined,
    };
    facade = createFacade();
  });

  afterEach(async () => {
    facade.destroy();
    TestBed.resetTestingModule();
    if (originalGeolocation) {
      Object.defineProperty(navigator, 'geolocation', originalGeolocation);
    } else {
      delete (navigator as unknown as Record<string, unknown>)['geolocation'];
    }
    vi.restoreAllMocks();
    await deleteRockExplorerDraftDb();
  });

  async function enterRecord(): Promise<string> {
    facade.enterRecordMode();
    await vi.waitFor(() => expect(ui.recordModeActive()).toBe(true));
    return ui.activeLocalDraftId()!;
  }

  async function recordTriangle(): Promise<string> {
    const localId = await enterRecord();
    for (const [lng, lat] of TRIANGLE) {
      geo.emit(lng, lat);
    }
    await facade.persistAndSync(true);
    return localId;
  }

  describe('online state', () => {
    it('follows browser online/offline events and the app offline banner', () => {
      facade.init();
      expect(ui.online()).toBe(true);
      window.dispatchEvent(new Event('offline'));
      expect(ui.online()).toBe(false);
      window.dispatchEvent(new Event('online'));
      expect(ui.online()).toBe(true);
      mockStore.overrideSelector(selectShowOfflineAlert, true);
      mockStore.refreshState();
      expect(ui.online()).toBe(false);
    });

    it('disables Record when draft storage cannot be opened', async () => {
      vi.spyOn(store, 'probeOpen').mockResolvedValue(false);
      await facade.probeDraftStorage();
      expect(ui.storageOk()).toBe(false);
      expect(toasts.error).toHaveBeenCalledWith(
        'rockExplorer.storageUnavailable',
      );
      facade.enterRecordMode();
      await Promise.resolve();
      expect(ui.recordModeActive()).toBe(false);
    });
  });

  describe('start', () => {
    it('starts a new recording session and the GPS watch', async () => {
      ui.drawMode.set('polygon');
      ui.sessionsPanelOpen.set(true);
      ui.listPanelOpen.set(true);
      ui.showFilters.set(true);
      const localId = await enterRecord();

      expect(localId).toBeTruthy();
      expect(ui.hasRecordingSession()).toBe(true);
      expect(ui.recordingState()).toBe('recording');
      expect(ui.hasActiveRecordPath()).toBe(true);
      expect(ui.syncStatus()).toBe('pending');
      expect(ui.drawMode()).toBe('select');
      expect(ui.sessionsPanelOpen()).toBe(false);
      expect(ui.listPanelOpen()).toBe(false);
      expect(ui.showFilters()).toBe(false);
      expect(host.setRockExplorerDrawMode).toHaveBeenCalledWith('select');
      expect(host.closePanel).toHaveBeenCalled();
      expect(geo.watchPosition).toHaveBeenCalledTimes(1);
      expect(host.triggerGeolocate).toHaveBeenCalled();
    });

    it('appends kept fixes, zooms close on the first one and syncs the new draft', async () => {
      const localId = await enterRecord();
      geo.emit(8, 50);
      geo.emit(8.00001, 50); // closer than 5 m, dropped
      geo.emit(8.001, 50);
      expect(ui.recordPathVertexCount()).toBe(2);
      expect(map.easeTo).toHaveBeenCalledTimes(2);
      expect(map.easeTo.mock.calls[0][0]).toMatchObject({ zoom: 30 });
      expect(map.easeTo.mock.calls[1][0].zoom).toBeUndefined();
      expect(layers.setPaths).toHaveBeenCalled();

      await facade.persistAndSync(true);
      expect(api.createFeature).toHaveBeenCalledTimes(1);
      const draft = await store.get(localId);
      expect(draft?.serverId).toBe('srv-1');
      expect(draft?.syncStatus).toBe('synced');
      expect(ui.syncStatus()).toBe('synced');
    });

    it('exits Record mode when location permission is denied', async () => {
      await enterRecord();
      geo.deny();
      expect(toasts.error).toHaveBeenCalledWith('rockExplorer.recordGeoDenied');
      await vi.waitFor(() => expect(ui.recordModeActive()).toBe(false));
    });

    it.each([
      [2, 'position unavailable'],
      [3, 'timeout'],
    ])(
      'keeps recording on a temporary GPS error (code %i, %s)',
      async (code) => {
        await enterRecord();
        geo.emit(8, 50);

        geo.fail(code);
        await Promise.resolve();

        expect(toasts.error).not.toHaveBeenCalled();
        expect(ui.recordModeActive()).toBe(true);
        expect(geo.clearWatch).not.toHaveBeenCalled();
        // The watch is still alive: the next fix extends the track.
        geo.emit(8.001, 50);
        expect(ui.recordPathVertexCount()).toBe(2);
      },
    );
  });

  describe('pause and resume', () => {
    it('pause stops appending fixes and persists the paused state', async () => {
      const localId = await enterRecord();
      geo.emit(8, 50);
      facade.pauseRecording();
      expect(ui.recordingState()).toBe('paused');
      geo.emit(8.001, 50);
      expect(ui.recordPathVertexCount()).toBe(1);
      await facade.persistAndSync(true);
      expect((await store.get(localId))?.recordingState).toBe('paused');
    });

    it('resume restarts recording on the same path', async () => {
      await enterRecord();
      geo.emit(8, 50);
      facade.pauseRecording();
      facade.resumeRecording();
      expect(ui.recordingState()).toBe('recording');
      geo.emit(8.001, 50);
      expect(ui.recordPathVertexCount()).toBe(2);
    });

    it('ignores pause/resume outside of Record mode', () => {
      facade.pauseRecording();
      facade.resumeRecording();
      expect(ui.recordingState()).toBeNull();
    });
  });

  describe('paths', () => {
    it('refuses to finish a path with fewer than two points', async () => {
      await enterRecord();
      geo.emit(8, 50);
      facade.finishRecordPath();
      expect(toasts.warning).toHaveBeenCalledWith(
        'rockExplorer.recordFinishPathTooShort',
      );
      expect(ui.hasActiveRecordPath()).toBe(true);
    });

    it('finishes a path, then starts a new one on request', async () => {
      await enterRecord();
      geo.emit(8, 50);
      geo.emit(8.001, 50);
      facade.finishRecordPath();
      expect(ui.hasActiveRecordPath()).toBe(false);
      expect(ui.recordingState()).toBe('paused');

      facade.newRecordPath();
      expect(ui.hasActiveRecordPath()).toBe(true);
      expect(ui.recordingState()).toBe('recording');
      expect(ui.recordPathVertexCount()).toBe(0);
      // A second call while a path is open is a no-op.
      facade.newRecordPath();
      await facade.persistAndSync(true);
      const draft = await store.get(ui.activeLocalDraftId()!);
      expect(draft?.snapshot.feature['paths']).toHaveLength(2);
    });

    it('paints the recorded track again after the host cleared the path overlay', async () => {
      await enterRecord();
      geo.emit(8, 50);
      geo.emit(8.001, 50);
      // Closing the feature panel or a base style switch empties the layer;
      // the user stands still, so no further GPS fix repaints it.
      layers.setPaths.mockClear();

      facade.restoreRecordingPathsOnMap();

      expect(layers.setPaths).toHaveBeenCalledTimes(1);
      const painted = layers.setPaths.mock.lastCall![0].features;
      expect(painted).toHaveLength(1);
      expect(painted[0].geometry.coordinates).toEqual([
        [8, 50],
        [8.001, 50],
      ]);
    });

    it('leaves the path overlay alone outside Record mode', async () => {
      await enterRecord();
      geo.emit(8, 50);
      geo.emit(8.001, 50);
      await facade.exitRecordModeAsync();
      layers.setPaths.mockClear();

      facade.restoreRecordingPathsOnMap();

      expect(layers.setPaths).not.toHaveBeenCalled();
    });
  });

  describe('finish (exit Record)', () => {
    it('stops GPS, closes the open path and builds a hull polygon for the draft', async () => {
      const localId = await recordTriangle();
      await facade.exitRecordModeAsync();

      expect(geo.clearWatch).toHaveBeenCalled();
      expect(geo.watchers.size).toBe(0);
      expect(ui.recordModeActive()).toBe(false);
      // The session survives so the draft can be continued.
      expect(ui.hasRecordingSession()).toBe(true);
      expect(ui.hasActiveRecordPath()).toBe(false);
      expect(layers.setPaths).toHaveBeenLastCalledWith({
        type: 'FeatureCollection',
        features: [],
      });

      const draft = await store.get(localId);
      const geometry = draft?.snapshot.feature['geometry'] as Polygon;
      expect(geometry.type).toBe('Polygon');
      expect(geometry.coordinates[0]).toHaveLength(4);
      expect(draft?.recordingState).toBe('paused');

      const drafts = layers.setLocalDrafts.mock.lastCall![0];
      expect(drafts.features).toHaveLength(1);
      expect(drafts.features[0].properties.localId).toBe(localId);
      expect(images.refreshDraftPins).toHaveBeenCalled();
    });

    it('keeps a draft without polygon when there are too few points', async () => {
      const localId = await enterRecord();
      geo.emit(8, 50);
      await facade.exitRecordModeAsync();
      const draft = await store.get(localId);
      expect(draft?.snapshot.feature['geometry']).toBeNull();
      expect(layers.setLocalDrafts.mock.lastCall![0].features).toEqual([]);
    });
  });

  describe('offline drafts', () => {
    it('keeps recording to IndexedDB while offline and syncs once back online', async () => {
      facade.init();
      await vi.waitFor(() => expect(ui.storageOk()).toBe(true));
      online = false;
      window.dispatchEvent(new Event('offline'));

      const localId = await recordTriangle();
      expect(api.createFeature).not.toHaveBeenCalled();
      const offlineDraft = await store.get(localId);
      expect(offlineDraft?.syncStatus).toBe('pending');
      expect(offlineDraft?.serverId).toBeNull();
      expect(ui.syncStatus()).toBe('pending');

      online = true;
      window.dispatchEvent(new Event('online'));
      await vi.waitFor(async () =>
        expect((await store.get(localId))?.syncStatus).toBe('synced'),
      );
      expect(api.createFeature).toHaveBeenCalledTimes(1);
      expect((await store.get(localId))?.serverId).toBe('srv-1');
      await vi.waitFor(() =>
        expect(reconcile.pullAndMerge).toHaveBeenCalledWith({
          activeLocalId: localId,
        }),
      );
    });

    it('marks the draft as errored when the server rejects the sync', async () => {
      api.createFeature.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 0 })),
      );
      const localId = await recordTriangle();
      expect((await store.get(localId))?.syncStatus).toBe('error');
      expect(ui.syncStatus()).toBe('error');
    });

    it('does not sync now when storage is unavailable', async () => {
      ui.storageOk.set(false);
      const flush = vi.spyOn(sync, 'flush');
      await facade.onSyncNow();
      expect(flush).not.toHaveBeenCalled();
    });
  });

  describe('resume after reload', () => {
    it('continues a stored draft paused, without starting GPS', async () => {
      const localId = await recordTriangle();
      await facade.exitRecordModeAsync();
      facade.destroy();
      geo.watchPosition.mockClear();

      // A fresh facade, as after a page reload.
      ui.hasRecordingSession.set(false);
      ui.activeLocalDraftId.set(null);
      ui.recordingState.set(null);
      facade = createFacade();
      await facade.continueDraft(localId);

      expect(ui.recordModeActive()).toBe(true);
      expect(ui.activeLocalDraftId()).toBe(localId);
      expect(ui.recordingState()).toBe('paused');
      expect(ui.syncStatus()).toBe('synced');
      expect(geo.watchPosition).not.toHaveBeenCalled();
      expect(images.loadFeature).toHaveBeenCalledWith('srv-1');
      expect(map.fitBounds).toHaveBeenCalled();

      facade.resumeRecording();
      expect(geo.watchPosition).toHaveBeenCalledTimes(1);
      expect(ui.hasActiveRecordPath()).toBe(true);
      geo.emit(8.002, 50.002);
      geo.emit(8.003, 50.002);
      await facade.persistAndSync(true);
      const draft = await store.get(localId);
      const paths = draft?.snapshot.feature['paths'] as unknown[];
      expect(paths).toHaveLength(2);
      expect(api.updateFeature).toHaveBeenCalled();
    });

    it('fits the map to the stored paths when the draft has no polygon yet', async () => {
      const localId = await enterRecord();
      geo.emit(8, 50);
      geo.emit(8.001, 50);
      facade.pauseRecording();
      await facade.persistAndSync(true);
      ui.recordModeActive.set(false);
      facade.destroy();

      facade = createFacade();
      await facade.continueDraft(localId);
      expect(host.fitMapToPositions).toHaveBeenCalledWith([
        [8, 50],
        [8.001, 50],
      ]);
    });

    it('refuses to switch drafts while recording', async () => {
      await enterRecord();
      await facade.continueDraft('other');
      expect(toasts.warning).toHaveBeenCalledWith(
        'rockExplorer.exitRecordBeforeSwitch',
      );
    });

    it('ignores unknown drafts', async () => {
      await facade.continueDraft('missing');
      expect(ui.recordModeActive()).toBe(false);
    });
  });

  describe('discard', () => {
    function acceptConfirm(): void {
      const options = vi.mocked(host.openConfirm).mock.lastCall![0];
      expect(options.destructive).toBe(true);
      options.accept!();
    }

    it('deletes the active draft locally and on the server', async () => {
      const localId = await recordTriangle();
      facade.confirmDeleteDraft(localId);
      acceptConfirm();

      await vi.waitFor(() => expect(api.deleteFeature).toHaveBeenCalled());
      const deleted = api.deleteFeature.mock
        .lastCall![0] as RockExplorerFeature;
      expect(deleted.id).toBe('srv-1');
      expect(deleted.status).toBe('draft');
      expect(deleted.recordingDeviceId).toBeTruthy();
      expect(await store.get(localId)).toBeUndefined();
      expect(ui.recordModeActive()).toBe(false);
      expect(ui.hasRecordingSession()).toBe(false);
      expect(ui.activeLocalDraftId()).toBeNull();
      expect(ui.syncStatus()).toBeNull();
      expect(geo.watchers.size).toBe(0);
    });

    it('only deletes locally while offline', async () => {
      const localId = await recordTriangle();
      online = false;
      facade.confirmDeleteDraft(localId);
      acceptConfirm();
      await vi.waitFor(async () =>
        expect(await store.get(localId)).toBeUndefined(),
      );
      await vi.waitFor(() =>
        expect(images.refreshDraftPins).toHaveBeenCalled(),
      );
      expect(api.deleteFeature).not.toHaveBeenCalled();
    });

    it('deletes the server copy of a draft deleted offline once back online', async () => {
      const localId = await recordTriangle();
      online = false;
      facade.confirmDeleteDraft(localId);
      acceptConfirm();
      await vi.waitFor(async () =>
        expect(await sync.hasPendingDelete('srv-1')).toBe(true),
      );
      expect(api.deleteFeature).not.toHaveBeenCalled();

      online = true;
      await facade.flushDraftQueue();

      expect(api.deleteFeature).toHaveBeenCalledTimes(1);
      const deleted = api.deleteFeature.mock
        .lastCall![0] as RockExplorerFeature;
      expect(deleted.id).toBe('srv-1');
      expect(deleted.recordingDeviceId).toBeTruthy();
      expect(await sync.hasPendingDelete('srv-1')).toBe(false);
    });

    it('tells the user when the server copy could not be deleted', async () => {
      const localId = await recordTriangle();
      api.deleteFeature.mockReturnValue(throwError(() => new Error('500')));
      facade.confirmDeleteDraft(localId);
      acceptConfirm();
      await vi.waitFor(() =>
        expect(toasts.message).toHaveBeenCalledWith(
          'rockExplorer.deleteServerRemains',
        ),
      );
    });
  });

  describe('publish', () => {
    it('warns when there is no draft to publish', async () => {
      await facade.beginPublishDraft();
      expect(toasts.warning).toHaveBeenCalledWith(
        'rockExplorer.publishNoDraft',
      );
      expect(facade.publishDialogVisible()).toBe(false);
    });

    it('refuses to publish offline', async () => {
      const localId = await recordTriangle();
      ui.online.set(false);
      await facade.beginPublishDraft(localId);
      expect(toasts.warning).toHaveBeenCalledWith(
        'rockExplorer.cannotPublishOffline',
      );
      expect(facade.publishDialogVisible()).toBe(false);
    });

    it('prefills the dialog from the session and keeps Record chrome for the active draft', async () => {
      const localId = await recordTriangle();
      const edited = serverFeature('srv-1');
      edited.title = 'Hidden wall';
      edited.description = 'Behind the trees';
      edited.potential = 'HIGH' as RockExplorerFeature['potential'];
      facade.syncRecordingSessionFromEditedFeature(edited);

      await facade.beginPublishDraft(localId);
      expect(facade.publishDialogVisible()).toBe(true);
      expect(ui.recordModeActive()).toBe(true);
      expect(geo.watchers.size).toBe(0);
      expect(facade.publishTitle).toBe('Hidden wall');
      expect(facade.publishDescription).toBe('Behind the trees');
      expect(facade.publishPotential).toBe('HIGH');

      facade.cancelPublishDialog();
      expect(facade.publishDialogVisible()).toBe(false);
    });

    it('requires a potential before publishing', async () => {
      const localId = await recordTriangle();
      await facade.beginPublishDraft(localId);
      facade.publishPotential = null;
      await facade.confirmPublishDialog();
      expect(toasts.warning).toHaveBeenCalledWith(
        'rockExplorer.publishPotentialRequired',
      );
      expect(api.publishFeature).not.toHaveBeenCalled();
    });

    it('publishes with a hull geometry and clears the local draft', async () => {
      const localId = await recordTriangle();
      await facade.beginPublishDraft(localId);
      facade.publishPotential = 'MEDIUM';
      facade.publishTitle = '  Big block  ';
      facade.publishDescription = '   ';
      await facade.confirmPublishDialog();

      expect(api.publishFeature).toHaveBeenCalledTimes(1);
      const [feature, deviceId] = api.publishFeature.mock.lastCall! as [
        RockExplorerFeature,
        string,
      ];
      expect(feature.id).toBe('srv-1');
      expect(feature.status).toBe('published');
      expect(feature.potential).toBe('MEDIUM');
      expect(feature.title).toBe('Big block');
      expect(feature.description).toBeNull();
      expect(feature.recordingDeviceId).toBeNull();
      expect(feature.geometry?.type).toBe('Polygon');
      expect(feature.paths.length).toBe(1);
      expect(deviceId).toBeTruthy();

      expect(pendingImages.drainForLocalId).toHaveBeenCalledWith(
        localId,
        'srv-1',
      );
      expect(await store.get(localId)).toBeUndefined();
      expect(ui.recordModeActive()).toBe(false);
      expect(ui.hasRecordingSession()).toBe(false);
      expect(facade.publishDialogVisible()).toBe(false);
      expect(facade.publishInFlight()).toBe(false);
      expect(host.reloadFeatures).toHaveBeenCalled();
      expect(images.clearLivePins).toHaveBeenCalled();
      expect(host.applyFeatureToPanel).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'srv-1', status: 'published' }),
        false,
      );
      expect(toasts.success).toHaveBeenCalledWith(
        'rockExplorer.publishSuccess',
      );
    });

    it('uploads queued images to the draft before publishing', async () => {
      const localId = await recordTriangle();
      await facade.beginPublishDraft(localId);
      facade.publishPotential = 'LOW';
      pendingImages.drainForLocalId.mockClear();
      const order: string[] = [];
      pendingImages.drainForLocalId.mockImplementation(async () => {
        order.push('images');
        return 0;
      });
      api.publishFeature.mockImplementation((f: RockExplorerFeature) => {
        order.push('publish');
        return of(serverFeature(f.id));
      });

      await facade.confirmPublishDialog();

      expect(order).toEqual(['images', 'publish']);
      expect(pendingImages.drainForLocalId).toHaveBeenCalledTimes(1);
    });

    it('does not publish or drop the draft while queued images fail to upload', async () => {
      const localId = await recordTriangle();
      await facade.beginPublishDraft(localId);
      facade.publishPotential = 'LOW';
      pendingImages.drainForLocalId.mockResolvedValue(1);

      await facade.confirmPublishDialog();

      expect(api.publishFeature).not.toHaveBeenCalled();
      expect(toasts.error).toHaveBeenCalledWith(
        'rockExplorer.publishImagesPending',
      );
      expect(toasts.success).not.toHaveBeenCalledWith(
        'rockExplorer.publishSuccess',
      );
      expect(await store.get(localId)).toBeDefined();
      expect(facade.publishDialogVisible()).toBe(true);
      expect(facade.publishInFlight()).toBe(false);
    });

    it('reports a device lock conflict and keeps the draft', async () => {
      const localId = await recordTriangle();
      await facade.beginPublishDraft(localId);
      facade.publishPotential = 'LOW';
      api.publishFeature.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 409 })),
      );
      await facade.confirmPublishDialog();
      expect(toasts.error).toHaveBeenCalledWith('rockExplorer.deviceLockTitle');
      expect(await store.get(localId)).toBeDefined();
      expect(facade.publishDialogVisible()).toBe(true);
      expect(facade.publishInFlight()).toBe(false);
    });

    it('publishes a centroid point when there are fewer than three anchors', async () => {
      const localId = await enterRecord();
      geo.emit(8, 50);
      geo.emit(8.002, 50);
      await facade.beginPublishDraft(localId);
      facade.publishPotential = 'LOW';
      await facade.confirmPublishDialog();
      const [feature] = api.publishFeature.mock.lastCall! as [
        RockExplorerFeature,
      ];
      expect(feature.geometry?.type).toBe('Point');
      expect(
        (feature.geometry as { coordinates: number[] }).coordinates[0],
      ).toBeCloseTo(8.001);
    });

    it('leaves image pins of other local drafts out of the published geometry', async () => {
      const localId = await recordTriangle();
      const pin = (lng: number, lat: number, pinLocalId?: string) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [lng, lat] },
        properties: { draftImage: true, localId: pinLocalId },
      });
      images.data = {
        type: 'FeatureCollection',
        features: [
          pin(9, 51, 'other-draft'),
          pin(8.002, 50.002, localId),
          pin(8.003, 50.003),
        ],
      };
      await facade.beginPublishDraft(localId);
      facade.publishPotential = 'LOW';
      await facade.confirmPublishDialog();

      const [feature] = api.publishFeature.mock.lastCall! as [
        RockExplorerFeature,
      ];
      const ring = (feature.geometry as Polygon).coordinates[0];
      expect(ring.some(([lng, lat]) => lng === 9 && lat === 51)).toBe(false);
      expect(ring).toContainEqual([8.002, 50.002]);
      expect(ring).toContainEqual([8.003, 50.003]);
    });

    it('refuses to publish a draft without any recorded point', async () => {
      const localId = await enterRecord();
      await facade.beginPublishDraft(localId);
      expect(facade.publishDialogVisible()).toBe(true);
      facade.publishPotential = 'LOW';
      await facade.confirmPublishDialog();
      expect(toasts.warning).toHaveBeenCalledWith(
        'rockExplorer.publishNoGeometry',
      );
      expect(api.publishFeature).not.toHaveBeenCalled();
    });
  });

  describe('device lock conflict', () => {
    it('pauses recording and opens the clone dialog', async () => {
      const localId = await recordTriangle();
      sync.deviceLockConflict$.next({ localId, serverId: 'srv-1' });
      await vi.waitFor(() =>
        expect(facade.deviceLockDialogVisible()).toBe(true),
      );
      expect(ui.recordingState()).toBe('paused');
      expect(ui.syncStatus()).toBe('error');
      expect(geo.watchers.size).toBe(0);
      expect((await store.get(localId))?.syncStatus).toBe('error');

      facade.cancelDeviceLockDialog();
      expect(facade.deviceLockDialogVisible()).toBe(false);
    });

    it('clones the locked draft into a new local draft', async () => {
      const localId = await recordTriangle();
      sync.deviceLockConflict$.next({ localId, serverId: 'srv-1' });
      await vi.waitFor(() =>
        expect(facade.deviceLockDialogVisible()).toBe(true),
      );
      await facade.confirmDeviceLockClone();

      expect(api.cloneFeature).toHaveBeenCalledWith(
        'srv-1',
        expect.any(String),
      );
      const newLocalId = ui.activeLocalDraftId()!;
      expect(newLocalId).not.toBe(localId);
      expect(await store.get(localId)).toBeUndefined();
      const clone = await store.get(newLocalId);
      expect(clone?.serverId).toBe('srv-clone');
      expect(clone?.syncStatus).toBe('synced');
      expect(ui.syncStatus()).toBe('synced');
      expect(facade.deviceLockDialogVisible()).toBe(false);
    });

    it('keeps the dialog open when cloning fails', async () => {
      const localId = await recordTriangle();
      sync.deviceLockConflict$.next({ localId, serverId: 'srv-1' });
      await vi.waitFor(() =>
        expect(facade.deviceLockDialogVisible()).toBe(true),
      );
      api.cloneFeature.mockReturnValue(throwError(() => new Error('nope')));
      await facade.confirmDeviceLockClone();
      expect(toasts.error).toHaveBeenCalledWith('rockExplorer.loadError');
      expect(facade.deviceLockDialogVisible()).toBe(true);
      expect(await store.get(localId)).toBeDefined();
    });

    it('keeps recording when the lock conflict is for another queued draft', async () => {
      const other = new RockExplorerRecordingSession('device-x');
      for (const [lng, lat] of TRIANGLE) {
        other.tryAppendFix({ lng, lat });
      }
      await store.putSnapshot('L-other', other, {
        serverId: 'srv-other',
        syncStatus: 'pending',
      });
      const localId = await recordTriangle();
      expect(ui.recordingState()).toBe('recording');
      expect(ui.syncStatus()).toBe('synced');

      // The real sync service: only the other draft's update answers 409.
      api.updateFeature.mockImplementation((f: RockExplorerFeature) =>
        f.id === 'srv-other'
          ? throwError(() => new HttpErrorResponse({ status: 409 }))
          : of(f),
      );
      await sync.enqueueUpsert('L-other');
      await facade.flushDraftQueue();
      await vi.waitFor(async () =>
        expect((await store.get('L-other'))?.syncStatus).toBe('error'),
      );

      expect(ui.recordingState()).toBe('recording');
      expect(ui.recordModeActive()).toBe(true);
      expect(geo.watchers.size).toBe(1);
      expect(ui.syncStatus()).toBe('synced');
      expect(facade.deviceLockDialogVisible()).toBe(false);
      expect((await store.get(localId))?.syncStatus).toBe('synced');
      // Still tracking.
      geo.emit(8.002, 50.002);
      expect(ui.recordPathVertexCount()).toBe(TRIANGLE.length + 1);
    });
  });

  describe('syncRecordingSessionFromEditedFeature', () => {
    it('ignores edits for another feature', async () => {
      const localId = await recordTriangle();
      const other = serverFeature('other');
      other.title = 'Wrong';
      facade.syncRecordingSessionFromEditedFeature(other);
      await facade.persistAndSync(true);
      expect((await store.get(localId))?.title).toBeNull();
    });

    it('keeps topo links saved in the panel for the next sync and after a reload', async () => {
      const localId = await recordTriangle();
      const saved = serverFeature('srv-1');
      saved.topoLinks = [
        Tag.deserialize({
          objectType: 'Crag',
          object: { id: 'crag-1', name: 'Crag', slug: 'crag' },
        }),
      ];
      facade.syncRecordingSessionFromEditedFeature(saved);
      await facade.persistAndSync(true);

      const sent = api.updateFeature.mock.lastCall![0] as RockExplorerFeature;
      expect(RockExplorerFeature.serialize(sent).topoLinks).toEqual([
        { objectType: 'Crag', objectId: 'crag-1' },
      ]);
      const restored = RockExplorerRecordingSession.hydrateFromSnapshot(
        (await store.get(localId))!.snapshot,
      );
      expect(restored.feature.topoLinks).toEqual(saved.topoLinks);
    });

    it('creates an unsynced draft from the panel under the id of a sync that is in flight', async () => {
      // Stand-in for the server: a create with a known id updates that row.
      const rows = new Map<string, RockExplorerFeature>();
      let releaseQueued!: () => void;
      const queuedMayAnswer = new Promise<void>((resolve) => {
        releaseQueued = resolve;
      });
      api.createFeature.mockImplementation(
        (feature: RockExplorerFeature, clientId?: string) => {
          const id = clientId ?? `generated-${rows.size + 1}`;
          const row = Object.assign(new RockExplorerFeature(), feature, { id });
          rows.set(id, row);
          // The first create (from the draft sync) stays in flight.
          return rows.size === 1 && api.createFeature.mock.calls.length === 1
            ? from(queuedMayAnswer.then(() => row))
            : of(row);
        },
      );

      online = false;
      const localId = await recordTriangle();
      expect((await store.get(localId))?.serverId).toBeNull();
      online = true;

      const flushing = facade.persistAndSync(true);
      await vi.waitFor(() =>
        expect(api.createFeature).toHaveBeenCalledTimes(1),
      );

      // Edit info is saved while that request is still open.
      const edited = new RockExplorerFeature();
      edited.status = 'draft';
      edited.title = 'Hidden wall';
      edited.accessIssues = [];
      facade.syncRecordingSessionFromEditedFeature(edited);
      const createId = facade.createIdForEditedFeature(edited);
      expect(createId).toBe(localId);
      const saved = await firstValueFrom(
        api.createFeature(edited, createId) as Observable<RockExplorerFeature>,
      );
      facade.syncRecordingSessionFromEditedFeature(saved);
      const afterSave = facade.persistAndSync(true);

      releaseQueued();
      await Promise.all([flushing, afterSave]);

      expect([...rows.keys()]).toEqual([localId]);
      expect(api.createFeature).toHaveBeenCalledTimes(2);
      const draft = await store.get(localId);
      expect(draft?.serverId).toBe(localId);
      expect(draft?.syncStatus).toBe('synced');
      const resent = api.updateFeature.mock.lastCall![0] as RockExplorerFeature;
      expect(resent.id).toBe(localId);
      expect(resent.title).toBe('Hidden wall');
      // Synced now: the panel updates instead of creating.
      expect(facade.createIdForEditedFeature(edited)).toBeUndefined();
    });

    it('leaves the id of other new features to the server', async () => {
      const newFeature = new RockExplorerFeature();
      newFeature.status = 'published';
      expect(facade.createIdForEditedFeature(newFeature)).toBeUndefined();
      const draftWithoutSession = new RockExplorerFeature();
      draftWithoutSession.status = 'draft';
      expect(
        facade.createIdForEditedFeature(draftWithoutSession),
      ).toBeUndefined();

      online = false;
      await recordTriangle();
      expect(facade.createIdForEditedFeature(newFeature)).toBeUndefined();
    });
  });

  describe('syncRecordingSessionFromSavedMisc', () => {
    const parking = {
      id: 'parking-1',
      lat: 50.1,
      lng: 8.1,
      title: 'Lot',
      description: null,
    };

    it('keeps parking sites saved in the Misc tab for the next sync', async () => {
      const localId = await recordTriangle();
      const saved = serverFeature('srv-1');
      saved.parkingSites = [parking];
      api.updateFeature.mockClear();

      facade.syncRecordingSessionFromSavedMisc(saved);
      await facade.persistAndSync(true);

      const sent = api.updateFeature.mock.lastCall![0] as RockExplorerFeature;
      expect(sent.parkingSites).toEqual([parking]);
      expect(
        (await store.get(localId))!.snapshot.feature['parkingSites'],
      ).toEqual([parking]);
    });

    it('ignores the Misc tab of another feature', async () => {
      const localId = await recordTriangle();
      const other = serverFeature('other');
      other.parkingSites = [parking];

      facade.syncRecordingSessionFromSavedMisc(other);
      await facade.persistAndSync(true);

      expect(
        (await store.get(localId))!.snapshot.feature['parkingSites'],
      ).toEqual([]);
    });
  });

  describe('sessions panel', () => {
    it('closes the feature and list panels when opening sessions', () => {
      ui.panelOpen.set(true);
      ui.listPanelOpen.set(true);
      facade.openSessionsPanel();
      expect(host.closePanel).toHaveBeenCalled();
      expect(ui.listPanelOpen()).toBe(false);
      expect(ui.sessionsPanelOpen()).toBe(true);
      facade.closeSessionsPanel();
      expect(ui.sessionsPanelOpen()).toBe(false);
    });
  });

  describe('edit info that could not be sent', () => {
    const unreachable = new HttpErrorResponse({ status: 0 });

    function editedInfo(id: string | null): RockExplorerFeature {
      const edited = new RockExplorerFeature();
      edited.id = id as string;
      edited.status = 'draft';
      edited.title = 'Hidden wall';
      edited.accessIssues = [];
      return edited;
    }

    it('stores the info of an unsynced draft on the device and queues it', async () => {
      online = false;
      const localId = await recordTriangle();
      const edited = editedInfo(null);
      facade.syncRecordingSessionFromEditedFeature(edited);

      expect(await facade.keepEditedInfoForLaterSync(edited, unreachable)).toBe(
        true,
      );

      const draft = await store.get(localId);
      expect(draft?.title).toBe('Hidden wall');
      expect(draft?.syncStatus).toBe('pending');
      expect(await store.hasPendingOps(localId)).toBe(true);
      expect(api.createFeature).not.toHaveBeenCalled();
    });

    it('stores the info of a synced draft and sends it with the next sync', async () => {
      const localId = await recordTriangle();
      online = false;
      const edited = editedInfo('srv-1');
      facade.syncRecordingSessionFromEditedFeature(edited);

      expect(await facade.keepEditedInfoForLaterSync(edited, unreachable)).toBe(
        true,
      );
      expect((await store.get(localId))?.title).toBe('Hidden wall');
      expect(await store.hasPendingOps(localId)).toBe(true);

      online = true;
      api.updateFeature.mockClear();
      await facade.persistAndSync(true);
      expect(api.updateFeature).toHaveBeenCalledTimes(1);
      expect(api.updateFeature.mock.calls[0][0].title).toBe('Hidden wall');
    });

    it('does not take over other failures or other features', async () => {
      await recordTriangle();
      const edited = editedInfo('srv-1');
      expect(
        await facade.keepEditedInfoForLaterSync(
          edited,
          new HttpErrorResponse({ status: 400 }),
        ),
      ).toBe(false);
      expect(
        await facade.keepEditedInfoForLaterSync(
          editedInfo('other'),
          unreachable,
        ),
      ).toBe(false);
      const published = editedInfo('srv-1');
      published.status = 'published';
      expect(
        await facade.keepEditedInfoForLaterSync(published, unreachable),
      ).toBe(false);
    });
  });

  describe('local draft polygons', () => {
    it('backfills a missing polygon from stored paths', async () => {
      const session = new RockExplorerRecordingSession('device-x');
      for (const [lng, lat] of TRIANGLE) {
        session.tryAppendFix({ lng, lat });
      }
      await store.putSnapshot('L-old', session, { title: 'Old draft' });
      await facade.refreshLocalDraftPolygons();

      const features = layers.setLocalDrafts.mock.lastCall![0].features;
      expect(features).toHaveLength(1);
      expect(features[0].properties).toMatchObject({
        localId: 'L-old',
        title: 'Old draft',
      });
      const stored = await store.get('L-old');
      expect(
        (stored?.snapshot.feature['geometry'] as Geometry | null)?.type,
      ).toBe('Polygon');
      // Paths must survive the backfill write.
      expect(stored?.snapshot.feature['paths']).toHaveLength(1);
    });
  });

  describe('record photo', () => {
    it('uploads a photo with its position in a single request', async () => {
      const localId = await recordTriangle();
      expect((await store.get(localId))?.serverId).toBe('srv-1');
      const upload = TestBed.inject(UploadService) as unknown as {
        uploadFile: Mock;
      };
      const gallery = TestBed.inject(GalleryService) as unknown as {
        createGalleryImage: Mock;
        updateGalleryImage: Mock;
      };
      upload.uploadFile = vi.fn(() => of({ id: 'file-1' }));
      gallery.createGalleryImage = vi.fn(() => of({}));
      gallery.updateGalleryImage = vi.fn(() =>
        throwError(() => new HttpErrorResponse({ status: 500 })),
      );
      const input = document.createElement('input');
      Object.defineProperty(input, 'files', {
        value: [new File(['img'], 'a.jpg', { type: 'image/jpeg' })],
      });

      facade.onRecordImageSelected({ target: input } as unknown as Event);
      await vi.waitFor(() =>
        expect(toasts.success).toHaveBeenCalledWith(
          'rockExplorer.imageUploadSuccess',
        ),
      );

      expect(gallery.createGalleryImage).toHaveBeenCalledTimes(1);
      const sent = gallery.createGalleryImage.mock.calls[0][0] as {
        lat: number;
        lng: number;
      };
      expect(sent.lat).toBe(50);
      expect(sent.lng).toBe(8);
      expect(gallery.updateGalleryImage).not.toHaveBeenCalled();
      expect(pendingImages.enqueue).not.toHaveBeenCalled();
    });
  });

  describe('drafts per user', () => {
    function loginAs(userId: string): void {
      mockStore.overrideSelector(selectCurrentUser, { id: userId } as never);
      mockStore.refreshState();
    }

    afterEach(async () => {
      for (const userId of ['user-a', 'user-b']) {
        useRockExplorerDraftDbForUser(userId);
        await rockExplorerDraftDb.delete();
      }
      useRockExplorerDraftDbForUser(null);
    });

    it('does not show or upload the unsynced recording of the previous user', async () => {
      loginAs('user-a');
      online = false;
      const localId = await recordTriangle();
      expect(await store.hasPendingOps(localId)).toBe(true);
      expect(api.createFeature).not.toHaveBeenCalled();

      loginAs('user-b');
      online = true;
      await facade.flushDraftQueue();

      expect(api.createFeature).not.toHaveBeenCalled();
      expect(await store.listByUpdatedAtDesc()).toEqual([]);
      expect(ui.hasRecordingSession()).toBe(false);
      expect(ui.recordModeActive()).toBe(false);
      // A later GPS fix or forced persist must not write A's session for B.
      geo.emit(8.002, 50.002);
      await facade.persistAndSync(true);
      expect(await store.listByUpdatedAtDesc()).toEqual([]);
      expect(api.createFeature).not.toHaveBeenCalled();

      // User A finds the recording again and it syncs under their session.
      loginAs('user-a');
      expect((await store.get(localId))?.serverId).toBeNull();
      await facade.flushDraftQueue();
      expect(api.createFeature).toHaveBeenCalledTimes(1);
    });

    it('keeps the store of the user whose session expired', async () => {
      loginAs('user-a');
      const localId = await recordTriangle();
      mockStore.overrideSelector(selectCurrentUser, null);
      mockStore.refreshState();
      expect(await store.get(localId)).toBeDefined();
      expect(ui.recordModeActive()).toBe(true);
    });
  });
});
