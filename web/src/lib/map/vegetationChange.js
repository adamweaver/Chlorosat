/* Vegetation change (PlotVegetationChange, CS-061; the view itself is CS-023):
 *   selectYearRange(start, end) -> which two years to compare
 *   calculateDataChange(startNdvi, endNdvi) -> per-pixel change
 *   removeWater(change, waterMask) -> the change with lakes and seas left out
 *   plotDataChange(change) -> colored pixels for the change layer
 * Used by the globe engine's change layer (chlorosatGlobeEngine.js, "Vegetation
 * change") and by the change legend (ChangeLegend.js). Input checks (CWE-20)
 * are in inputValidation.js.
 * Tests: tests/plotVegetationChange.test.js, tests/selectYearRange.test.mjs,
 * tests/plotDataChange.test.mjs.
 *
 * How the whole feature fits together, in the order things happen:
 *   1. components/map/controls/CompareYears.js: the "Compare years" checkbox
 *      and the From / To year pickers. Display only.
 *   2. components/map/MapApp.js, changeCompare(): keeps the state, checks the
 *      two years (validateYearRange, inputValidation.js) and shows a message
 *      for a bad pair.
 *   3. lib/map/chlorosatGlobeEngine.js, setCompare(): shows the change layer
 *      in place of the one-year layer. Search for "Vegetation change" there.
 *   4. Same file, the 'vegchange' tile protocol: for each map tile it loads
 *      both years' NDVI from NASA, then calls calculateDataChange,
 *      removeWater and plotDataChange (this file) to get the tile's colored
 *      pixels.
 *   5. components/map/controls/ChangeLegend.js: explains the colors, read
 *      from CHANGE_CLASSES (this file). */
import { NDVI_YEARS, selectYear } from "./plotGivenYear.js";
import { isValidNdviGrid } from "./inputValidation.js";

/* [AI] Purpose: Check the two years a user picks to compare, before any
 *               tiles are fetched.
 *      Does:    (startYear, endYear, years = NDVI_YEARS) -> { start, end } as
 *               4-digit text ("2019", "2024") when both are offered years and
 *               start is earlier than end; otherwise null (never throws).
 *               Each year is checked with selectYear (plotGivenYear.js), so
 *               the year slider and the comparison accept the same years.
 *      Context: Same year twice is null: there is nothing to compare.
 *      Written: 2026-10-30 · Claude Opus 5.5 · requested by Adam Weaver */
export function selectYearRange(startYear, endYear, years = NDVI_YEARS) {
  const start = selectYear(startYear, years);
  const end = selectYear(endYear, years);
  if (start === null || end === null) return null;
  if (Number(start) >= Number(end)) return null;
  return { start, end };
}

/* [AI] Purpose: Core math for the "vegetation change" view: how much
 *               greener or browner each pixel got between two years.
 *      Does:    (startNdvi, endNdvi) -> Float32Array of endNdvi - startNdvi per
 *               pixel, or null if the input is invalid. NDVI <= 0 (water,
 *               pavement) counts as 0. NaN (no data, e.g. clouds) in either
 *               year stays NaN.
 *      Context: Tested by web/tests/plotVegetationChange.test.js.
 *      Written: 2026-10-14 · Claude Opus 5.5 · requested by Adam
 *      Edited:  2026-12-06 · Claude Fable 5.2 · requested by Adam Weaver · CWE-20: grids are checked with isValidNdviGrid, which also rejects values outside -1 to 1 */
export function calculateDataChange(startNdvi, endNdvi) {
  // CWE-20: both grids must be lists of possible NDVI values (-1 to 1, or NaN
  // for no data) of the same size. A value like 9 means bad data, so no
  // change is calculated from it.
  if (!isValidNdviGrid(startNdvi) || !isValidNdviGrid(endNdvi)) return null;
  if (startNdvi.length !== endNdvi.length) return null;

  const change = new Float32Array(startNdvi.length);
  for (let i = 0; i < change.length; i++) {
    // NaN - anything = NaN, so missing data carries through automatically.
    change[i] = floorAtZero(endNdvi[i]) - floorAtZero(startNdvi[i]);
  }
  return change;
}

/* [AI] Purpose: Treat bare ground and water as "no vegetation".
 *      Does:    number -> 0 if it is at or below 0, otherwise unchanged
 *               (NaN stays NaN because NaN <= 0 is false).
 *      Written: 2026-10-14 · Claude Opus 5.5 · requested by Adam */
function floorAtZero(ndvi) {
  return ndvi <= 0 ? 0 : ndvi;
}

/* [AI] Purpose: Reject inputs that are not a grid of numbers (null, strings,
 *               objects, arrays holding non-numbers).
 *      Does:    value -> true for a typed array (e.g. Float32Array) or a plain
 *               array whose items are all numbers.
 *      Context: Used by plotDataChange for change values. NDVI grids get the
 *               stricter isValidNdviGrid check (inputValidation.js).
 *      Written: 2026-10-14 · Claude Opus 5.5 · requested by Adam */
function isNumberGrid(value) {
  if (ArrayBuffer.isView(value) && !(value instanceof DataView)) return true;
  return Array.isArray(value) && value.every((v) => typeof v === "number");
}

// The value that marks a water pixel in the globe engine's water mask
// (getVectorWaterMask in chlorosatGlobeEngine.js: 0 = land, 1 = water).
export const WATER_PIXEL = 1;

/* [AI] Purpose: Keep the change view off lakes and seas. NASA's NDVI over
 *               open water is noisy (algae, glare, shallow edges), so without
 *               this the Great Lakes were covered in orange and teal squares.
 *      Does:    (change, waterMask) -> a new Float32Array where every water
 *               pixel is NaN (no data, so it is not drawn) and every other
 *               pixel keeps its change value. Returns null if the two inputs
 *               are not grids of the same size.
 *      Context: waterMask has one number per pixel; WATER_PIXEL means water.
 *               Tested by web/tests/plotDataChange.test.mjs.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Adam Weaver */
export function removeWater(change, waterMask) {
  if (!isNumberGrid(change) || !isNumberGrid(waterMask)) return null;
  if (change.length !== waterMask.length) return null;

  const landChange = new Float32Array(change.length);
  for (let i = 0; i < change.length; i++) {
    landChange[i] = waterMask[i] === WATER_PIXEL ? NaN : change[i];
  }
  return landChange;
}

// How much NDVI has to move to count as real change, and the colors for it.
// Same keys, threshold and labels as the pipeline's changeClasses
// (pipeline/src/chlorosat/methods.py). The colors are brighter versions of
// the pipeline's brown and teal: over satellite photos the darker pair was
// hard to tell from bare ground and forest. Orange against teal also stays
// distinct with red-green color blindness.
export const CHANGE_THRESHOLD = 0.1;
export const CHANGE_CLASSES = {
  lost: { color: [240, 127, 14], label: "Lost greenness" },    // #f07f0e
  stable: { color: null, label: "About the same" },           // not drawn
  gained: { color: [0, 201, 183], label: "Gained greenness" }, // #00c9b7
};

/* [AI] Purpose: First step of drawing the change view: turn change numbers
 *               into colored pixels.
 *      Does:    change (a grid from calculateDataChange) -> Uint8ClampedArray
 *               with 4 numbers per pixel (red, green, blue, alpha), the
 *               format a canvas or map image layer takes:
 *                 change below -0.1   -> orange "lost"  (alpha 255)
 *                 change +0.1 or more -> teal "gained"  (alpha 255)
 *                 anything between, or NaN (no data) -> transparent.
 *               Returns null if `change` isn't a grid of numbers.
 *      Context: The globe engine draws these pixels as one map tile (CS-023).
 *               Values come from Float32Array grids, so a change of exactly
 *               ±0.1 can land a hair either side.
 *      Written: 2026-10-30 · Claude Opus 5.5 · requested by Adam Weaver */
export function plotDataChange(change, threshold = CHANGE_THRESHOLD) {
  if (!isNumberGrid(change)) return null;
  const pixels = new Uint8ClampedArray(change.length * 4); // all transparent to start
  for (let i = 0; i < change.length; i++) {
    const key = changeClass(change[i], threshold);
    const color = key ? CHANGE_CLASSES[key].color : null;
    if (!color) continue;
    pixels[i * 4] = color[0];
    pixels[i * 4 + 1] = color[1];
    pixels[i * 4 + 2] = color[2];
    pixels[i * 4 + 3] = 255;
  }
  return pixels;
}

/* [AI] Purpose: Name the change class for one pixel (also handy for a legend
 *               or for counting gained/lost pixels later).
 *      Does:    (change, threshold) -> "lost", "gained", "stable", or null
 *               for no data (NaN or not a number).
 *      Context: Used by plotDataChange. Edges match the pipeline's
 *               render.colorize for exact values; see the note in the code.
 *      Written: 2026-10-30 · Claude Opus 5.5 · requested by Adam Weaver */
export function changeClass(change, threshold = CHANGE_THRESHOLD) {
  if (typeof change !== "number" || Number.isNaN(change)) return null;
  // Same edges as the pipeline's colorize (min <= value < max): -0.1 itself is
  // "stable", +0.1 itself is "gained". Float32Array results right at ±0.1 are
  // rounded a hair either way, so they can land in the neighboring class.
  if (change < -threshold) return "lost";
  if (change >= threshold) return "gained";
  return "stable";
}
