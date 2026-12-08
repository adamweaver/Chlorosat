/* [AI] Purpose: Unit tests for the Oklahoma settings in src/lib/map/oklahoma.js:
 *      the start view, the box around the state, and the border outline.
 *      They guard against a hand edit that would open the map somewhere else
 *      or break the outline. Equivalence partitions (CS 3203 Activity 4-2,
 *      Chapter 9, Table 9.4):
 *        Correct:   the start view shows Oklahoma City and all of Oklahoma.
 *        Incorrect: the start view must not be only Oklahoma: it reaches into
 *                   the neighbouring states on every side.
 *        Boundary:  every outline point is inside OKLAHOMA_BOUNDS, and the
 *                   box is no bigger than the outline needs.
 *        Edge:      the outline ends where it starts, so the line closes.
 *      Context: Run from web/:  npm test   (only this file:
 *               node --test tests/oklahoma.test.mjs).
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
import { test } from "node:test";
import assert from "node:assert/strict";
import { START_VIEW_BOUNDS, OKLAHOMA_BOUNDS, OKLAHOMA_BORDER_SOURCE } from "../src/lib/map/oklahoma.js";

const OKLAHOMA_CITY = [-97.52, 35.47]; // [longitude, latitude]
const outline = OKLAHOMA_BORDER_SOURCE.data.geometry.coordinates;

// True when [lng, lat] is inside bounds ([[west, south], [east, north]]).
function isInside([lng, lat], [[west, south], [east, north]]) {
  return lng >= west && lng <= east && lat >= south && lat <= north;
}

test("correct: the start view shows Oklahoma City and all of Oklahoma", () => {
  assert.ok(isInside(OKLAHOMA_CITY, START_VIEW_BOUNDS));
  assert.ok(isInside(OKLAHOMA_BOUNDS[0], START_VIEW_BOUNDS));
  assert.ok(isInside(OKLAHOMA_BOUNDS[1], START_VIEW_BOUNDS));
});

test("incorrect: the start view is wider than Oklahoma on every side", () => {
  const [[viewWest, viewSouth], [viewEast, viewNorth]] = START_VIEW_BOUNDS;
  const [[west, south], [east, north]] = OKLAHOMA_BOUNDS;
  assert.ok(viewWest < west && viewEast > east);
  assert.ok(viewSouth < south && viewNorth > north);
});

test("boundary: OKLAHOMA_BOUNDS is exactly the box around the outline", () => {
  const lngs = outline.map((point) => point[0]);
  const lats = outline.map((point) => point[1]);
  assert.deepEqual(OKLAHOMA_BOUNDS, [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ]);
});

test("edge: the outline is a closed line of [longitude, latitude] numbers", () => {
  assert.ok(outline.length > 100);
  assert.deepEqual(outline[0], outline[outline.length - 1]);
  assert.ok(outline.every((point) => point.length === 2 && point.every(Number.isFinite)));
});
