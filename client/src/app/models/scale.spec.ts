import { LineType } from '../enums/line-type';
import { defaultScaleName, deserializeGradeList, Scale } from './scale';

/** Keys of `scale_args` / `grade_bracket_args` in server/src/webargs_schemas/scale_args.py. */
const SCALE_ARGS = ['gradeBrackets', 'grades', 'name', 'type'];
const GRADE_BRACKET_ARGS = [
  'barChartBrackets',
  'showDiagrams',
  'stackedChartBrackets',
];

const payload = {
  type: LineType.BOULDER,
  name: 'FB',
  isDefault: true,
  grades: [
    { name: '6A', value: 10 },
    { name: '7A', value: 16 },
  ],
  gradeBrackets: {
    stackedChartBrackets: [{ value: 12, color: '#ff0000' }],
    barChartBrackets: [{ name: 'easy', value: 12 }],
    showDiagrams: true,
  },
};

describe('Scale', () => {
  it('maps the API `type` to lineType', () => {
    const scale = Scale.deserialize(payload);
    expect(scale.lineType).toBe(LineType.BOULDER);
    expect(scale.isDefault).toBe(true);
    expect(scale.grades).toEqual(payload.grades);
    expect(Scale.deserializeFull(payload).gradeBrackets).toEqual(
      payload.gradeBrackets,
    );
  });

  it('round-trips into the body scale_args expects', () => {
    const body = Scale.serialize(Scale.deserialize(payload));
    expect(Object.keys(body).sort()).toEqual(SCALE_ARGS);
    expect(Object.keys(body.gradeBrackets).sort()).toEqual(GRADE_BRACKET_ARGS);
    expect(body).toEqual({
      type: 'BOULDER',
      name: 'FB',
      grades: payload.grades,
      gradeBrackets: payload.gradeBrackets,
    });
  });

  it('finds the default scale name per line type', () => {
    const scales = [
      Scale.deserialize({ ...payload, isDefault: false, name: 'V' }),
      Scale.deserialize(payload),
      Scale.deserialize({ ...payload, type: LineType.SPORT, name: 'UIAA' }),
    ];
    expect(defaultScaleName(scales, LineType.BOULDER)).toBe('FB');
    expect(defaultScaleName(scales, LineType.SPORT)).toBe('UIAA');
    expect(defaultScaleName(scales, LineType.TRAD)).toBeNull();
  });

  it('passes grade distributions through', () => {
    const distribution = { BOULDER: { FB: { 10: 3 } } };
    expect(deserializeGradeList(distribution)).toBe(distribution);
  });
});
