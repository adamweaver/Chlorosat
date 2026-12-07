/* [AI] Purpose: Unit tests for the CWE-20 (Improper Input Validation) checks in
 *      src/lib/map/inputValidation.js, which guard the vegetation change
 *      feature (PlotVegetationChange): validateYearRange() and
 *      isValidNdviGrid(). Equivalence partitions for each function
 *      (CS 3203 Activity 4-2, Chapter 9, Table 9.4):
 *        Correct:   valid input is accepted (no message, or true).
 *        Incorrect: invalid input is rejected (a message for the user, or
 *                   false).
 *        Boundary:  the first value that is still valid, and the first one
 *                   that is not (first/last year, NDVI of exactly -1 and 1).
 *        Edge:      unusual input (a year missing from the list, an empty
 *                   year picker, NaN for no data, empty grids, Infinity).
 *      Context: Run from web/:  npm test   (only this file:
 *               node --test tests/inputValidation.test.mjs).
 *      Written: 2026-12-06 · Claude Fable 5.2 · requested by Adam Weaver */
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateYearRange, isValidNdviGrid } from "../src/lib/map/inputValidation.js";
import { NDVI_YEARS } from "../src/lib/map/plotGivenYear.js";

// The app stores years as text ("2019"); validateYearRange takes numbers.
// This is the same conversion the Compare control makes.
const YEARS = NDVI_YEARS.map(Number);
const FIRST_YEAR = YEARS[0];
const LAST_YEAR = YEARS[YEARS.length - 1];

// The three messages a user can see for a bad pair of years.
const NOT_YEARS = "Choose two valid years.";
const OUT_OF_RANGE = `Choose years between ${FIRST_YEAR} and ${LAST_YEAR}.`;
const WRONG_ORDER = "Choose a start year before the end year.";

const grid = (...ndvi) => Float32Array.from(ndvi);

// ---------------------------------------------------------------- validateYearRange

test("validateYearRange correct: two offered years, earlier first, give no message", () => {
  assert.equal(validateYearRange(2019, 2024, YEARS), null);
});

test("validateYearRange incorrect: later year first, or the same year twice", () => {
  assert.equal(validateYearRange(2024, 2019, YEARS), WRONG_ORDER);
  assert.equal(validateYearRange(2022, 2022, YEARS), WRONG_ORDER);
});

test("validateYearRange incorrect: values that aren't whole numbers", () => {
  assert.equal(validateYearRange("2019", 2024, YEARS), NOT_YEARS);
  assert.equal(validateYearRange(2019, 2024.5, YEARS), NOT_YEARS);
  assert.equal(validateYearRange(null, 2024, YEARS), NOT_YEARS);
  assert.equal(validateYearRange(2019, undefined, YEARS), NOT_YEARS);
});

test("validateYearRange boundary: the first and last offered years are accepted", () => {
  assert.equal(validateYearRange(FIRST_YEAR, LAST_YEAR, YEARS), null);
});

test("validateYearRange boundary: one year outside either end is rejected", () => {
  assert.equal(validateYearRange(FIRST_YEAR - 1, LAST_YEAR, YEARS), OUT_OF_RANGE);
  assert.equal(validateYearRange(FIRST_YEAR, LAST_YEAR + 1, YEARS), OUT_OF_RANGE);
});

test("validateYearRange boundary: years one apart are accepted", () => {
  assert.equal(validateYearRange(2025, 2026, YEARS), null);
});

test("validateYearRange edge: a year missing from the list is rejected", () => {
  const yearsWithGap = [2019, 2020, 2022];
  assert.equal(validateYearRange(2019, 2021, yearsWithGap), "Choose years between 2019 and 2022.");
  assert.equal(validateYearRange(2019, 2022, yearsWithGap), null);
});

test("validateYearRange edge: text from a year picker, converted with Number()", () => {
  // A valid pick: "2019" -> 2019.
  assert.equal(validateYearRange(Number("2019"), Number("2026"), YEARS), null);
  // Text that isn't a number becomes NaN.
  assert.equal(validateYearRange(Number("abc"), 2024, YEARS), NOT_YEARS);
  // An empty picker becomes 0, which is a whole number but not an offered year.
  assert.equal(validateYearRange(Number(""), 2024, YEARS), OUT_OF_RANGE);
});

// ---------------------------------------------------------------- isValidNdviGrid

test("isValidNdviGrid correct: NDVI values from -1 to 1", () => {
  assert.equal(isValidNdviGrid(grid(0.25, 0.75, -0.1)), true);
  assert.equal(isValidNdviGrid([0.25, 0.75, -0.1]), true); // a plain list works too
});

test("isValidNdviGrid incorrect: not a list of numbers", () => {
  assert.equal(isValidNdviGrid(null), false);
  assert.equal(isValidNdviGrid(undefined), false);
  assert.equal(isValidNdviGrid("0.5"), false);
  assert.equal(isValidNdviGrid(0.5), false);
  assert.equal(isValidNdviGrid({ length: 1, 0: 0.5 }), false);
  assert.equal(isValidNdviGrid([0.5, "0.5"]), false);
  assert.equal(isValidNdviGrid([0.5, null]), false);
});

test("isValidNdviGrid incorrect: a value that can't be NDVI", () => {
  assert.equal(isValidNdviGrid(grid(0.5, 9)), false);
  assert.equal(isValidNdviGrid(grid(-9, 0.5)), false);
});

test("isValidNdviGrid boundary: exactly -1 and 1 are valid, just past them is not", () => {
  assert.equal(isValidNdviGrid(grid(-1, 1)), true);
  assert.equal(isValidNdviGrid(grid(1.01)), false);
  assert.equal(isValidNdviGrid(grid(-1.01)), false);
});

test("isValidNdviGrid edge: NaN means no data and is allowed", () => {
  assert.equal(isValidNdviGrid(grid(NaN, 0.5)), true);
  assert.equal(isValidNdviGrid(grid(NaN, NaN)), true);
});

test("isValidNdviGrid edge: an empty grid or an infinite value is rejected", () => {
  assert.equal(isValidNdviGrid(grid()), false);
  assert.equal(isValidNdviGrid([]), false);
  assert.equal(isValidNdviGrid(grid(Infinity)), false);
  assert.equal(isValidNdviGrid(grid(-Infinity)), false);
});
