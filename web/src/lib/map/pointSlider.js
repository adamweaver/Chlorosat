/* [AI] Purpose: The rules behind PointSlider.js, kept free of React so they
 *               can be unit tested.
 *      Does:    labelledIndexes -> which stops get a text label.
 *               nearestEnabledIndex -> where a move lands when some stops
 *               have no data.
 *      Context: Tests: tests/pointSlider.test.mjs.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Carter */
export function labelledIndexes(pointCount, labelEvery = 1) {
  const lastIndex = pointCount - 1;
  const indexes = [];
  for (let index = 0; index <= lastIndex; index++) {
    if (index % labelEvery === 0 || index === lastIndex) indexes.push(index);
  }
  return indexes;
}

// Keeps going past disabled stops in the direction of travel. If every stop
// that way is disabled, the slider stays where it was.
export function nearestEnabledIndex(targetIndex, currentIndex, lastIndex, disabledIndexes = []) {
  const direction = targetIndex < currentIndex ? -1 : 1;
  let index = targetIndex;
  while (index >= 0 && index <= lastIndex && disabledIndexes.includes(index)) {
    index += direction;
  }
  return index < 0 || index > lastIndex ? currentIndex : index;
}
