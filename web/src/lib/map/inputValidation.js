// CWE-20: Improper Input Validation (https://cwe.mitre.org/data/definitions/20.html)
// Checks every input to Vegetation Change Plotting before a change map is calculated or drawn.
//
// The inputs are the two years a user picks and the two NDVI grids NASA's
// tiles decode to. Neither function throws: each returns its answer, so the
// caller decides what to show. Tests: tests/inputValidation.test.mjs.

/* [AI] Purpose: CWE-20: both years must be whole numbers from the available
 *               years, with the start before the end.
 *      Does:    (start, end, availableYears) -> null when the pair is valid;
 *               otherwise a short message that tells the user what to fix.
 *               All three are numbers (2019, not "2019").
 *      Context: The app stores years as text (NDVI_YEARS in plotGivenYear.js),
 *               so callers convert first:
 *               validateYearRange(Number(from), Number(to), NDVI_YEARS.map(Number)).
 *               The message is shown beside the year pickers. The globe engine
 *               checks the pair again with selectYearRange (vegetationChange.js)
 *               before it draws anything.
 *      Written: 2026-12-06 · Claude Fable 5.2 · requested by Adam Weaver */
export function validateYearRange(start, end, availableYears) {
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    return "Choose two valid years.";
  }
  if (!availableYears.includes(start) || !availableYears.includes(end)) {
    const first = Math.min(...availableYears);
    const last = Math.max(...availableYears);
    return `Choose years between ${first} and ${last}.`;
  }
  if (start >= end) {
    return "Choose a start year before the end year.";
  }
  return null;
}

/* [AI] Purpose: CWE-20: a grid must be a non-empty list of NDVI numbers from
 *               -1 to 1 (NaN means no data).
 *      Does:    grid -> true for a Float32Array or plain array that has at
 *               least one item, all of them numbers that are NaN or from -1
 *               to 1; otherwise false.
 *      Context: NDVI can't be outside -1 to 1, so a value like 9 means the
 *               tile was decoded wrong or the data is corrupt. NaN is allowed
 *               because it is how the app marks a pixel with no data (clouds).
 *               Used by calculateDataChange (vegetationChange.js).
 *      Written: 2026-12-06 · Claude Fable 5.2 · requested by Adam Weaver */
export function isValidNdviGrid(grid) {
  if (!(grid instanceof Float32Array || Array.isArray(grid)) || grid.length === 0) {
    return false;
  }
  for (const value of grid) {
    if (typeof value !== "number") return false;
    if (!Number.isNaN(value) && (value < -1 || value > 1)) return false;
  }
  return true;
}
