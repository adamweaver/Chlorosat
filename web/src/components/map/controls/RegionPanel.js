"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "../Globe.module.css";
import { buildBoundedRegions, wrapLng, ringIsSimple, placeCorner } from "@/lib/region";
import { drawRegionOverlay, removeRegionOverlay } from "@/lib/map/regionOverlay";
import { averageKey, describeAverage, formatChange } from "./RegionAverage";
import RegionRow, { regionDisplayName } from "./RegionRow";
import RegionLabel from "./RegionLabel";
import useOutlineDrawing from "./useOutlineDrawing";

// [AI] Several regions at once, each with its own color on the map and in
//      the list. Chosen to stay clear of the vegetation colors and of the
//      compare view's teal and orange. Written: 2026-12-06 · Claude Opus 5.5 · requested by David
const REGION_COLORS = ["#7fb3ff", "#c58cff", "#ff8fc8", "#ffd966", "#f2f3f5"];
const MAX_REGIONS = REGION_COLORS.length;

// warn: something was refused. Otherwise it's a tip.
const NOTICES = {
  cross: { warn: true, text: "That corner can't join the outline without lines crossing. Pick another spot." },
  wide: { warn: true, text: "An outline can't be wider than half the globe." },
  closing: { warn: true, text: "The line back to the first corner would cross the outline. Undo or move a corner, then close it again." },
  fitted: { warn: false, text: "Joined between the nearest corners so no lines cross. Drag any corner to move it." },
  closedFitted: { warn: false, text: "The last corner was moved between its nearest corners so the outline doesn't cross itself." },
  tip: { warn: false, text: "Drag a corner to move it. Click the first corner or Finish to close the outline." },
};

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
 *               a chip in the map's NDVI color (AverageValue)
 *      Edited:  2026-12-08 · Claude Opus 5.5 · requested by Lucas · readability cleanup:
 *               the map overlay, drawing clicks/drags, list row, map card and
 *               average wording moved to their own files (see imports), so
 *               this component reads as the region tool's story */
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
  const map = engine ? engine.map : null;
  const [drawing, setDrawing] = useState(false);
  const [points, setPoints] = useState([]);
  const [regions, setRegions] = useState([]);
  const [notice, setNotice] = useState(null);
  // The region being edited, if any: it stays in the list (marked
  // "Editing") and off the map until its outline is finished or cancelled.
  const [editingId, setEditingId] = useState(null);
  const nextIdRef = useRef(1);

  const years = compare ? [compare.start, compare.end] : [mapYear];
  const averages = useRegionAverages(engine, regions, years);
  // The region being edited is drawn as the draft instead.
  const regionsOnMap = useMemo(() => regions.filter((region) => region.id !== editingId), [regions, editingId]);
  useRegionOverlay(map, points, regionsOnMap);
  useOutlineDrawing({
    map,
    drawing,
    corners: points,
    setCorners: setPoints,
    onNotice: setNotice,
    onClose: finishRegion,
  });

  // --- Drawing an outline -------------------------------------------------

  function startDrawing() {
    setNotice(null); // a new outline clears an old message
    setDrawing(true);
  }

  // Reopens a finished region as a draft, corners and all, to adjust it.
  function editRegion(region) {
    if (drawing) return;
    setEditingId(region.id);
    setPoints(region.points);
    setNotice(null);
    setDrawing(true);
  }

  // Cancelling an edit leaves that region exactly as it was.
  function cancelDrawing() {
    stopDrawing(null);
  }

  function stopDrawing(nextNotice) {
    setEditingId(null);
    setPoints([]);
    setDrawing(false);
    setNotice(nextNotice);
  }

  // Closes the outline (Finish button, or a click on the first corner) and
  // saves it as a new region, or as the new shape of the one being edited.
  function finishRegion(corners = points) {
    if (corners.length < 3) return;

    // If the line back to the first corner would cross, fit the last corner
    // in between its nearest ones instead (the bow tie case).
    let outline = corners;
    if (!ringIsSimple(outline)) {
      outline = placeCorner(corners.slice(0, -1), corners[corners.length - 1], { closed: true });
      if (!outline) {
        setNotice("closing");
        return;
      }
    }
    const wasFitted = outline !== corners;

    // buildBoundedRegions() and the engine want ordinary -180..180 longitudes.
    const flat = outline.map((corner) => ({ lat: corner.lat, lng: wrapLng(corner.lng) }));
    let built = null;
    try {
      built = buildBoundedRegions(flat);
    } catch {
      return;
    }
    if (!built) return;

    // A fresh id either way, so averages for the old shape are never reused.
    const id = nextIdRef.current++;
    setRegions((current) => {
      if (editingId !== null && current.some((region) => region.id === editingId)) {
        return current.map((region) => (region.id === editingId ? { ...region, id, points: outline, flat } : region));
      }
      return addRegion(current, { id, points: outline, flat });
    });
    stopDrawing(wasFitted ? "closedFitted" : null);
  }

  // --- Finished regions ---------------------------------------------------

  function renameRegion(id, name) {
    setRegions((current) => current.map((region) => (region.id === id ? { ...region, name } : region)));
  }

  function removeRegion(id) {
    setRegions((current) => current.filter((region) => region.id !== id));
  }

  // --- The Data menu's one-line summary -----------------------------------

  const readout = summarize(regions, averages, years);
  const count = regions.length;
  useEffect(() => {
    if (onStatusChange) onStatusChange({ drawing, readout, count });
  }, [onStatusChange, drawing, readout, count]);

  // --- What's on screen ---------------------------------------------------

  const isFull = regions.length >= MAX_REGIONS;
  const editingRegion = regions.find((region) => region.id === editingId);
  const shownNotice = notice || (drawing && points.length >= 2 ? "tip" : null);
  const isOpen = drawing || regions.length > 0 || shownNotice;

  let toggleLabel = "Add region";
  let toggleTitle = "Click the map to place corners. Click the first corner or Finish to close the outline.";
  if (drawing) {
    toggleLabel = editingRegion ? `Cancel editing region ${editingRegion.num}` : "Cancel drawing";
    toggleTitle = "Cancel drawing";
  } else if (isFull) {
    toggleTitle = `Up to ${MAX_REGIONS} regions at a time. Remove one to draw another.`;
  }

  const regionList = regions.length > 0 && (
    <ul className={styles.regionList}>
      {regions.map((region) => {
        const isEditing = region.id === editingId;
        const info = isEditing
          ? { kind: "editing", text: "Editing…", label: `${regionDisplayName(region)} is being edited` }
          : describeAverage(averages, region.id, years);
        return (
          <RegionRow
            key={region.num}
            region={region}
            info={info}
            isEditing={isEditing}
            comparing={Boolean(compare)}
            canEdit={!drawing}
            onRename={(name) => renameRegion(region.id, name)}
            onEdit={() => editRegion(region)}
            onRemove={() => removeRegion(region.id)}
          />
        );
      })}
    </ul>
  );

  return (
    <div className={`${styles.regionPanel} ${isOpen ? styles.regionPanelOpen : ""}`}>
      <div className={styles.regionTop}>
        <button
          type="button"
          className={styles.regionToggle}
          aria-expanded={drawing}
          aria-controls="region-draw-panel"
          aria-label={toggleLabel}
          disabled={!drawing && isFull}
          title={toggleTitle}
          onClick={drawing ? cancelDrawing : startDrawing}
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
              onClick={() => finishRegion()}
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
      {/* A card above each finished region on the globe (hidden while it's being edited). */}
      {map && regionsOnMap.map((region) => (
        <RegionLabel
          key={region.num}
          map={map}
          region={region}
          info={describeAverage(averages, region.id, years)}
        />
      ))}
    </div>
  );
}

/* [AI] Purpose: Add a new region to the list.
 *      Does:    It takes the lowest free number (so removing Region 2 frees
 *               "2" and its color) and the list stays sorted by number.
 *      Written: 2026-12-06 · Claude Opus 5.5 · requested by David (inside finishRegion)
 *      Edited:  2026-12-08 · Claude Opus 5.5 · requested by Lucas · own function */
function addRegion(regions, { id, points, flat }) {
  const usedNumbers = new Set(regions.map((region) => region.num));
  let num = 1;
  while (usedNumbers.has(num)) num++;
  const color = REGION_COLORS[(num - 1) % REGION_COLORS.length];
  const region = { id, num, name: "", color, points, flat };
  return [...regions, region].sort((a, b) => a.num - b.num);
}

/* [AI] Purpose: The one-line summary in the Data menu's collapsed row.
 *      Does:    "3 regions", or for a single region "Avg 0.50" /
 *               "Change +0.06" / "Avg …" / "No data". null with no regions.
 *      Written: 2026-12-06 · Claude Opus 5.5 · requested by David (inside RegionPanel)
 *      Edited:  2026-12-08 · Claude Opus 5.5 · requested by Lucas · own function */
function summarize(regions, averages, years) {
  if (regions.length === 0) return null;
  if (regions.length > 1) return `${regions.length} regions`;
  const info = describeAverage(averages, regions[0].id, years);
  if (info.kind === "loading") return "Avg …";
  if (info.kind === "empty") return "No data";
  return info.change !== undefined ? `Change ${formatChange(info.change)}` : `Avg ${info.text}`;
}

/* [AI] Purpose: Work out each region's average vegetation for the shown
 *               year(s), and remember them so moving back to a year is instant.
 *      Does:    (engine, regions, years) -> averages, an object keyed by
 *               averageKey(regionId, year): the stats from
 *               engine.averageNdvi(), or null for no data. Missing averages
 *               are worked out one at a time, since each reads several NASA
 *               tiles.
 *      Context: pending holds the keys already being worked out, so a
 *               re-render never starts the same one twice.
 *      Written: 2026-10-29 · Composer · requested by Lucas
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · several regions, both compared years
 *      Edited:  2026-12-08 · Claude Opus 5.5 · requested by Lucas · own hook */
function useRegionAverages(engine, regions, years) {
  const [averages, setAverages] = useState({});
  const pendingRef = useRef(new Set());
  // A string, so the effect below only re-runs when the years really change.
  const yearsKey = years.join(",");

  useEffect(() => {
    if (!engine || !engine.averageNdvi) return;
    const todo = [];
    for (const region of regions) {
      for (const year of yearsKey.split(",")) {
        const key = averageKey(region.id, year);
        if (!(key in averages) && !pendingRef.current.has(key)) todo.push({ key, region, year });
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
          result = null; // shown as "No data"
        }
        pendingRef.current.delete(key);
        setAverages((previous) => ({ ...previous, [key]: result }));
      }
    })();
  }, [engine, regions, yearsKey, averages]);

  return averages;
}

/* [AI] Purpose: Keep the globe's outline overlay in step with the draft and
 *               the finished regions, and take it away when the panel goes.
 *      Does:    Redraws whenever the corners or regions change, waiting for
 *               the map style to load if it hasn't yet.
 *      Context: The drawing itself is in src/lib/map/regionOverlay.js.
 *      Written: 2026-10-29 · Composer · requested by Lucas
 *      Edited:  2026-12-08 · Claude Opus 5.5 · requested by Lucas · own hook */
function useRegionOverlay(map, draftCorners, regions) {
  useEffect(() => {
    if (!map) return undefined;
    let cancelled = false;
    const draw = () => {
      if (!cancelled) drawRegionOverlay(map, draftCorners, regions);
    };
    if (map.isStyleLoaded()) draw();
    else map.once("idle", draw);
    return () => {
      cancelled = true;
      map.off("idle", draw);
    };
  }, [map, draftCorners, regions]);

  useEffect(() => {
    if (!map) return undefined;
    return () => removeRegionOverlay(map);
  }, [map]);
}
