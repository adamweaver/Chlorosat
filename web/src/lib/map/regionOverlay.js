/* The drawn regions on the globe: finished outlines, the outline being drawn,
 * and its corner dots. All of it lives in one GeoJSON source; each feature has
 * a `kind` ("region", "draft" or "vertex") and each layer draws one kind.
 *
 * Moved out of RegionPanel.js so the panel only holds the region tool's
 * state and story. Uses the MapLibre map chlorosatGlobeEngine.js created;
 * does not change that engine.
 */

const SOURCE_ID = "chlorosat-region";

// The corner dots. Exported so the drawing code can tell when the pointer is on one.
export const CORNER_LAYER_ID = "chlorosat-region-points";

// Drawn bottom to top. Each layer shows one `kind` of feature.
const LAYERS = [
  {
    id: "chlorosat-region-fill",
    type: "fill",
    kind: "region",
    paint: { "fill-color": ["get", "color"], "fill-opacity": 0.22 },
  },
  {
    id: "chlorosat-region-line",
    type: "line",
    kind: "region",
    paint: { "line-color": ["get", "color"], "line-width": 2.5 },
  },
  {
    id: "chlorosat-region-draft",
    type: "line",
    kind: "draft",
    paint: { "line-color": "#f2f3f5", "line-width": 2, "line-dasharray": [1.5, 1.5] },
  },
  {
    id: CORNER_LAYER_ID,
    type: "circle",
    kind: "vertex",
    paint: {
      "circle-radius": 5,
      "circle-color": "#f2f3f5",
      "circle-stroke-width": 2,
      "circle-stroke-color": "#2e9e63",
    },
  },
];

/* [AI] Purpose: Turn the corners on screen into the GeoJSON the map draws.
 *      Does:    Each finished region becomes a closed polygon in its own
 *               color. A draft of two or more corners becomes a line, closed
 *               once there are three. Every draft corner is its own point,
 *               all the same size (David preferred that to a larger first
 *               corner).
 *      Context: Corners are { lat, lng } with longitudes left unwrapped (see
 *               unwrapLng in region.js), so an outline across the date line
 *               is drawn the short way.
 *      Written: 2026-10-29 · Composer · requested by Lucas
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · several colored regions
 *      Edited:  2026-12-08 · Claude Opus 5.5 · requested by Lucas · moved here from RegionPanel.js */
function toGeoJson(draftCorners, regions) {
  const features = [];
  for (const region of regions) {
    const ring = region.points.map((p) => [p.lng, p.lat]);
    ring.push(ring[0]);
    features.push({
      type: "Feature",
      properties: { kind: "region", color: region.color },
      geometry: { type: "Polygon", coordinates: [ring] },
    });
  }
  if (draftCorners.length >= 2) {
    const line = draftCorners.map((p) => [p.lng, p.lat]);
    if (draftCorners.length >= 3) line.push(line[0]);
    features.push({
      type: "Feature",
      properties: { kind: "draft" },
      geometry: { type: "LineString", coordinates: line },
    });
  }
  draftCorners.forEach((p, index) => {
    features.push({
      type: "Feature",
      properties: { kind: "vertex", index },
      geometry: { type: "Point", coordinates: [p.lng, p.lat] },
    });
  });
  return { type: "FeatureCollection", features };
}

/* [AI] Purpose: Show the current regions and draft on the globe.
 *      Does:    The first call adds the source and the LAYERS; later calls
 *               only replace the data. Layers go under the first place-name
 *               (symbol) layer so labels stay readable on top.
 *      Written: 2026-10-29 · Composer · requested by Lucas
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · per-region colors
 *      Edited:  2026-12-08 · Claude Opus 5.5 · requested by Lucas · moved here; layers come from the LAYERS list */
export function drawRegionOverlay(map, draftCorners, regions) {
  if (!map.getStyle()) return;
  const data = toGeoJson(draftCorners, regions);

  const source = map.getSource(SOURCE_ID);
  if (source) {
    source.setData(data);
    return;
  }

  map.addSource(SOURCE_ID, { type: "geojson", data });
  const firstLabelLayer = (map.getStyle().layers || []).find((layer) => layer.type === "symbol");
  const beforeId = firstLabelLayer && map.getLayer(firstLabelLayer.id) ? firstLabelLayer.id : undefined;
  for (const { id, type, kind, paint } of LAYERS) {
    map.addLayer({ id, type, source: SOURCE_ID, filter: ["==", ["get", "kind"], kind], paint }, beforeId);
  }
}

// Takes the layers (top first) and the source off the map.
export function removeRegionOverlay(map) {
  if (!map.getStyle()) return;
  for (const { id } of [...LAYERS].reverse()) {
    if (map.getLayer(id)) map.removeLayer(id);
  }
  if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
}
