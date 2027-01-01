import { keepSelectedOption } from './select-option';

describe('keepSelectedOption', () => {
  const english = [
    { label: 'Descending', value: 'desc' },
    { label: 'Ascending', value: 'asc' },
  ];
  const german = [
    { label: 'Absteigend', value: 'desc' },
    { label: 'Aufsteigend', value: 'asc' },
  ];

  it('moves the selection to the rebuilt option with the same value', () => {
    expect(keepSelectedOption(german, english[1])).toBe(german[1]);
  });

  it('selects the first option when nothing was selected', () => {
    expect(keepSelectedOption(german, undefined)).toBe(german[0]);
    expect(keepSelectedOption(german, null)).toBe(german[0]);
  });

  it('selects the first option when the selected value is no longer offered', () => {
    expect(keepSelectedOption(german, { value: 'name' })).toBe(german[0]);
  });

  it('keeps an "all" option whose value is null', () => {
    const options = [
      { label: 'All', value: null },
      { label: 'High', value: 'HIGH' },
    ];
    expect(keepSelectedOption(options, { value: null })).toBe(options[0]);
  });

  it('returns undefined when there are no options', () => {
    expect(keepSelectedOption([], english[0])).toBeUndefined();
  });
});
