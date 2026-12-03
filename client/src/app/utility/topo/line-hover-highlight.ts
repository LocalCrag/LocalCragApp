/**
 * A finger long-press fires pointerenter before the line context menu opens.
 * That must not paint the line; only mouse and pen hover should.
 */
export function isLineHoverPointer(pointerType: string): boolean {
  return pointerType !== 'touch';
}
