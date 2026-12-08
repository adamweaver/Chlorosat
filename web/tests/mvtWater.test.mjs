/* Weakness:  CWE-125 Out-of-bounds Read · Developer: Lucas
 * Unit:      parseMvtWater(bytes) in src/lib/map/mvtWater.js
 *            Reads water/wetland outlines from a downloaded map tile.
 *            Good tile -> { extent, water, wetland }. Bad tile -> throws RangeError.
 * Why: tiles come from another company's server. Each section of a tile says
 *      how long it is; the old reader trusted that, so a damaged tile made it
 *      read past the end and could freeze the page. These tests feed it
 *      hand-built tiles, good and bad.
 * Equivalence partitions (CS 3203, Chapter 9, Table 9.4):
 *   Correct:   a water shape, a wetland shape -> returned; other layers -> ignored.
 *   Incorrect: a tile cut off partway, junk bytes, an unknown field type -> rejected.
 *   Boundary:  an empty tile -> no shapes; a section exactly as long as the
 *              bytes left -> accepted; one byte longer -> rejected.
 *   Edge:      false sizes (a section claiming 1 billion bytes, a shape
 *              claiming 500 million points, a number with too many bytes, a
 *              feature longer than its layer) -> rejected, and quickly.
 * In the test names, "rejected" means parseMvtWater throws a RangeError.
 * Run from web/:  npm test   (only this file: node --test tests/mvtWater.test.mjs) */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { parseMvtWater } from "../src/lib/map/mvtWater.js";

// ---- Helpers that build tiny tiles by hand (the protobuf format) ----

/* [AI] Purpose: Build test tiles byte by byte, so each test can show exactly
 *               which size claim is true or false.
 *      Does:    varint(n) -> bytes for a number; field(no, type) -> a field's
 *               header; section(no, bytes) -> header + length + bytes;
 *               then layer/feature/square helpers built from those.
 *      Written: 2026-11-22 · Claude Opus 5.5 · requested by Lucas */
function varint(n) {
  const out = [];
  while (n >= 0x80) {
    out.push((n % 0x80) | 0x80);
    n = Math.floor(n / 0x80);
  }
  out.push(n);
  return out;
}
const field = (no, type) => varint(no * 8 + type);
const section = (no, bytes) => [...field(no, 2), ...varint(bytes.length), ...bytes];
const text = (s) => [...new TextEncoder().encode(s)];
const zigzag = (n) => (n << 1) ^ (n >> 31);
const command = (id, count) => varint(count * 8 + id); // * 8, not << 3: shifts break above 2^31

// A 10x10 square starting at (10, 10): MoveTo, 3 x LineTo, ClosePath.
const SQUARE_GEOMETRY = [
  ...command(1, 1), ...varint(zigzag(10)), ...varint(zigzag(10)),
  ...command(2, 3),
  ...varint(zigzag(10)), ...varint(zigzag(0)),
  ...varint(zigzag(0)), ...varint(zigzag(10)),
  ...varint(zigzag(-10)), ...varint(zigzag(0)),
  ...command(7, 1),
];
const SQUARE_RING = [10, 10, 20, 10, 20, 20, 10, 20];

// A polygon feature (type 3) with optional tags.
function feature(geometry, tags = []) {
  const parts = [...field(3, 0), ...varint(3), ...section(4, geometry)];
  if (tags.length) parts.unshift(...section(2, tags.flatMap(varint)));
  return section(2, parts);
}

// A layer: name, features, optional tag keys/values, extent 4096.
function layer(name, features, { keys = [], values = [] } = {}) {
  const body = [
    ...section(1, text(name)),
    ...features.flat(),
    ...keys.flatMap((k) => section(3, text(k))),
    ...values.flatMap((v) => section(4, section(1, text(v)))),
    ...field(5, 0), ...varint(4096),
  ];
  return section(3, body);
}

const tile = (...layers) => Uint8Array.from(layers.flat());
const WATER_TILE = tile(layer("water", [feature(SQUARE_GEOMETRY)]));

// Runs parseMvtWater and checks it threw a RangeError within `ms`.
function assertRejectedQuickly(bytes, ms = 100) {
  const start = performance.now();
  assert.throws(() => parseMvtWater(bytes), RangeError);
  const took = performance.now() - start;
  assert.ok(took < ms, `took ${took.toFixed(1)} ms (limit ${ms} ms)`);
}

describe("parseMvtWater: reads water shapes and rejects damaged tiles (CWE-125)", () => {
  // ---- Correct ----
  test("TC1.1 Correct: a water square is returned with its corners", () => {
    const result = parseMvtWater(WATER_TILE);
    assert.equal(result.extent, 4096);
    assert.deepEqual(result.water, [[SQUARE_RING]]);
    assert.deepEqual(result.wetland, []);
  });

  test("TC1.2 Correct: a landcover shape tagged class=wetland is returned as wetland", () => {
    // tags [0, 0] = key #0 ("class") has value #0 ("wetland")
    const bytes = tile(layer("landcover", [feature(SQUARE_GEOMETRY, [0, 0])], { keys: ["class"], values: ["wetland"] }));
    assert.deepEqual(parseMvtWater(bytes).wetland, [[SQUARE_RING]]);
  });

  test("TC1.3 Correct: layers other than water/landcover are ignored", () => {
    const result = parseMvtWater(tile(layer("roads", [feature(SQUARE_GEOMETRY)])));
    assert.deepEqual(result.water, []);
    assert.deepEqual(result.wetland, []);
  });

  // ---- Incorrect ----
  test("TC2.1 Incorrect: a tile cut off partway is rejected", () => {
    assertRejectedQuickly(WATER_TILE.subarray(0, WATER_TILE.length - 5));
  });

  test("TC2.2 Incorrect: junk bytes (a number that never ends) are rejected", () => {
    assertRejectedQuickly(new Uint8Array(64).fill(0xff));
  });

  test("TC2.3 Incorrect: an unknown field type is rejected", () => {
    assertRejectedQuickly(Uint8Array.from(field(1, 7))); // types 3, 4, 6, 7 don't exist
  });

  // ---- Boundary ----
  test("TC3.1 Boundary: an empty tile gives no shapes", () => {
    assert.deepEqual(parseMvtWater(new Uint8Array(0)), { extent: 4096, water: [], wetland: [] });
  });

  test("TC3.2 Boundary: a layer exactly as long as the bytes left is accepted", () => {
    // In WATER_TILE the layer's stated length is exactly the rest of the tile.
    assert.equal(parseMvtWater(WATER_TILE).water.length, 1);
  });

  test("TC3.3 Boundary: a layer one byte longer than the bytes left is rejected", () => {
    const body = WATER_TILE.subarray(2); // the layer's contents (header 1 byte + length 1 byte)
    const tooLong = Uint8Array.from([...field(3, 2), ...varint(body.length + 1), ...body]);
    assertRejectedQuickly(tooLong);
  });

  // ---- Edge (false sizes: these froze or misread with the old reader) ----
  test("TC4.1 Edge: a layer claiming 1,000,000,000 bytes is rejected quickly", () => {
    assertRejectedQuickly(Uint8Array.from([...field(3, 2), ...varint(1_000_000_000), 0, 0, 0]));
  });

  test("TC4.2 Edge: a shape claiming 500,000,000 points is rejected quickly", () => {
    const geometry = [...command(1, 500_000_000), ...varint(zigzag(10)), ...varint(zigzag(10))];
    assertRejectedQuickly(tile(layer("water", [feature(geometry)])));
  });

  test("TC4.3 Edge: tags claiming more bytes than the feature has are rejected quickly", () => {
    const parts = [...field(3, 0), ...varint(3), ...field(2, 2), ...varint(1_000_000), 0, 0];
    assertRejectedQuickly(tile(layer("water", [section(2, parts)])));
  });

  test("TC4.4 Edge: a number with too many bytes is rejected", () => {
    assertRejectedQuickly(Uint8Array.from([0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x01]));
  });

  test("TC4.5 Edge: a feature claiming to be longer than its layer is rejected", () => {
    const feat = feature(SQUARE_GEOMETRY);
    const lying = [...field(2, 2), ...varint(feat.length + 50), ...feat.slice(2)]; // length +50
    assertRejectedQuickly(tile(layer("water", [lying])));
  });
});
