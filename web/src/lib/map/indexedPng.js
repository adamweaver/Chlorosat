/* Reads NASA's NDVI map tiles (PNG images) into raw palette numbers, so the
 * engine can turn each pixel straight into an NDVI value.
 *
 * Moved out of chlorosatGlobeEngine.js so it can be unit tested, like
 * mvtWater.js. Tiles come from NASA's server, so their bytes are untrusted
 * input (see CWE-125 in mvtWater.js).
 */

/* [AI] Purpose: Read the palette index of every pixel in one NASA NDVI tile.
 *      Does:    ArrayBuffer (a PNG file) -> Promise of { width, height, idx, palette }
 *               idx: Uint8Array, one palette index per pixel, row by row;
 *               palette: ["r,g,b", ...] strings, one per palette entry.
 *               Resolves null for any PNG that isn't 8-bit, non-interlaced,
 *               indexed color (what NASA serves), so callers can fall back.
 *      Context: Called by getNdviSource() in chlorosatGlobeEngine.js.
 *               Needs DecompressionStream (all current browsers, Node 18+).
 *      Written: 2026-09-30 · added by David with the MapLibre globe (in chlorosatGlobeEngine.js)
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by Lucas · moved here unchanged */
export async function decodeIndexedPng(buffer) {
  if (typeof DecompressionStream === 'undefined') return null;
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (bytes.length < 33 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return null;
  let off = 8, width = 0, height = 0, plte = null;
  const idat = [];
  while (off + 8 <= bytes.length) {
    const len = view.getUint32(off);
    const type = String.fromCharCode(bytes[off + 4], bytes[off + 5], bytes[off + 6], bytes[off + 7]);
    const start = off + 8;
    if (type === 'IHDR') {
      width = view.getUint32(start);
      height = view.getUint32(start + 4);
      const bitDepth = bytes[start + 8], colorType = bytes[start + 9], interlace = bytes[start + 12];
      if (bitDepth !== 8 || colorType !== 3 || interlace !== 0) return null;
    } else if (type === 'PLTE') {
      plte = bytes.subarray(start, start + len);
    } else if (type === 'IDAT') {
      idat.push(bytes.subarray(start, start + len));
    } else if (type === 'IEND') {
      break;
    }
    off = start + len + 4;
  }
  if (!width || !height || !plte || !idat.length) return null;

  const stream = new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'));
  const data = new Uint8Array(await new Response(stream).arrayBuffer());
  if (data.length < height * (width + 1)) return null;

  // Undo PNG's per-row filters (1 byte per pixel).
  const idx = new Uint8Array(width * height);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const filter = data[p++];
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const raw = data[p++];
      const a = x > 0 ? idx[row + x - 1] : 0;
      const b = y > 0 ? idx[row - width + x] : 0;
      const c = x > 0 && y > 0 ? idx[row - width + x - 1] : 0;
      let v;
      if (filter === 0) v = raw;
      else if (filter === 1) v = raw + a;
      else if (filter === 2) v = raw + b;
      else if (filter === 3) v = raw + ((a + b) >> 1);
      else if (filter === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        v = raw + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      } else return null;
      idx[row + x] = v & 255;
    }
  }
  const palette = [];
  for (let i = 0; i + 2 < plte.length; i += 3) palette.push(plte[i] + ',' + plte[i + 1] + ',' + plte[i + 2]);
  return { width, height, idx, palette };
}
