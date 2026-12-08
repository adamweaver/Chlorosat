/* [AI] Purpose: Unit tests for ndviChipColor(), the color behind a region's
 *      average NDVI in the region list and the map label.
 *      Equivalence partitions (CS 3203, Chapter 9, Table 9.4):
 *        Correct:   the ramp's stops give the legend's colors (0 red,
 *                   0.35 yellow, 0.55 green, 1 dark green); 0.1 is redder
 *                   than 0.7, which is greener.
 *        Incorrect: not a number (null, "0.5", NaN) -> null.
 *        Boundary:  below 0 counts as 0, above 1 as 1.
 *        Edge:      text is dark on yellow and mid green, white on red and dark green.
 *      Context: Run from web/:  npm test   (only this file: node --test tests/ndviChipColor.test.mjs)
 *               Implementation under test: ../src/lib/map/heatColors.js
 *      Written: 2026-12-07 · Claude Opus 5.5 · requested by Lucas */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ndviChipColor } from "../src/lib/map/heatColors.js";

const rgb = (value) => ndviChipColor(value).background.match(/\d+/g).map(Number);

// ---- Correct ----
test("correct: the ramp's stops match the map legend", () => {
  assert.equal(ndviChipColor(0).background, "rgb(211, 47, 47)");
  assert.equal(ndviChipColor(0.35).background, "rgb(255, 214, 0)");
  assert.equal(ndviChipColor(0.55).background, "rgb(76, 175, 80)");
  assert.equal(ndviChipColor(1).background, "rgb(23, 82, 27)");
});

test("correct: 0.1 is red-leaning, 0.7 is green-leaning", () => {
  const [r1, g1] = rgb(0.1);
  const [r7, g7] = rgb(0.7);
  assert.ok(r1 > g1, "0.1 has more red than green");
  assert.ok(g7 > r7, "0.7 has more green than red");
});

// ---- Incorrect ----
test("incorrect: values that aren't numbers give null", () => {
  assert.equal(ndviChipColor(null), null);
  assert.equal(ndviChipColor(undefined), null);
  assert.equal(ndviChipColor("0.5"), null);
  assert.equal(ndviChipColor(NaN), null);
});

// ---- Boundary ----
test("boundary: below 0 counts as 0, above 1 as 1", () => {
  assert.deepEqual(ndviChipColor(-0.3), ndviChipColor(0));
  assert.deepEqual(ndviChipColor(1.4), ndviChipColor(1));
});

// ---- Edge ----
test("edge: text color keeps the number readable", () => {
  assert.equal(ndviChipColor(0.35).text, "#111"); // yellow
  assert.equal(ndviChipColor(0.55).text, "#111"); // mid green: white would be too faint
  assert.equal(ndviChipColor(0).text, "#fff"); // red
  assert.equal(ndviChipColor(1).text, "#fff"); // dark green
});
