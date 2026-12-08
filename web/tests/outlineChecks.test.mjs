/* [AI] Purpose: Unit tests for the outline-drawing checks in region.js
 *      (wrapLng, unwrapLng, segmentsCross, newEdgeCrosses, closingEdgeCrosses,
 *      spanTooWide), grouped the class way: correct, incorrect, boundary, edge.
 *      Context: Run from web/:  node --test tests/outlineChecks.test.mjs
 *      Written: 2026-12-06 · Claude Opus 5.5 · requested by David */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  wrapLng, unwrapLng, segmentsCross, newEdgeCrosses, closingEdgeCrosses, spanTooWide,
  ringIsSimple, pathIsSimple, placeCorner,
} from "../src/lib/region.js";

const P = (lat, lng) => ({ lat, lng });

// Correct
test("correct: a square drawn in order never crosses itself", () => {
  const corners = [P(0, 0), P(0, 10), P(10, 10)];
  assert.equal(newEdgeCrosses(corners, P(10, 0)), false);
  assert.equal(closingEdgeCrosses([...corners, P(10, 0)]), false);
});

test("correct: an edge across the date line goes the short way", () => {
  assert.equal(unwrapLng(-170, 170), 190);
  assert.equal(unwrapLng(170, -170), -190);
  assert.equal(unwrapLng(20, 10), 20);
});

// Incorrect
test("incorrect: a corner whose line cuts back across the outline is caught", () => {
  // Israel, Shiraz, Eritrea, then Oman: the last line is fine but closing
  // it would cross Shiraz-Eritrea (the bow tie from the bug report).
  const bowTie = [P(31, 35), P(29.6, 52.5), P(15, 39), P(17, 54)];
  assert.equal(closingEdgeCrosses(bowTie), true);
  const zigzag = [P(0, 0), P(10, 10), P(10, 0)];
  assert.equal(newEdgeCrosses(zigzag, P(0, 10)), true);
});

test("incorrect: missing or too-short input gives false without throwing", () => {
  assert.equal(newEdgeCrosses(null, P(0, 0)), false);
  assert.equal(newEdgeCrosses([P(0, 0)], P(1, 1)), false);
  assert.equal(closingEdgeCrosses(undefined), false);
  assert.equal(spanTooWide([]), false);
});

// Boundary
test("boundary: three corners can't cross; four is the first that can", () => {
  assert.equal(closingEdgeCrosses([P(0, 0), P(10, 10), P(10, 0)]), false);
  assert.equal(closingEdgeCrosses([P(0, 0), P(0, 10), P(10, 0), P(10, 10)]), true);
});

test("boundary: exactly 180 degrees wide is allowed, wider is not", () => {
  assert.equal(spanTooWide([P(0, -90), P(0, 90)]), false);
  assert.equal(spanTooWide([P(0, -90), P(0, 90.5)]), true);
});

test("boundary: wrapLng keeps 180 and -180 and folds anything past them", () => {
  assert.equal(wrapLng(180), 180);
  assert.equal(wrapLng(-180), -180);
  assert.equal(wrapLng(190), -170);
  assert.equal(wrapLng(-190), 170);
});

// Edge
test("edge: lines that only touch, or overlap in a straight line, count as crossing", () => {
  assert.equal(segmentsCross(P(0, 0), P(0, 10), P(0, 5), P(5, 5)), true);
  assert.equal(segmentsCross(P(0, 0), P(0, 10), P(0, 5), P(0, 15)), true);
  assert.equal(segmentsCross(P(0, 0), P(0, 10), P(1, 0), P(1, 10)), false);
});

test("edge: an outline across the date line, kept unwrapped, does not look crossed", () => {
  const corners = [P(10, 170), P(10, unwrapLng(-170, 170)), P(-10, unwrapLng(-170, 190))];
  const next = P(-10, unwrapLng(170, corners[2].lng));
  assert.equal(newEdgeCrosses(corners, next), false);
  assert.equal(closingEdgeCrosses([...corners, next]), false);
  assert.equal(spanTooWide([...corners, next]), false);
});

// placeCorner / ringIsSimple
test("correct: a corner that keeps the outline simple is added at the end", () => {
  const tri = [P(0, 0), P(0, 10), P(10, 10)];
  assert.deepEqual(placeCorner(tri, P(10, 0)), [...tri, P(10, 0)]);
});

test("correct: closing a bow tie fits the last corner between its nearest corners", () => {
  // The bow tie from the bug report: Oman goes between Shiraz and Eritrea.
  const israel = P(31, 35), shiraz = P(29.6, 52.5), eritrea = P(15, 39), oman = P(17, 54);
  const placed = placeCorner([israel, shiraz, eritrea], oman, { closed: true });
  assert.deepEqual(placed, [israel, shiraz, oman, eritrea]);
  assert.equal(ringIsSimple(placed), true);
});

test("incorrect: missing or non-number corners give null; a bow tie isn't simple", () => {
  assert.equal(placeCorner([P(0, 0)], null), null);
  assert.equal(placeCorner([P(0, 0)], P(NaN, 1)), null);
  assert.equal(ringIsSimple([P(0, 0), P(10, 10), P(10, 0), P(0, 10)]), false);
});

test("boundary: up to three corners are always added at the end", () => {
  assert.deepEqual(placeCorner([], P(1, 1)), [P(1, 1)]);
  assert.deepEqual(placeCorner([P(0, 0), P(10, 10)], P(10, 0)), [P(0, 0), P(10, 10), P(10, 0)]);
  assert.equal(ringIsSimple([P(0, 0), P(10, 10), P(10, 0)]), true);
});

test("edge: a corner inside the outline still finds a spot that doesn't cross", () => {
  const square = [P(0, 0), P(0, 10), P(10, 10), P(10, 0)];
  const placed = placeCorner(square, P(5, 5), { closed: true });
  assert.ok(placed);
  assert.equal(placed.length, 5);
  assert.equal(ringIsSimple(placed), true);
});

// Oklahoma, roughly: the panhandle makes a notch, and the Red River wiggles.
const OKLAHOMA = [[-103.0, 37.0], [-94.62, 37.0], [-94.62, 36.5], [-94.43, 35.4], [-94.48, 33.64],
  [-95.2, 33.9], [-95.8, 33.86], [-96.3, 33.75], [-96.9, 33.95], [-97.2, 33.8], [-97.6, 33.9],
  [-98.0, 34.1], [-98.5, 34.15], [-99.0, 34.2], [-99.4, 34.4], [-99.85, 34.55], [-100.0, 34.56],
  [-100.0, 36.5], [-103.04, 36.5]].map(([lng, lat]) => P(lat, lng));

test("correct: tracing Oklahoma's border in order never reorders a corner", () => {
  // From every starting corner, clockwise and counter-clockwise.
  for (const dir of [1, -1]) {
    for (let s = 0; s < OKLAHOMA.length; s++) {
      let corners = [];
      for (let k = 0; k < OKLAHOMA.length; k++) {
        const p = OKLAHOMA[(((s + dir * k) % OKLAHOMA.length) + OKLAHOMA.length) % OKLAHOMA.length];
        corners = placeCorner(corners, p);
        assert.equal(corners[corners.length - 1], p, `start ${s}, direction ${dir}, corner ${k}`);
      }
      assert.equal(ringIsSimple(corners), true);
    }
  }
});

test("boundary: an open line may cross its own closing preview; a crossing line may not", () => {
  // Panhandle notch traced part way: the closing preview crosses, the line doesn't.
  const partWay = [P(36.5, -103.04), P(36.5, -100), P(34.56, -100), P(33.9, -97.6)];
  assert.equal(pathIsSimple(partWay), true);
  assert.equal(ringIsSimple(partWay), false);
  assert.equal(pathIsSimple([P(0, 0), P(10, 10), P(10, 0), P(0, 10)]), false);
});
