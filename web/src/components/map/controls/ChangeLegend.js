"use client";

import styles from "../Globe.module.css";
import { CHANGE_CLASSES } from "@/lib/map/vegetationChange";

/* [AI] Purpose: Explain the colors of the vegetation change view. MapApp shows
 *               it in place of the normal legend while two years are compared.
 *      Does:    (start, end) -> a panel titled with the two years and one row
 *               per color: gained, lost, and see-through.
 *      Context: Colors and labels come from CHANGE_CLASSES, the same table
 *               plotDataChange colors the map with, so the legend can't drift
 *               from what is drawn. See-through covers two cases: a change
 *               too small to count, and pixels with no data.
 *      Written: 2026-12-06 · Claude Fable 5.2 · requested by Adam Weaver */
const rgb = (color) => `rgb(${color[0]},${color[1]},${color[2]})`;
const ROWS = [
  CHANGE_CLASSES.gained,
  CHANGE_CLASSES.lost,
  { color: null, label: `${CHANGE_CLASSES.stable.label} / no data` },
];

export default function ChangeLegend({ start, end }) {
  return (
    <div className={`${styles.legendPanel} ${styles.changeLegend}`}>
      <div className={styles.legendTitle}>CHANGE {start}–{end}</div>
      <div className={styles.changeLegendRows}>
        {ROWS.map(({ color, label }) => (
          <div key={label} className={styles.legendRow}>
            {/* No color means see-through: keep the swatch's checkered look. */}
            <span className={styles.legendSwatch} style={color ? { background: rgb(color) } : undefined} />
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}
