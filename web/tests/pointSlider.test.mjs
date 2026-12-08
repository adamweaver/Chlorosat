/* [AI] Purpose: Unit tests for the year slider's rules in
 *               src/lib/map/pointSlider.js (used by PointSlider.js).
 *      Does:    Checks which stops get a label and where a move lands when
 *               some stops have no data.
 *      Context: Run from web/:  npm test
 *               (only this file: node --test tests/pointSlider.test.mjs)
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Carter */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { labelledIndexes, nearestEnabledIndex } from "../src/lib/map/pointSlider.js";
import { NDVI_YEARS } from "../src/lib/map/plotGivenYear.js";

describe("labelledIndexes: which stops get a text label", () => {
  test("13 stops labelled every 2nd give 7 labels", () => {
    assert.deepEqual(labelledIndexes(13, 2), [0, 2, 4, 6, 8, 10, 12]);
  });

  test("the year slider labels 2014, 2016 ... 2026", () => {
    const labelledYears = labelledIndexes(NDVI_YEARS.length, 2).map((index) => NDVI_YEARS[index]);
    assert.deepEqual(labelledYears, ["2014", "2016", "2018", "2020", "2022", "2024", "2026"]);
  });

  test("labelling every stop is the default", () => {
    assert.deepEqual(labelledIndexes(4), [0, 1, 2, 3]);
  });

  test("the last stop is always labelled", () => {
    assert.deepEqual(labelledIndexes(6, 2), [0, 2, 4, 5]);
  });

  test("no stops give no labels", () => {
    assert.deepEqual(labelledIndexes(0, 2), []);
  });
});

describe("nearestEnabledIndex: where a move lands", () => {
  const lastIndex = 12;

  test("an enabled stop is selected as asked", () => {
    assert.equal(nearestEnabledIndex(5, 9, lastIndex, []), 5);
    assert.equal(nearestEnabledIndex(5, 9, lastIndex), 5);
  });

  test("moving right skips disabled stops", () => {
    assert.equal(nearestEnabledIndex(3, 2, lastIndex, [3, 4]), 5);
  });

  test("moving left skips disabled stops", () => {
    assert.equal(nearestEnabledIndex(4, 6, lastIndex, [3, 4]), 2);
  });

  test("the slider stays put when every stop that way is disabled", () => {
    assert.equal(nearestEnabledIndex(1, 5, lastIndex, [0, 1, 2, 3, 4]), 5);
    assert.equal(nearestEnabledIndex(11, 10, lastIndex, [11, 12]), 10);
  });

  test("first and last stops can be selected", () => {
    assert.equal(nearestEnabledIndex(0, 6, lastIndex, []), 0);
    assert.equal(nearestEnabledIndex(lastIndex, 6, lastIndex, []), lastIndex);
  });
});
