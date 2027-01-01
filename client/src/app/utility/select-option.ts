/**
 * Returns the option that carries the same value as the current selection,
 * or the first option when there is none.
 *
 * Select options are rebuilt when the language changes, because their labels
 * are translated. The selection must move to the rebuilt option with the same
 * value: falling back to the first option would silently change a filter or
 * the sort order without reloading the list.
 */
export function keepSelectedOption<T extends { value?: unknown }>(
  options: T[],
  current: { value?: unknown } | null | undefined,
): T | undefined {
  return (
    options.find(
      (option) => current != null && option.value === current.value,
    ) ?? options[0]
  );
}
