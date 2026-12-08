/* [AI] Purpose: The region math behind the "draw an outline" tool
 *      (SelectedRegionStats, CS-042 / CS-060): check a drawn outline, test
 *      whether a map pixel is inside it, and summarize the vegetation values
 *      found inside. Kept apart from the globe engine so it can be unit tested
 *      without a map or a browser.
 *      Does:    buildBoundedRegions(points) -> region object or null
 *               containsPoint(region, lat, lng) -> true / false
 *               calculateRegionStats(values) -> { mean, min, max, count } or null
 *               wrapLng / unwrapLng / segmentsCross / newEdgeCrosses /
 *               closingEdgeCrosses / spanTooWide / ringIsSimple / placeCorner:
 *               checks run while corners are placed or dragged
 *               (see the end of this file)
 *      Context: RegionPanel.js calls buildBoundedRegions when the user presses
 *               Finish; averageNdvi() in map/chlorosatGlobeEngine.js uses all
 *               three. Tests: tests/buildBoundedRegions.test.mjs and
 *               tests/calculateRegionStats.test.mjs.
 *      Written: 2026-10-14 · Composer · requested by Lucas
 *      Edited:  2026-10-30 · Claude Opus 5.5 · requested by Adam Weaver · bounding box, containsPoint and calculateRegionStats (first working versions) */

/* [AI] Purpose: Turn the corners a user clicked into a region the rest of the
 *      app can use.
 *      Does:    points [{ lat, lng }, ...] ->
 *                 null when there is no list or fewer than 3 points
 *                 (a region needs at least a triangle);
 *                 throws when a coordinate is not a number or is out of range
 *                 (latitude -90..90, longitude -180..180);
 *                 otherwise { points, ring, bbox, crossesDateline }:
 *                   points: copies of the corners as given;
 *                   ring:   the corners used for inside tests. For an outline
 *                           that crosses the date line (spans more than 180°
 *                           of longitude), negative longitudes get +360 so
 *                           the shape stays in one piece;
 *                   bbox:   { west, south, east, north } around `ring`.
 *      Context: Called by RegionPanel.js (Finish) and averageNdvi(); tests in
 *               tests/buildBoundedRegions.test.mjs and calculateRegionStats.test.mjs.
 *      Written: 2026-10-14 · Composer · requested by Lucas
 *      Edited:  2026-10-30 · Claude Opus 5.5 · requested by Adam Weaver · number check, ring, bbox and date-line handling (moved here from averageNdvi) */
export function buildBoundedRegions(points) {
  if (!Array.isArray(points) || points.length < 3) {
    return null;
  }

  for (const p of points) {
    if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) {
      throw new Error(`point is not a pair of numbers: ${JSON.stringify(p)}`);
    }
    if (p.lat < -90 || p.lat > 90) {
      throw new Error(`latitude out of range: ${p.lat}`);
    }
    if (p.lng < -180 || p.lng > 180) {
      throw new Error(`longitude out of range: ${p.lng}`);
    }
  }

  const copies = points.map((p) => ({ lat: p.lat, lng: p.lng }));
  const lngs = copies.map((p) => p.lng);
  const crossesDateline = Math.max(...lngs) - Math.min(...lngs) > 180;
  const ring = crossesDateline
    ? copies.map((p) => ({ lat: p.lat, lng: p.lng < 0 ? p.lng + 360 : p.lng }))
    : copies.map((p) => ({ ...p }));

  const bbox = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
  for (const p of ring) {
    bbox.west = Math.min(bbox.west, p.lng);
    bbox.east = Math.max(bbox.east, p.lng);
    bbox.south = Math.min(bbox.south, p.lat);
    bbox.north = Math.max(bbox.north, p.lat);
  }

  return { points: copies, ring, bbox, crossesDateline };
}

/* [AI] Purpose: Decide whether one spot (e.g. the center of a NASA pixel)
 *      is inside a drawn outline.
 *      Does:    (region from buildBoundedRegions, lat, lng) -> true if the
 *               spot is inside the outline, false otherwise (also false for a
 *               missing region or a spot that isn't a pair of numbers).
 *               Uses the "ray casting" rule: walk east from the spot and
 *               count how many outline edges you cross; an odd count means
 *               inside. Longitudes may be given as -180..180, or already in
 *               the ring's 0..360 form for a date-line outline.
 *      Context: Flat latitude/longitude geometry, which is close enough for
 *               outlines a person draws on screen; very large outlines are
 *               only approximate.
 *      Written: 2026-10-30 · Claude Opus 5.5 · requested by Adam Weaver (moved out of averageNdvi) */
export function containsPoint(region, lat, lng) {
  if (!region || !Array.isArray(region.ring) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return false;
  }
  const x = region.crossesDateline && lng < 0 ? lng + 360 : lng;
  const ring = region.ring;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i].lat;
    const yj = ring[j].lat;
    const xi = ring[i].lng;
    const xj = ring[j].lng;
    // Does the edge from corner j to corner i pass the spot's latitude, east of it?
    const crosses = (yi > lat) !== (yj > lat);
    if (crosses && x < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/* [AI] Purpose: Summarize the vegetation (NDVI) values found inside a region
 *      into the numbers the region readout shows.
 *      Does:    values (any list of numbers, e.g. an array or Float32Array) ->
 *                 { mean, min, max, count } over the real numbers in it;
 *                 NaN / Infinity / non-numbers mean "no data" and are skipped;
 *                 null when there is no list or no real number in it.
 *               NDVI at or below 0 is kept as it is (the engine's average
 *               did the same before this function existed).
 *      Context: The caller decides which pixels count (inside the outline,
 *               on land). The map itself paints NDVI <= 0 and no-data land
 *               as "no vegetation" (0), and calculateDataChange floors at 0;
 *               whether this average should match the map is CS-065.
 *      Written: 2026-10-30 · Claude Opus 5.5 · requested by Adam Weaver */
export function calculateRegionStats(values) {
  if (values == null || typeof values[Symbol.iterator] !== 'function' || typeof values === 'string') {
    return null;
  }
  let sum = 0;
  let count = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    sum += value;
    count += 1;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (count === 0) return null;
  return { mean: sum / count, min, max, count };
}

/* [AI] Purpose: Checks for drawing an outline corner by corner, so a region
 *      can't cross itself or wrap the wrong way around the globe.
 *      Does:    wrapLng(lng) -> the same longitude in -180..180.
 *               unwrapLng(lng, previousLng) -> lng moved by whole turns
 *                 (±360) to within 180° of previousLng, so an edge across
 *                 the date line goes the short way (170 then -170 becomes
 *                 170 then 190) instead of the long way round the planet.
 *                 With no previous corner it is wrapLng(lng).
 *               segmentsCross(a, b, c, d) -> true when line a-b and line c-d
 *                 cross or touch (corners are { lat, lng }).
 *               newEdgeCrosses(points, next) -> true when the line from the
 *                 last corner to `next` would cross an earlier line.
 *               closingEdgeCrosses(points) -> true when the line from the
 *                 last corner back to the first would cross another line.
 *               spanTooWide(points) -> true when the corners cover more than
 *                 180° of longitude (half the globe), which the date-line
 *                 handling in buildBoundedRegions can't tell apart from a
 *                 small outline across the date line.
 *      Context: useOutlineDrawing.js keeps corners unwrapped (from unwrapLng)
 *               while drawing; RegionPanel.js wraps them (wrapLng) for
 *               buildBoundedRegions.
 *               Flat latitude/longitude geometry, like containsPoint.
 *               Tests: tests/outlineChecks.test.mjs.
 *      Written: 2026-12-06 · Claude Opus 5.5 · requested by David */
export function wrapLng(lng) {
  if (!Number.isFinite(lng)) return lng;
  const w = ((((lng + 180) % 360) + 360) % 360) - 180;
  return w === -180 && lng > 0 ? 180 : w;
}

export function unwrapLng(lng, previousLng) {
  if (!Number.isFinite(lng)) return lng;
  if (!Number.isFinite(previousLng)) return wrapLng(lng);
  let out = lng;
  while (out - previousLng > 180) out -= 360;
  while (out - previousLng < -180) out += 360;
  return out;
}

function orientation(p, q, r) {
  const v = (q.lng - p.lng) * (r.lat - p.lat) - (q.lat - p.lat) * (r.lng - p.lng);
  return Math.abs(v) < 1e-12 ? 0 : Math.sign(v);
}

function onSegment(p, q, r) {
  return Math.min(p.lng, r.lng) <= q.lng && q.lng <= Math.max(p.lng, r.lng) &&
    Math.min(p.lat, r.lat) <= q.lat && q.lat <= Math.max(p.lat, r.lat);
}

export function segmentsCross(a, b, c, d) {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);
  if (o1 !== o2 && o3 !== o4 && o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0) return true;
  // Touching or overlapping in a straight line also counts.
  if (o1 === 0 && onSegment(a, c, b)) return true;
  if (o2 === 0 && onSegment(a, d, b)) return true;
  if (o3 === 0 && onSegment(c, a, d)) return true;
  if (o4 === 0 && onSegment(c, b, d)) return true;
  return false;
}

export function newEdgeCrosses(points, next) {
  if (!Array.isArray(points) || points.length < 2 || !next) return false;
  const last = points[points.length - 1];
  // Every earlier line except the one ending at `last`, which shares a corner.
  for (let i = 0; i + 1 < points.length - 1; i++) {
    if (segmentsCross(points[i], points[i + 1], last, next)) return true;
  }
  return false;
}

export function closingEdgeCrosses(points) {
  if (!Array.isArray(points) || points.length < 4) return false;
  const first = points[0];
  const last = points[points.length - 1];
  // Lines that don't touch the first or the last corner.
  for (let i = 1; i + 1 < points.length - 1; i++) {
    if (segmentsCross(points[i], points[i + 1], last, first)) return true;
  }
  return false;
}

export function spanTooWide(points) {
  if (!Array.isArray(points) || points.length === 0) return false;
  const lngs = points.map((p) => p.lng);
  return Math.max(...lngs) - Math.min(...lngs) > 180;
}

/* [AI] Purpose: Keep a drawn outline a simple shape (no crossing lines) while
 *      corners are added or dragged, by fitting a new corner in where it
 *      belongs instead of refusing it.
 *      Does:    pathIsSimple(points) -> true when the open line through the
 *                 corners, in order, never crosses itself (lines that share a
 *                 corner don't count). This is what's checked while drawing:
 *                 the line back to the first corner is only a preview until
 *                 the outline is closed, and it often crosses while tracing
 *                 a shape with a notch (Oklahoma's panhandle) - that's fine.
 *               ringIsSimple(points) -> the same for the closed outline,
 *                 including the line from the last corner back to the first.
 *                 Fewer than 4 corners is always simple.
 *               placeCorner(points, next, { closed }) -> a new list of
 *                 corners with `next` added, or null if it can't be added
 *                 without a crossing:
 *                 - added at the end when that keeps the line (or, with
 *                   closed: true, the closed outline) simple. Tracing a
 *                   border in order always lands here;
 *                 - otherwise put between the two neighbouring corners (or
 *                   before the first one) where it stays simple and
 *                   lengthens the outline the least - usually the two
 *                   nearest corners.
 *               Lengths use longitude scaled by cos(latitude), so they're
 *               roughly in proportion on the ground.
 *      Context: Clicks (useOutlineDrawing.js) use the open-line check; closing
 *               the outline (RegionPanel.js) uses closed: true to fit the last corner in if the
 *               closing line would cross (the bow tie from the bug report).
 *               Corner longitudes are unwrapped, as from unwrapLng.
 *               Tests: tests/outlineChecks.test.mjs.
 *      Written: 2026-12-06 · Claude Opus 5.5 · requested by David
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · open-line check while
 *               drawing, so tracing a notched border in order is never reordered */
export function pathIsSimple(points) {
  if (!Array.isArray(points) || points.length < 4) return true;
  for (let i = 0; i + 1 < points.length; i++) {
    for (let j = i + 2; j + 1 < points.length; j++) {
      if (segmentsCross(points[i], points[i + 1], points[j], points[j + 1])) return false;
    }
  }
  return true;
}

export function ringIsSimple(points) {
  if (!Array.isArray(points) || points.length < 4) return true;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // first and last lines share corner 0
      if (segmentsCross(a, b, points[j], points[(j + 1) % n])) return false;
    }
  }
  return true;
}

function groundDistance(p, q) {
  const k = Math.cos((((p.lat + q.lat) / 2) * Math.PI) / 180);
  return Math.hypot((p.lng - q.lng) * k, p.lat - q.lat);
}

export function placeCorner(points, next, { closed = false } = {}) {
  if (!next || !Number.isFinite(next.lat) || !Number.isFinite(next.lng)) return null;
  const list = Array.isArray(points) ? points : [];
  const simple = closed ? ringIsSimple : pathIsSimple;
  const appended = [...list, next];
  if (list.length < 3 || simple(appended)) return appended;
  let best = null;
  let bestExtra = Infinity;
  // Slot i puts `next` before corner i. Slot 0 is "before the first corner"
  // on an open line, or between the last and first corners on a closed one.
  for (let i = 0; i < list.length; i++) {
    const candidate = [...list.slice(0, i), next, ...list.slice(i)];
    if (!simple(candidate)) continue;
    const b = list[i];
    let extra;
    if (i > 0) {
      const a = list[i - 1];
      extra = groundDistance(a, next) + groundDistance(next, b) - groundDistance(a, b);
    } else if (closed) {
      const a = list[list.length - 1];
      extra = groundDistance(a, next) + groundDistance(next, b) - groundDistance(a, b);
    } else {
      extra = groundDistance(next, b);
    }
    if (extra < bestExtra) {
      bestExtra = extra;
      best = candidate;
    }
  }
  return best;
}
