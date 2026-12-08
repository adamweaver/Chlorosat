/* Reads the water and wetland outlines out of one OpenFreeMap vector tile, so
 * the vegetation layer can be trimmed exactly at the shoreline.
 *
 * Moved out of chlorosatGlobeEngine.js so it can be unit tested
 * (tests/mvtWater.test.mjs).
 *
 * Security (CWE-125, Out-of-bounds Read): tiles are downloaded from another
 * company's server, so their contents are untrusted. A tile is a row of
 * bytes split into sections, and each section starts by saying how long it
 * is. The original reader trusted those lengths, so a cut-off or damaged
 * tile made it read far past the end of the bytes it was given. That could
 * freeze the page (looping over billions of missing bytes) or draw garbage
 * outlines. Now every read first checks that the bytes it needs are really
 * there, inside the section it belongs to. If not, it throws a RangeError,
 * and getVectorWater() in the engine skips water trimming for that one tile.
 */

/* [AI] Purpose: Stop reading as soon as a tile asks for bytes it doesn't have.
 *      Does:    Throws a RangeError naming what went wrong. One shared error
 *               type, so callers and tests can tell "bad tile" apart from bugs.
 *      Written: 2026-11-22 · Claude Opus 5.5 · requested by Lucas */
function badTile(reason) {
  return new RangeError(`Bad map tile: ${reason}`);
}

/* [AI] Purpose: Decode one vector tile into the water/wetland shapes the map needs,
 *               without ever reading past the bytes that arrived (CWE-125).
 *      Does:    Uint8Array -> { extent, water, wetland }.
 *               water = the "water" layer's polygons; wetland = "landcover"
 *               polygons of class wetland. Each is a list of features, each
 *               feature a list of rings, each ring a flat [x0, y0, x1, y1, ...]
 *               array in tile units (0..extent). Throws RangeError for a bad tile.
 *      Context: Format: Mapbox Vector Tile (protobuf). Every section's end is
 *               checked against the end of the section it sits in, and every
 *               loop moves forward at least one byte per step, so even a
 *               hostile tile is rejected in time proportional to its size.
 *      Written: 2026-09-28 · Claude Opus 5.5 · requested by David (in chlorosatGlobeEngine.js)
 *      Edited:  2026-11-22 · Claude Opus 5.5 · requested by Lucas · moved here; bounds checks (CWE-125) */
export function parseMvtWater(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("parseMvtWater expects a Uint8Array");
  let pos = 0; // where we are in `bytes`

  // Reads one protobuf number (a "varint": 1 or more bytes, 7 bits each).
  // `end` = the end of the section we're in; the number must finish before it.
  const varint = (end) => {
    let value = 0, shift = 0, byte;
    do {
      if (pos >= end) throw badTile("a number runs past the end of its section");
      if (shift > 49) throw badTile("a number is too long"); // > 8 bytes can't be exact in JS
      byte = bytes[pos++];
      value += (byte & 0x7f) * 2 ** shift;
      shift += 7;
    } while (byte & 0x80);
    if (!Number.isSafeInteger(value)) throw badTile("a number is too large");
    return value;
  };

  // Reads a section length, checks the section really fits inside `end`,
  // and returns where the section ends.
  const sectionEnd = (end) => {
    const length = varint(end);
    if (length > end - pos) throw badTile("a section claims more bytes than are left");
    return pos + length;
  };
  
  // Skips a field this reader doesn't need, staying inside `end`.
  const skip = (wireType, end) => {
    if (wireType === 0) varint(end);
    else if (wireType === 2) pos = sectionEnd(end);
    else if (wireType === 1 || wireType === 5) {
      const size = wireType === 1 ? 8 : 4;
      if (size > end - pos) throw badTile("a field runs past the end of its section");
      pos += size;
    } else throw badTile(`unknown field type ${wireType}`);
  };

  const decoder = new TextDecoder();
  const zigzag = (n) => (n >>> 1) ^ -(n & 1); // protobuf's signed-number encoding

  // Reads one feature that ends at `end`. Returns { rings, tags } for a polygon, else null.
  function parseFeature(end) {
    let type = 0, geomStart = -1, geomEnd = -1;
    const tags = [];
    while (pos < end) {
      const tag = varint(end);
      const field = tag >>> 3, wireType = tag & 7;
      if (field === 3 && wireType === 0) type = varint(end);
      else if (field === 2 && wireType === 2) {
        const tagsEnd = sectionEnd(end);
        while (pos < tagsEnd) tags.push(varint(tagsEnd));
      } else if (field === 4 && wireType === 2) {
        geomEnd = sectionEnd(end);
        geomStart = pos;
        pos = geomEnd;
      } else skip(wireType, end);
    }
    if (type !== 3 || geomStart < 0) return null; // 3 = polygon

    pos = geomStart;
    const rings = [];
    let ring = null, x = 0, y = 0;
    while (pos < geomEnd) {
      const command = varint(geomEnd);
      const id = command & 7, count = command >>> 3;
      if (id === 1 || id === 2) { // 1 = MoveTo (start a ring), 2 = LineTo
        // Each point is 2 numbers of at least 1 byte each, so a count larger
        // than half the bytes left is impossible: reject it before looping.
        if (count * 2 > geomEnd - pos) throw badTile("a shape claims more points than it has bytes for");
        for (let k = 0; k < count; k++) {
          x += zigzag(varint(geomEnd));
          y += zigzag(varint(geomEnd));
          if (id === 1) { ring = [x, y]; rings.push(ring); } else if (ring) ring.push(x, y);
        }
      } else if (id !== 7) { // 7 = ClosePath (no numbers follow)
        throw badTile(`unknown drawing command ${id}`);
      }
    }
    pos = end;
    return rings.length ? { rings, tags } : null;
  }

  const result = { extent: 4096, water: [], wetland: [] };
  const tileEnd = bytes.length;
  while (pos < tileEnd) {
    const tag = varint(tileEnd);
    const field = tag >>> 3, wireType = tag & 7;
    if (field !== 3 || wireType !== 2) { skip(wireType, tileEnd); continue; } // 3 = layer
    const layerEnd = sectionEnd(tileEnd);
    let name = "", extent = 4096;
    const featureRanges = [], keys = [], values = [];
    while (pos < layerEnd) {
      const t = varint(layerEnd);
      const f = t >>> 3, w = t & 7;
      if (f === 1 && w === 2) { // layer name
        const end = sectionEnd(layerEnd);
        name = decoder.decode(bytes.subarray(pos, end));
        pos = end;
      } else if (f === 2 && w === 2) { // feature: remember where it is, read it later
        const end = sectionEnd(layerEnd);
        featureRanges.push(pos, end);
        pos = end;
      } else if (f === 3 && w === 2) { // tag key, e.g. "class"
        const end = sectionEnd(layerEnd);
        keys.push(decoder.decode(bytes.subarray(pos, end)));
        pos = end;
      } else if (f === 4 && w === 2) { // tag value, e.g. "wetland"
        const valueEnd = sectionEnd(layerEnd);
        let value = null;
        while (pos < valueEnd) {
          const vt = varint(valueEnd);
          if (vt >>> 3 === 1 && (vt & 7) === 2) {
            const end = sectionEnd(valueEnd);
            value = decoder.decode(bytes.subarray(pos, end));
            pos = end;
          } else skip(vt & 7, valueEnd);
        }
        values.push(value);
      } else if (f === 5 && w === 0) extent = varint(layerEnd);
      else skip(w, layerEnd);
    }

    if (name === "water" || name === "landcover") {
      const classKey = keys.indexOf("class");
      const target = name === "water" ? result.water : result.wetland;
      for (let i = 0; i < featureRanges.length; i += 2) {
        pos = featureRanges[i];
        const feature = parseFeature(featureRanges[i + 1]);
        if (!feature) continue;
        if (name === "landcover") {
          let isWetland = false;
          for (let k = 0; k < feature.tags.length; k += 2) {
            if (feature.tags[k] === classKey && values[feature.tags[k + 1]] === "wetland") isWetland = true;
          }
          if (!isWetland) continue;
        }
        target.push(feature.rings);
      }
      result.extent = extent;
    }
    pos = layerEnd;
  }
  return result;
}
