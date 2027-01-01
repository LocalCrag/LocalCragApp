import { RockExplorerFeature } from '../../models/rock-explorer-feature';
import { Tag } from '../../models/tag';
import {
  RockExplorerRecordingSession,
  distanceMeters,
  getOrCreateRecordingDeviceId,
  gpsFixToPosition,
  shouldKeepGpsPoint,
  RECORDING_DEVICE_ID_KEY,
  MIN_PATH_POINT_DISTANCE_M,
} from './rock-explorer-recording';

describe('rock-explorer-recording', () => {
  describe('getOrCreateRecordingDeviceId', () => {
    it('creates and reuses a stable id', () => {
      const store: Record<string, string> = {};
      const storage = {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => {
          store[k] = v;
        },
      } as Storage;
      const a = getOrCreateRecordingDeviceId(storage);
      const b = getOrCreateRecordingDeviceId(storage);
      expect(a).toBeTruthy();
      expect(a).toBe(b);
      expect(store[RECORDING_DEVICE_ID_KEY]).toBe(a);
    });

    it('keeps a stable id when storage writes throw', () => {
      const storage = {
        getItem: () => null,
        setItem: () => {
          throw new DOMException(
            "Failed to read the 'localStorage' property from 'Window': Access is denied for this document.",
            'SecurityError',
          );
        },
      } as unknown as Storage;
      const a = getOrCreateRecordingDeviceId(storage);
      const b = getOrCreateRecordingDeviceId(storage);
      expect(a).toBeTruthy();
      expect(a).toBe(b);
    });
  });

  describe('distanceMeters / shouldKeepGpsPoint', () => {
    it('keeps the first point', () => {
      expect(shouldKeepGpsPoint(null, { lng: 8, lat: 50 })).toBe(true);
    });

    it('drops points closer than 5 m', () => {
      const a = { lng: 8.0, lat: 50.0 };
      // ~1.1 m east at this latitude
      const near = { lng: 8.00001, lat: 50.0 };
      expect(distanceMeters(a, near)).toBeLessThan(MIN_PATH_POINT_DISTANCE_M);
      expect(shouldKeepGpsPoint(a, near)).toBe(false);
    });

    it('keeps points at least 5 m away', () => {
      const a = { lng: 8.0, lat: 50.0 };
      // ~11 m east
      const far = { lng: 8.00015, lat: 50.0 };
      expect(distanceMeters(a, far)).toBeGreaterThanOrEqual(
        MIN_PATH_POINT_DISTANCE_M,
      );
      expect(shouldKeepGpsPoint(a, far)).toBe(true);
    });
  });

  describe('gpsFixToPosition', () => {
    it('encodes lng/lat only', () => {
      expect(gpsFixToPosition({ lng: 1, lat: 2 })).toEqual([1, 2]);
    });
  });

  describe('RockExplorerRecordingSession', () => {
    let session: RockExplorerRecordingSession;

    beforeEach(() => {
      session = new RockExplorerRecordingSession('device-test');
    });

    it('starts in recording with an open gps path', () => {
      expect(session.feature.status).toBe('draft');
      expect(session.feature.recordingDeviceId).toBe('device-test');
      expect(session.recordingState).toBe('recording');
      expect(session.activePath?.source).toBe('gps');
      expect(session.activePath?.geometry.coordinates.length).toBe(0);
    });

    it('appends fixes with distance filter and pauses without appending', () => {
      expect(session.tryAppendFix({ lng: 8, lat: 50 })).toBe(true);
      expect(session.tryAppendFix({ lng: 8.00001, lat: 50 })).toBe(false);
      expect(session.tryAppendFix({ lng: 8.00015, lat: 50 })).toBe(true);
      expect(session.activePath!.geometry.coordinates.length).toBe(2);

      session.pause();
      expect(session.recordingState).toBe('paused');
      expect(session.tryAppendFix({ lng: 8.001, lat: 50 })).toBe(false);

      session.resume();
      expect(session.recordingState).toBe('recording');
      expect(session.tryAppendFix({ lng: 8.001, lat: 50 })).toBe(true);
    });

    it('finishPath requires ≥2 vertices then newPath starts fresh', () => {
      expect(session.finishPath()).toBe(false);
      session.tryAppendFix({ lng: 8, lat: 50 });
      expect(session.finishPath()).toBe(false);
      session.tryAppendFix({ lng: 8.00015, lat: 50 });
      const firstId = session.activePathId;
      expect(session.finishPath()).toBe(true);
      expect(session.activePathId).toBeNull();
      expect(session.recordingState).toBe('paused');

      session.newPath();
      expect(session.recordingState).toBe('recording');
      expect(session.activePathId).not.toBe(firstId);
      expect(session.feature.paths.length).toBe(2);
    });

    it('pathsForSerialize omits open paths with fewer than 2 points', () => {
      session.tryAppendFix({ lng: 8, lat: 50 });
      expect(session.pathsForSerialize().length).toBe(0);
      session.tryAppendFix({ lng: 8.00015, lat: 50 });
      expect(session.pathsForSerialize().length).toBe(1);
    });

    it('toSnapshot / hydrateFromSnapshot round-trips open 1-vertex path', () => {
      expect(session.tryAppendFix({ lng: 8.1, lat: 50.2 })).toBe(true);
      expect(session.activePath!.geometry.coordinates.length).toBe(1);
      session.keptSinceSync = 3;
      session.lastSyncAtMs = 99;

      const snapshot = session.toSnapshot();
      expect(snapshot.activePathId).toBe(session.activePathId);
      expect(snapshot.recordingState).toBe('recording');
      expect(snapshot.keptSinceSync).toBe(3);
      expect(snapshot.lastSyncAtMs).toBe(99);
      expect(snapshot.lastKept).toEqual({ lng: 8.1, lat: 50.2 });
      const paths = snapshot.feature['paths'] as Array<{
        geometry: {
          coordinates: number[][];
        };
      }>;
      expect(paths[0].geometry.coordinates.length).toBe(1);
      expect(paths[0].geometry.coordinates[0][0]).toBe(8.1);

      const restored = RockExplorerRecordingSession.hydrateFromSnapshot(
        snapshot,
        'device-test',
      );
      expect(restored.activePathId).toBe(session.activePathId);
      expect(restored.keptSinceSync).toBe(3);
      expect(restored.lastSyncAtMs).toBe(99);
      expect(restored.activePath!.geometry.coordinates.length).toBe(1);
      expect(restored.activePath!.geometry.coordinates[0][0]).toBe(8.1);
      expect(restored.activePath!.geometry.coordinates[0][1]).toBe(50.2);
      // API serialize would drop this path — snapshot must not
      expect(restored.pathsForSerialize().length).toBe(0);
    });

    it('toSnapshot / hydrateFromSnapshot keeps topo links', () => {
      const file = {
        id: 'file-1',
        filename: 'a.jpg',
        width: 3000,
        height: 2000,
        thumbnailXS: true,
        thumbnailS: true,
        thumbnailM: true,
        thumbnailL: true,
        thumbnailXL: true,
      };
      const crag = { id: 'c1', name: 'Crag', slug: 'crag' };
      const sector = { id: 's1', name: 'Sector', slug: 'sector', crag };
      const area = {
        id: 'a1',
        name: 'Area',
        slug: 'area',
        portraitImage: file,
        sector,
      };
      const line = {
        id: 'l1',
        name: 'Line',
        slug: 'line',
        type: 'BOULDER',
        gradeScale: 'FB',
        authorGradeValue: 10,
        userGradeValue: 11,
        area,
      };
      session.feature.topoLinks = [
        Tag.deserialize({ objectType: 'Crag', object: crag }),
        Tag.deserialize({ objectType: 'Sector', object: sector }),
        Tag.deserialize({ objectType: 'Area', object: area }),
        Tag.deserialize({ objectType: 'Line', object: line }),
      ];

      // IndexedDB stores a structured clone; JSON is at least as strict.
      const snapshot = JSON.parse(JSON.stringify(session.toSnapshot()));
      const restored = RockExplorerRecordingSession.hydrateFromSnapshot(
        snapshot,
        'device-test',
      );

      expect(restored.feature.topoLinks).toEqual(session.feature.topoLinks);
      expect(RockExplorerFeature.serialize(restored.feature).topoLinks).toEqual(
        [
          { objectType: 'Crag', objectId: 'c1' },
          { objectType: 'Sector', objectId: 's1' },
          { objectType: 'Area', objectId: 'a1' },
          { objectType: 'Line', objectId: 'l1' },
        ],
      );
    });
  });
});
