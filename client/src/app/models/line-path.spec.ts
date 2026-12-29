import { Line } from './line';
import { LinePath } from './line-path';

/** `line_path_sync_args` and its items in server/src/webargs_schemas/line_path_args.py. */
const SYNC_ARGS = ['linePaths', 'tabuAreas'];
const SYNC_ITEM_ARGS = ['id', 'line', 'path', 'tabuAreaIds'];

describe('LinePath', () => {
  it('starts with empty path and tabu ids', () => {
    const linePath = new LinePath();
    expect(linePath.path).toEqual([]);
    expect(linePath.tabuAreaIds).toEqual([]);
  });

  it('deserializes the path, tabu ids and line', () => {
    const linePath = LinePath.deserialize({
      id: 'lp1',
      timeCreated: '2026-01-01T00:00:00',
      orderIndex: 2,
      path: [10, 20, 30, 40],
      tabuAreaIds: ['a', '', 'b'],
      line: { id: 'l1', slug: 'l', name: 'Line' },
    });
    expect(linePath.orderIndex).toBe(2);
    expect(linePath.path).toEqual([10, 20, 30, 40]);
    expect(linePath.tabuAreaIds).toEqual(['a', 'b']);
    expect(linePath.line).toBeInstanceOf(Line);
    expect(linePath.timeCreated).toEqual(new Date('2026-01-01T00:00:00Z'));
  });

  it('defaults a missing line and tabu ids', () => {
    const linePath = LinePath.deserialize({ id: 'lp1', path: [1, 2, 3, 4] });
    expect(linePath.line).toBeNull();
    expect(linePath.tabuAreaIds).toEqual([]);
  });

  it('serializes a sync body and omits ids of new paths', () => {
    const existing = LinePath.deserialize({
      id: 'lp1',
      path: [1, 2, 3, 4],
      tabuAreaIds: ['t1'],
      line: { id: 'l1' },
    });
    const created = new LinePath();
    created.path = [5, 6, 7, 8];
    created.line = Line.deserialize({ id: 'l2' });
    const tabuAreas = [{ id: 't1', path: [1, 1, 2, 2, 3, 1] }];

    const body = LinePath.serializeForSync([existing, created], tabuAreas);

    expect(Object.keys(body).sort()).toEqual(SYNC_ARGS);
    expect(body.tabuAreas).toEqual(tabuAreas);
    expect(body.tabuAreas[0]).not.toBe(tabuAreas[0]);
    expect(body.linePaths).toEqual([
      { id: 'lp1', line: 'l1', path: [1, 2, 3, 4], tabuAreaIds: ['t1'] },
      { line: 'l2', path: [5, 6, 7, 8], tabuAreaIds: [] },
    ]);
    for (const item of body.linePaths) {
      expect(SYNC_ITEM_ARGS).toEqual(expect.arrayContaining(Object.keys(item)));
    }
  });

  it('sends no tabu areas by default', () => {
    expect(LinePath.serializeForSync([]).tabuAreas).toEqual([]);
  });
});
