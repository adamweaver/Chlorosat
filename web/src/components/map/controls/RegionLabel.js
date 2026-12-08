"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import * as maplibregl from "maplibre-gl";
import styles from "../Globe.module.css";
import { wrapLng } from "@/lib/region";
import { AverageValue, ChangeValue } from "./RegionAverage";
import { regionDisplayName } from "./RegionRow";

/* [AI] Purpose: A small card floating above each finished region on the
 *               globe, showing its average green score, so the number sits
 *               right next to the area it describes.
 *      Does:    Pins a MapLibre Marker at the top-centre of the region's
 *               bounding box (highest corner, halfway between its west and
 *               east edges) and draws the card into it with createPortal.
 *               `info` comes from describeAverage(), so the card always shows
 *               the same numbers as the region list.
 *      Context: Clicks pass through the card (pointer-events: none in
 *               .regionLabel), so it never blocks drawing or panning. It is
 *               aria-hidden: the region list already announces the same values.
 *               Longitudes in region.points are unwrapped (see unwrapLng), so
 *               the centre of an outline across the date line is still right.
 *      Written: 2026-12-07 · Claude Opus 5.5 · requested by Lucas
 *      Edited:  2026-12-08 · Claude Opus 5.5 · requested by Lucas · moved here from RegionPanel.js */
export default function RegionLabel({ map, region, info }) {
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

  const comparing = info.change !== undefined;
  return createPortal(
    <div className={styles.regionLabelCard} style={{ borderColor: region.color }}>
      <span className={styles.regionDot} style={{ background: region.color }} />
      <span className={styles.regionLabelName}>{regionDisplayName(region)}</span>
      <span className={styles.regionValue}>
        {info.kind === "ready" && !comparing && <span className={styles.regionAvg}>Avg</span>}
        <AverageValue info={info} />
      </span>
      {comparing && <ChangeValue change={info.change} />}
    </div>,
    element,
  );
}
