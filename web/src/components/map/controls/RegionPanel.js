"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as maplibregl from "maplibre-gl";
import styles from "../Globe.module.css";
import { ndviChipColor } from "@/lib/map/heatColors";
import {
  buildBoundedRegions, wrapLng, unwrapLng, spanTooWide, ringIsSimple, pathIsSimple, placeCorner,
} from "@/lib/region";

const SOURCE_ID = "chlorosat-region";
const FILL_ID = "chlorosat-region-fill";
const LINE_ID = "chlorosat-region-line";
const DRAFT_ID = "chlorosat-region-draft";
const POINT_ID = "chlorosat-region-points";
const NAME_MAX = 40;

// [AI] Several regions at once, each with its own color on the map and in
//      the list. Chosen to stay clear of the vegetation colors and of the
//      compare view's teal and orange. Written: 2026-12-06 · Claude Opus 5.5 · requested by David
const REGION_COLORS = ["#7fb3ff", "#c58cff", "#ff8fc8", "#ffd966", "#f2f3f5"];
const MAX_REGIONS = REGION_COLORS.length;
// How close (screen pixels) a click must be to the first corner to close the outline.
const CLOSE_CLICK_PX = 14;

// warn: something was refused. Otherwise it's a tip.
const NOTICES = {
  cross: { warn: true, text: "That corner can't join the outline without lines crossing. Pick another spot." },
  wide: { warn: true, text: "An outline can't be wider than half the globe." },
  closing: { warn: true, text: "The line back to the first corner would cross the outline. Undo or move a corner, then close it again." },
  fitted: { warn: false, text: "Joined between the nearest corners so no lines cross. Drag any corner to move it." },
  closedFitted: { warn: false, text: "The last corner was moved between its nearest corners so the outline doesn't cross itself." },
  tip: { warn: false, text: "Drag a corner to move it. Click the first corner or Finish to close the outline." },
};
// A drag that moved less than this (screen pixels) still counts as a click.
const DRAG_PX = 3;

/* [AI] Purpose: Turn placed corners into the GeoJSON the map draws.
 *      Does:    Each finished region becomes a closed polygon in its own
 *               color. A draft of two or more corners becomes a line, closed
 *               once there are three. Every draft corner is its own point,
 *               all the same size (David preferred that to a larger first
 *               corner).
 *      Context: Drawn by syncRegionOverlay(). Corners are { lat, lng } with
 *               longitudes left unwrapped (see unwrapLng in region.js), so an
 *               outline across the date line is drawn the short way.
 *      Written: 2026-10-29 · Composer · requested by Lucas
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · several colored regions */
function regionFeatureCollection(draft, regions) {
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
  if (draft.length >= 2) {
    const line = draft.map((p) => [p.lng, p.lat]);
    if (draft.length >= 3) line.push(line[0]);
    features.push({
      type: "Feature",
      properties: { kind: "draft" },
      geometry: { type: "LineString", coordinates: line },
    });
  }
  draft.forEach((p, i) => {
    features.push({
      type: "Feature",
      properties: { kind: "vertex", index: i },
      geometry: { type: "Point", coordinates: [p.lng, p.lat] },
    });
  });
  return { type: "FeatureCollection", features };
}

/* [AI] Purpose: Keep one overlay on the globe for the draft and the finished regions.
 *      Does:    Creates the GeoJSON source and layers once, then replaces their
 *               data. Layers sit under place-name symbols so labels stay readable.
 *      Context: Uses the MapLibre map already created by chlorosatGlobeEngine.js.
 *               Does not change that engine.
 *      Written: 2026-10-29 · Composer · requested by Lucas
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · per-region colors */
function syncRegionOverlay(map, draft, regions) {
  if (!map.getStyle()) return;
  const data = regionFeatureCollection(draft, regions);
  const source = map.getSource(SOURCE_ID);
  if (source) {
    source.setData(data);
    return;
  }
  map.addSource(SOURCE_ID, { type: "geojson", data });
  const layers = map.getStyle().layers || [];
  const symbol = layers.find((layer) => layer.type === "symbol");
  const before = symbol && map.getLayer(symbol.id) ? symbol.id : undefined;
  map.addLayer({
    id: FILL_ID,
    type: "fill",
    source: SOURCE_ID,
    filter: ["==", ["get", "kind"], "region"],
    paint: { "fill-color": ["get", "color"], "fill-opacity": 0.22 },
  }, before);
  map.addLayer({
    id: LINE_ID,
    type: "line",
    source: SOURCE_ID,
    filter: ["==", ["get", "kind"], "region"],
    paint: { "line-color": ["get", "color"], "line-width": 2.5 },
  }, before);
  map.addLayer({
    id: DRAFT_ID,
    type: "line",
    source: SOURCE_ID,
    filter: ["==", ["get", "kind"], "draft"],
    paint: { "line-color": "#f2f3f5", "line-width": 2, "line-dasharray": [1.5, 1.5] },
  }, before);
  map.addLayer({
    id: POINT_ID,
    type: "circle",
    source: SOURCE_ID,
    filter: ["==", ["get", "kind"], "vertex"],
    paint: {
      "circle-radius": 5,
      "circle-color": "#f2f3f5",
      "circle-stroke-width": 2,
      "circle-stroke-color": "#2e9e63",
    },
  }, before);
}

function removeRegionOverlay(map) {
  if (!map.getStyle()) return;
  for (const id of [POINT_ID, DRAFT_ID, LINE_ID, FILL_ID]) {
    if (map.getLayer(id)) map.removeLayer(id);
  }
  if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
}

const nameOf = (region) => (region.name && region.name.trim()) || `Region ${region.num}`;

const fmt = (n) => n.toFixed(2);
const signed = (d) => (Math.abs(d) < 0.005 ? "±0.00" : (d > 0 ? "+" : "−") + Math.abs(d).toFixed(2));

/* [AI] Purpose: What one region shows: its average for the year on the map,
 *               or, while comparing, both years' averages and the change.
 *      Does:    (results, id, mapYear, compare) -> { text, values, change, kind, label }
 *               where kind is "loading", "empty" or "ready", values (only when
 *               ready) are the averages shown, one or two, and change (only
 *               when comparing) is the signed difference, end minus start.
 *      Written: 2026-12-06 · Claude Opus 5.5 · requested by David
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by Lucas · values, for the colored chips */
function describe(results, id, mapYear, compare) {
  if (!compare) {
    const r = results[`${id}|${mapYear}`];
    if (r === undefined) return { kind: "loading", text: "…", label: "Calculating average vegetation health" };
    if (r === null) return { kind: "empty", text: "No data", label: "No vegetation data inside this outline" };
    return {
      kind: "ready",
      text: fmt(r.mean),
      values: [r.mean],
      label: `Average vegetation health ${fmt(r.mean)} for mid-August ${r.year}. Water and missing data are left out.`,
    };
  }
  const a = results[`${id}|${compare.start}`];
  const b = results[`${id}|${compare.end}`];
  if (a === undefined || b === undefined) return { kind: "loading", text: "…", label: "Calculating average vegetation health for both years" };
  if (a === null || b === null) return { kind: "empty", text: "No data", label: "No vegetation data inside this outline for one of the years" };
  // From the rounded values, so the change always matches the two numbers shown.
  const change = Number(fmt(b.mean)) - Number(fmt(a.mean));
  return {
    kind: "ready",
    text: `${fmt(a.mean)} → ${fmt(b.mean)}`,
    values: [a.mean, b.mean],
    change,
    label: `Average vegetation health ${fmt(a.mean)} in ${compare.start} and ${fmt(b.mean)} in ${compare.end}, a change of ${signed(change)}. Water and missing data are left out.`,
  };
}

/* [AI] Purpose: Show a region's average(s) so the color says how green it is
 *               before you read the number: 0.1 sits on a red chip, 0.7 on green.
 *      Does:    info from describe() -> one chip, or "chip → chip" while
 *               comparing years. Each chip is filled with the map's NDVI color
 *               for that value (ndviChipColor). Loading / no data / editing
 *               show their plain text instead.
 *      Context: Used by the region list and RegionLabel, so both match.
 *      Written: 2026-12-07 · Claude Opus 5.5 · requested by Lucas */
function AverageValue({ info }) {
  if (info.kind !== "ready" || !info.values) return info.text;
  return info.values.map((value, i) => {
    const color = ndviChipColor(value);
    return (
      <span key={i} className={styles.ndviChipGroup}>
        {i > 0 && <span className={styles.ndviArrow}>→</span>}
        <span className={styles.ndviChip} style={{ background: color.background, color: color.text }}>
          {fmt(value)}
        </span>
      </span>
    );
  });
}

/* [AI] Purpose: A small card floating above each finished region on the
 *               globe, showing its average green score, so the number sits
 *               right next to the area it describes.
 *      Does:    Pins a MapLibre Marker at the top-centre of the region's
 *               bounding box (highest corner, halfway between its west and
 *               east edges) and draws the card into it with createPortal.
 *               `info` is what describe() returns, so the card always shows
 *               the same numbers as the region list.
 *      Context: Clicks pass through the card (pointer-events: none in
 *               .regionLabel), so it never blocks drawing or panning. It is
 *               aria-hidden: the region list already announces the same values.
 *               Longitudes in region.points are unwrapped (see unwrapLng), so
 *               the centre of an outline across the date line is still right.
 *      Written: 2026-12-07 · Claude Opus 5.5 · requested by Lucas */
function RegionLabel({ map, region, info }) {
  // The element MapLibre moves around the globe. Made once per label.
  const [element] = useState(() => {
    const div = document.createElement("div");
    div.className = styles.regionLabel;
    div.setAttribute("aria-hidden", "true");
    return div;
  });

  const lngs = region.points.map((p) => p.lng);
  const lng = wrapLng((Math.min(...lngs) + Math.max(...lngs)) / 2);
  const lat = Math.max(...region.points.map((p) => p.lat));

  useEffect(() => {
    const marker = new maplibregl.Marker({ element, anchor: "bottom", offset: [0, -6] })
      .setLngLat([lng, lat])
      .addTo(map);
    return () => marker.remove();
  }, [map, element, lng, lat]);

  return createPortal(
    <div className={styles.regionLabelCard} style={{ borderColor: region.color }}>
      <span className={styles.regionDot} style={{ background: region.color }} />
      <span className={styles.regionLabelName}>{nameOf(region)}</span>
      <span className={styles.regionValue}>
        {info.kind === "ready" && info.change === undefined && <span className={styles.regionAvg}>Avg</span>}
        <AverageValue info={info} />
      </span>
      {info.change !== undefined && (
        <span className={`${styles.regionChange} ${changeClassOf(info.change)}`}>{signed(info.change)}</span>
      )}
    </div>,
    element,
  );
}

/* [AI] Purpose: The CSS class for a change value: gain, loss or (under
 *               ±0.005, which rounds to ±0.00) flat. Shared by the list and
 *               the map label. Written: 2026-12-07 · Claude Opus 5.5 · requested by Lucas */
function changeClassOf(change) {
  if (change === undefined) return "";
  if (Math.abs(change) < 0.005) return styles.regionChangeFlat;
  return change > 0 ? styles.regionChangeGain : styles.regionChangeLoss;
}

/* [AI] Purpose: The control for outlining regions on the globe.
 *      Does:    A polygon icon starts drawing. Map clicks add corners; a
 *               corner that would make the outline cross itself, or make it
 *               wider than half the globe, is refused with a short message.
 *               Edges across the date line go the short way. Clicking the
 *               first corner or Finish closes the outline,
 *               unless the closing line would cross it. Undo drops the last
 *               corner, Clear drops them all.
 *               Up to five finished regions are kept at once, each in its own
 *               color, listed with their average vegetation value for the
 *               year on the map. While Compare years is on (`compare` =
 *               { start, end }), each lists both years' averages and the
 *               change between them. Averages are worked out one at a time
 *               and remembered, so moving back to a year is instant.
 *      Context: Sits in the Data menu (DataMenu.js) on desktop and above the
 *               legend on phones. buildBoundedRegions() and the outline
 *               checks live in src/lib/region.js; the averages come from the
 *               engine's averageNdvi(points, year).
 *      Written: 2026-10-29 · Composer · requested by Lucas
 *      Edited:  2026-10-29 · Composer · requested by Lucas · icon button, hide the empty point count
 *      Edited:  2026-10-29 · Composer · requested by Lucas · map clicks form a region
 *      Edited:  2026-10-29 · Composer · requested by Lucas · show the average vegetation inside a finished region
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · moved into the Data menu (DataMenu.js)
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · no self-crossing or
 *               wrap-around outlines, several regions, both compared years
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · a corner that would
 *               cross is fitted between its nearest corners (placeCorner)
 *               instead of refused; corners can be dragged while drawing
 *               (a move that would cross is ignored); Edit reopens a
 *               finished region for adjusting
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · a region keeps its
 *               number, color and place in the list for good (also while and
 *               after being edited), so Edit always opens the one you picked;
 *               cancelling an edit leaves the region as it was
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by David · the outline icon became
 *               a labeled "+ Add region" button ("Cancel" while drawing), so
 *               it's clear what it does
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by David · regions can be named
 *               (click the name); on desktop the list of regions sits right
 *               under the Data menu's header (listTarget), so it stays in
 *               view with the menu closed; neater pencil and × buttons;
 *               "Avg" in front of each average
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by Lucas · a label card
 *               above each finished region on the globe (RegionLabel)
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by Lucas · each average sits on
 *               a chip in the map's NDVI color (AverageValue) */
/* [AI] onStatusChange (optional): reports { drawing, readout } up to MapApp
 *      whenever either changes - drawing keeps the Data menu open while
 *      corners are being placed, and readout (e.g. "Avg 0.50", "Change +0.06"
 *      or "3 regions"; null with no regions) appears in the menu's collapsed row. */
/* [AI] listTarget (optional): a page element to show the list of regions in
 *      instead of under the button (React's createPortal keeps it part of
 *      this component). MapApp passes the Data menu's slot under its header on
 *      desktop, and nothing on phones. onStatusChange also reports `count`,
 *      the number of regions. Edited: 2026-12-07 · Claude Opus 5.5 · requested by David */
export default function RegionPanel({ engine, mapYear, compare = null, onStatusChange, listTarget = null }) {
  const [drawing, setDrawing] = useState(false);
  const [points, setPoints] = useState([]);
  const [regions, setRegions] = useState([]);
  // `${regionId}|${year}` -> stats from averageNdvi, or null for no data.
  const [results, setResults] = useState({});
  const [notice, setNotice] = useState(null);
  const nextIdRef = useRef(1);
  // The region being edited, if any: it stays in the list (marked
  // "Editing") and off the map until its outline is finished or cancelled.
  const [editingId, setEditingId] = useState(null);
  // The region whose name is being typed, if any.
  const [renamingId, setRenamingId] = useState(null);
  const editingRef = useRef(null);
  const pendingRef = useRef(new Set());
  // When the last real drag ended, so the click that follows it is ignored.
  const draggedAtRef = useRef(0);
  const pointsRef = useRef(points);
  useEffect(() => {
    pointsRef.current = points;
  });

  const years = compare ? [compare.start, compare.end] : [mapYear];
  const yearsKey = years.join(",");

  // Work out any missing averages, one at a time (each reads several NASA tiles).
  useEffect(() => {
    if (!engine || !engine.averageNdvi) return;
    const todo = [];
    for (const region of regions) {
      for (const year of yearsKey.split(",")) {
        const key = `${region.id}|${year}`;
        if (!(key in results) && !pendingRef.current.has(key)) todo.push({ key, region, year });
      }
    }
    if (todo.length === 0) return;
    todo.forEach(({ key }) => pendingRef.current.add(key));
    (async () => {
      for (const { key, region, year } of todo) {
        let result = null;
        try {
          result = await engine.averageNdvi(region.flat, year);
        } catch {
          result = null;
        }
        pendingRef.current.delete(key);
        setResults((prev) => ({ ...prev, [key]: result }));
      }
    })();
  }, [engine, regions, yearsKey, results]);

  function finishRegion() {
    let pts = pointsRef.current;
    if (pts.length < 3) return;
    // If the line back to the first corner would cross, fit the last corner
    // in between its nearest ones instead (the bow tie case).
    let fitted = false;
    if (!ringIsSimple(pts)) {
      const fixed = placeCorner(pts.slice(0, -1), pts[pts.length - 1], { closed: true });
      if (!fixed) {
        setNotice("closing");
        return;
      }
      pts = fixed;
      fitted = true;
    }
    const flat = pts.map((p) => ({ lat: p.lat, lng: wrapLng(p.lng) }));
    let built = null;
    try {
      built = buildBoundedRegions(flat);
    } catch {
      return;
    }
    if (!built) return;
    // A fresh id either way, so averages for the old shape are never reused.
    const id = nextIdRef.current++;
    const editing = editingRef.current;
    setRegions((current) => {
      if (editing !== null && current.some((r) => r.id === editing)) {
        return current.map((r) => (r.id === editing ? { ...r, id, points: pts, flat } : r));
      }
      // A new region takes the lowest free number, and that number's color.
      const used = new Set(current.map((r) => r.num));
      let num = 1;
      while (used.has(num)) num++;
      const region = { id, num, name: "", color: REGION_COLORS[(num - 1) % REGION_COLORS.length], points: pts, flat };
      return [...current, region].sort((a, b) => a.num - b.num);
    });
    editingRef.current = null;
    setEditingId(null);
    setPoints([]);
    setDrawing(false);
    setNotice(fitted ? "closedFitted" : null);
  }

  useEffect(() => {
    const map = engine && engine.map;
    if (!map || !drawing) return undefined;
    function onClick(event) {
      if (Date.now() - draggedAtRef.current < 300) return;
      const current = pointsRef.current;
      if (event.point) {
        // Clicking the first corner closes the outline.
        if (current.length >= 3) {
          const first = map.project([current[0].lng, current[0].lat]);
          if (Math.hypot(first.x - event.point.x, first.y - event.point.y) <= CLOSE_CLICK_PX) {
            finishRegion();
            return;
          }
        }
        // A click on another corner is the start of a drag, not a new corner.
        if (map.getLayer(POINT_ID)) {
          const { x, y } = event.point;
          if (map.queryRenderedFeatures([[x - 2, y - 2], [x + 2, y + 2]], { layers: [POINT_ID] }).length) return;
        }
      }
      const prev = current[current.length - 1];
      const next = { lat: event.lngLat.lat, lng: prev ? unwrapLng(event.lngLat.lng, prev.lng) : wrapLng(event.lngLat.lng) };
      const placed = placeCorner(current, next);
      if (!placed) {
        setNotice("cross");
        return;
      }
      if (spanTooWide(placed)) {
        setNotice("wide");
        return;
      }
      setNotice(placed[placed.length - 1] === next ? null : "fitted");
      pointsRef.current = placed;
      setPoints(placed);
    }
    map.on("click", onClick);
    const canvas = map.getCanvas();
    const previousCursor = canvas.style.cursor;
    canvas.style.cursor = "crosshair";
    return () => {
      map.off("click", onClick);
      canvas.style.cursor = previousCursor;
    };
  }, [engine, drawing]);

  // Dragging a corner while drawing. A move that would make lines cross (or
  // the outline wider than half the globe) is ignored, so the corner stops
  // at the last spot that worked.
  useEffect(() => {
    const map = engine && engine.map;
    if (!map || !drawing) return undefined;
    const canvas = map.getCanvas();
    let dragIndex = null;
    let start = null;
    let moved = false;
    function onMove(e) {
      if (dragIndex === null) return;
      if (!moved && start && e.point && Math.hypot(e.point.x - start.x, e.point.y - start.y) < DRAG_PX) return;
      moved = true;
      const current = pointsRef.current;
      const old = current[dragIndex];
      if (!old) return;
      const next = current.map((p, i) => (i === dragIndex ? { lat: e.lngLat.lat, lng: unwrapLng(e.lngLat.lng, old.lng) } : p));
      if (!pathIsSimple(next) || spanTooWide(next)) return;
      pointsRef.current = next;
      setPoints(next);
    }
    function onUp() {
      if (dragIndex === null) return;
      dragIndex = null;
      if (moved) {
        draggedAtRef.current = Date.now();
        setNotice(null);
      }
      canvas.style.cursor = "crosshair";
      map.off("mousemove", onMove);
      map.off("touchmove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("touchend", onUp);
    }
    function onDown(e) {
      const f = e.features && e.features[0];
      if (!f) return;
      e.preventDefault(); // stops the map from panning instead
      dragIndex = Number(f.properties.index);
      start = e.point;
      moved = false;
      canvas.style.cursor = "grabbing";
      map.on("mousemove", onMove);
      map.on("touchmove", onMove);
      document.addEventListener("mouseup", onUp);
      document.addEventListener("touchend", onUp);
    }
    const onEnter = () => { if (dragIndex === null) canvas.style.cursor = "move"; };
    const onLeave = () => { if (dragIndex === null) canvas.style.cursor = "crosshair"; };
    map.on("mousedown", POINT_ID, onDown);
    map.on("touchstart", POINT_ID, onDown);
    map.on("mouseenter", POINT_ID, onEnter);
    map.on("mouseleave", POINT_ID, onLeave);
    return () => {
      onUp();
      map.off("mousedown", POINT_ID, onDown);
      map.off("touchstart", POINT_ID, onDown);
      map.off("mouseenter", POINT_ID, onEnter);
      map.off("mouseleave", POINT_ID, onLeave);
    };
  }, [engine, drawing]);

  useEffect(() => {
    const map = engine && engine.map;
    if (!map) return undefined;
    let cancelled = false;
    const draw = () => {
      if (!cancelled) syncRegionOverlay(map, points, regions.filter((r) => r.id !== editingId));
    };
    if (map.isStyleLoaded()) draw();
    else map.once("idle", draw);
    return () => {
      cancelled = true;
      map.off("idle", draw);
    };
  }, [engine, points, regions, editingId]);



  useEffect(() => {
    const map = engine && engine.map;
    if (!map) return undefined;
    return () => removeRegionOverlay(map);
  }, [engine]);

  // Cancelling an edit leaves that region exactly as it was.
  function cancelDrawing() {
    editingRef.current = null;
    setEditingId(null);
    setPoints([]);
    setDrawing(false);
    setNotice(null);
  }

  function removeRegion(id) {
    setRegions((current) => current.filter((r) => r.id !== id));
  }

  // Reopens a finished region as a draft, corners and all, to adjust it.
  function editRegion(region) {
    if (drawing) return;
    editingRef.current = region.id;
    setEditingId(region.id);
    pointsRef.current = region.points;
    setPoints(region.points);
    setNotice(null);
    setDrawing(true);
  }

  function renameRegion(id, name) {
    setRegions((current) => current.map((r) => (r.id === id ? { ...r, name: name.trim().slice(0, NAME_MAX) } : r)));
    setRenamingId(null);
  }

  // Starting a new outline clears an old message.
  function startDrawing() {
    setNotice(null);
    setDrawing(true);
  }

  // The one-line summary for the Data menu's collapsed row.
  let readout = null;
  if (regions.length > 1) {
    readout = `${regions.length} regions`;
  } else if (regions.length === 1) {
    const d = describe(results, regions[0].id, mapYear, compare);
    if (d.kind === "loading") readout = "Avg …";
    else if (d.kind === "empty") readout = "No data";
    else readout = compare ? `Change ${signed(d.change)}` : `Avg ${d.text}`;
  }
  const count = regions.length;
  useEffect(() => {
    if (onStatusChange) onStatusChange({ drawing, readout, count });
  }, [onStatusChange, drawing, readout, count]);

  const full = regions.length >= MAX_REGIONS;
  const editingNum = editingId === null ? null : (regions.find((r) => r.id === editingId) || {}).num;
  const shownNotice = notice || (drawing && points.length >= 2 ? "tip" : null);
  const open = drawing || regions.length > 0 || shownNotice;

  const regionList = regions.length > 0 ? (
      <ul className={styles.regionList}>
        {regions.map((region) => {
          const n = region.num;
          const isEditing = region.id === editingId;
          const d = isEditing
            ? { kind: "editing", text: "Editing…", label: `${nameOf(region)} is being edited` }
            : describe(results, region.id, mapYear, compare);
          const changeClass = changeClassOf(d.change);
          return (
            <li
              key={region.num}
              className={`${styles.regionRow} ${isEditing ? styles.regionRowEditing : ""} ${compare ? styles.regionRowCompare : ""}`}
              title={d.label}
            >
              <span className={styles.regionDot} style={{ background: region.color }} aria-hidden="true" />
              {renamingId === region.id ? (
                <input
                  className={styles.regionNameInput}
                  defaultValue={region.name}
                  placeholder={`Region ${n}`}
                  maxLength={NAME_MAX}
                  aria-label={`Name for region ${n}`}
                  autoFocus
                  onFocus={(e) => e.target.select()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") renameRegion(region.id, e.currentTarget.value);
                    if (e.key === "Escape") setRenamingId(null);
                  }}
                  onBlur={(e) => renameRegion(region.id, e.currentTarget.value)}
                />
              ) : (
                <button
                  type="button"
                  className={styles.regionName}
                  title="Click to rename"
                  aria-label={`${nameOf(region)}. Click to rename.`}
                  onClick={() => setRenamingId(region.id)}
                >
                  {nameOf(region)}
                </button>
              )}
              <span className={styles.regionValue} role="status" aria-label={`${nameOf(region)}: ${d.label}`}>
                {d.kind === "ready" && <span className={styles.regionAvg} aria-hidden="true">Avg</span>}
                <AverageValue info={d} />
              </span>
              {d.change !== undefined && (
                <span className={`${styles.regionChange} ${changeClass}`}>{signed(d.change)}</span>
              )}
              <button
                type="button"
                className={styles.regionRemove}
                aria-label={`Edit ${nameOf(region)}`}
                title={drawing ? "Finish the outline you're drawing first" : "Move this region's corners"}
                disabled={drawing}
                onClick={() => editRegion(region)}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M14.5 5.5l3 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
              <button
                type="button"
                className={styles.regionRemove}
                aria-label={`Remove ${nameOf(region)}`}
                title="Remove this region"
                disabled={isEditing}
                onClick={() => removeRegion(region.id)}
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
                </svg>
              </button>
            </li>
          );
        })}
      </ul>
  ) : null;

  return (
    <div className={`${styles.regionPanel} ${open ? styles.regionPanelOpen : ""}`}>
      <div className={styles.regionTop}>
        <button
          type="button"
          className={styles.regionToggle}
          aria-expanded={drawing}
          aria-controls="region-draw-panel"
          aria-label={drawing ? (editingNum ? `Cancel editing region ${editingNum}` : "Cancel drawing") : "Add region"}
          disabled={!drawing && full}
          title={
            drawing
              ? "Cancel drawing"
              : full
                ? `Up to ${MAX_REGIONS} regions at a time. Remove one to draw another.`
                : "Click the map to place corners. Click the first corner or Finish to close the outline."
          }
          onClick={() => (drawing ? cancelDrawing() : startDrawing())}
        >
          {drawing ? (
            <>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M6 6 L18 18 M18 6 L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
              Cancel
            </>
          ) : (
            <>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 4 V20 M4 12 H20" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
              </svg>
              Add region
            </>
          )}
        </button>
        {drawing && (
          <div id="region-draw-panel" className={styles.regionDraw}>
            {points.length > 0 && (
              <span className={styles.regionCount}>
                {points.length === 1 ? "1 point" : `${points.length} points`}
              </span>
            )}
            <button
              type="button"
              className={styles.regionButton}
              disabled={points.length === 0}
              onClick={() => {
                setPoints((current) => current.slice(0, -1));
                setNotice(null);
              }}
            >
              Undo
            </button>
            <button
              type="button"
              className={styles.regionButton}
              disabled={points.length === 0}
              onClick={() => {
                setPoints([]);
                setNotice(null);
              }}
            >
              Clear
            </button>
            <button
              type="button"
              className={styles.regionButton}
              disabled={points.length < 3}
              onClick={finishRegion}
            >
              Finish
            </button>
          </div>
        )}
        {!drawing && regions.length > 1 && (
          <button type="button" className={`${styles.regionButton} ${styles.regionClearAll}`} onClick={() => setRegions([])}>
            Clear all
          </button>
        )}
      </div>
      {shownNotice && (
        <p
          className={`${styles.regionNotice} ${NOTICES[shownNotice].warn ? "" : styles.regionNoticeTip}`}
          role="status"
        >
          {NOTICES[shownNotice].text}
        </p>
      )}
      {listTarget ? (regionList && createPortal(regionList, listTarget)) : regionList}
      {/* A label above each finished region on the globe (hidden while it's being edited). */}
      {engine && engine.map && regions
        .filter((region) => region.id !== editingId)
        .map((region) => (
          <RegionLabel
            key={region.num}
            map={engine.map}
            region={region}
            info={describe(results, region.id, mapYear, compare)}
          />
        ))}
    </div>
  );
}
