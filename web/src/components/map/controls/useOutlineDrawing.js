"use client";

import { useEffect, useRef } from "react";
import { wrapLng, unwrapLng, spanTooWide, pathIsSimple, placeCorner } from "@/lib/region";
import { CORNER_LAYER_ID } from "@/lib/map/regionOverlay";

// How close (screen pixels) a click must be to the first corner to close the outline.
const CLOSE_CLICK_PX = 14;
// A drag that moved less than this (screen pixels) still counts as a click.
const DRAG_PX = 3;
// The click the browser sends right after a drag ends is ignored for this long (ms).
const CLICK_AFTER_DRAG_MS = 300;

/* [AI] Purpose: Everything the mouse or finger does on the globe while an
 *               outline is being drawn, kept out of RegionPanel so the panel
 *               reads as the region tool's story.
 *      Does:    While `drawing` is true:
 *               - a click adds a corner. placeCorner() fits it in between its
 *                 nearest corners if adding it at the end would make lines
 *                 cross; if it can't fit anywhere, or the outline would be
 *                 wider than half the globe, it is refused with a notice;
 *               - a click on the first corner (3+ corners) calls onClose;
 *               - a corner can be dragged; a move that would make lines cross
 *                 or the outline too wide is ignored, so the corner stops at
 *                 the last spot that worked;
 *               - the cursor is a crosshair, "move" over a corner.
 *      Options: map, drawing, corners (the draft), setCorners,
 *               onNotice(name or null) - names are RegionPanel's NOTICES,
 *               onClose(corners) - close the outline.
 *      Context: Corner longitudes are kept unwrapped (unwrapLng), so an edge
 *               across the date line goes the short way. The checks live in
 *               src/lib/region.js and are unit tested.
 *      Written: 2026-12-06 · Claude Opus 5.5 · requested by David (as two effects in RegionPanel.js)
 *      Edited:  2026-12-08 · Claude Opus 5.5 · requested by Lucas · moved into this hook */
export default function useOutlineDrawing({ map, drawing, corners, setCorners, onNotice, onClose }) {
  // The map's event handlers are set up once per drawing session, so they
  // read the newest corners and callbacks through refs. cornersRef is also
  // updated straight away on a click, before React re-renders, so two quick
  // clicks never see stale corners.
  const cornersRef = useRef(corners);
  const callbacksRef = useRef({ onNotice, onClose });
  const draggedAtRef = useRef(0);
  useEffect(() => {
    cornersRef.current = corners;
    callbacksRef.current = { onNotice, onClose };
  });

  function updateCorners(next) {
    cornersRef.current = next;
    setCorners(next);
  }

  // Clicks: add a corner, or close the outline on the first corner.
  useEffect(() => {
    if (!map || !drawing) return undefined;

    function onClick(event) {
      if (Date.now() - draggedAtRef.current < CLICK_AFTER_DRAG_MS) return;
      const current = cornersRef.current;
      const { onNotice, onClose } = callbacksRef.current;

      if (isOnFirstCorner(map, current, event.point)) {
        onClose(current);
        return;
      }
      if (isOnAnyCorner(map, event.point)) return; // the start of a drag, not a new corner

      const previous = current[current.length - 1];
      const clicked = {
        lat: event.lngLat.lat,
        lng: previous ? unwrapLng(event.lngLat.lng, previous.lng) : wrapLng(event.lngLat.lng),
      };
      const placed = placeCorner(current, clicked);
      if (!placed) {
        onNotice("cross");
        return;
      }
      if (spanTooWide(placed)) {
        onNotice("wide");
        return;
      }
      const addedAtEnd = placed[placed.length - 1] === clicked;
      onNotice(addedAtEnd ? null : "fitted");
      updateCorners(placed);
    }

    map.on("click", onClick);
    const canvas = map.getCanvas();
    const previousCursor = canvas.style.cursor;
    canvas.style.cursor = "crosshair";
    return () => {
      map.off("click", onClick);
      canvas.style.cursor = previousCursor;
    };
    // updateCorners only uses refs and the stable setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, drawing]);

  // Dragging a corner.
  useEffect(() => {
    if (!map || !drawing) return undefined;
    const canvas = map.getCanvas();
    let dragIndex = null;
    let dragStart = null;
    let hasMoved = false;

    function onMove(event) {
      if (dragIndex === null) return;
      const movedFar = !dragStart || !event.point
        || Math.hypot(event.point.x - dragStart.x, event.point.y - dragStart.y) >= DRAG_PX;
      if (!hasMoved && !movedFar) return;
      hasMoved = true;

      const current = cornersRef.current;
      const dragged = current[dragIndex];
      if (!dragged) return;
      const moved = { lat: event.lngLat.lat, lng: unwrapLng(event.lngLat.lng, dragged.lng) };
      const next = current.map((corner, i) => (i === dragIndex ? moved : corner));
      if (!pathIsSimple(next) || spanTooWide(next)) return;
      updateCorners(next);
    }

    function onUp() {
      if (dragIndex === null) return;
      dragIndex = null;
      if (hasMoved) {
        draggedAtRef.current = Date.now();
        callbacksRef.current.onNotice(null);
      }
      canvas.style.cursor = "crosshair";
      map.off("mousemove", onMove);
      map.off("touchmove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("touchend", onUp);
    }

    function onDown(event) {
      const corner = event.features && event.features[0];
      if (!corner) return;
      event.preventDefault(); // stops the map from panning instead
      dragIndex = Number(corner.properties.index);
      dragStart = event.point;
      hasMoved = false;
      canvas.style.cursor = "grabbing";
      map.on("mousemove", onMove);
      map.on("touchmove", onMove);
      document.addEventListener("mouseup", onUp);
      document.addEventListener("touchend", onUp);
    }

    const onEnter = () => { if (dragIndex === null) canvas.style.cursor = "move"; };
    const onLeave = () => { if (dragIndex === null) canvas.style.cursor = "crosshair"; };
    map.on("mousedown", CORNER_LAYER_ID, onDown);
    map.on("touchstart", CORNER_LAYER_ID, onDown);
    map.on("mouseenter", CORNER_LAYER_ID, onEnter);
    map.on("mouseleave", CORNER_LAYER_ID, onLeave);
    return () => {
      onUp();
      map.off("mousedown", CORNER_LAYER_ID, onDown);
      map.off("touchstart", CORNER_LAYER_ID, onDown);
      map.off("mouseenter", CORNER_LAYER_ID, onEnter);
      map.off("mouseleave", CORNER_LAYER_ID, onLeave);
    };
    // updateCorners only uses refs and the stable setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, drawing]);
}

// Is the clicked spot on the first corner of an outline that can be closed?
function isOnFirstCorner(map, corners, point) {
  if (!point || corners.length < 3) return false;
  const first = map.project([corners[0].lng, corners[0].lat]);
  return Math.hypot(first.x - point.x, first.y - point.y) <= CLOSE_CLICK_PX;
}

// Is the clicked spot on any corner dot?
function isOnAnyCorner(map, point) {
  if (!point || !map.getLayer(CORNER_LAYER_ID)) return false;
  const { x, y } = point;
  return map.queryRenderedFeatures([[x - 2, y - 2], [x + 2, y + 2]], { layers: [CORNER_LAYER_ID] }).length > 0;
}
