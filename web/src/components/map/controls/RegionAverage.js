"use client";

import styles from "../Globe.module.css";
import { ndviChipColor } from "@/lib/map/heatColors";

/* How a region's average vegetation (NDVI) is worded and drawn. Shared by the
 * region list (RegionRow), the card on the map (RegionLabel) and the Data
 * menu's one-line readout (RegionPanel), so all three always agree.
 */

// Where one average is kept in RegionPanel's `averages`: by region and year.
export const averageKey = (regionId, year) => `${regionId}|${year}`;

const twoDecimals = (value) => value.toFixed(2);

// A change as "+0.06", "−0.03" or "±0.00" (anything that rounds to zero).
export function formatChange(change) {
  if (Math.abs(change) < 0.005) return "±0.00";
  return (change > 0 ? "+" : "−") + twoDecimals(Math.abs(change));
}

/* [AI] Purpose: What one region shows: its average for the year on the map,
 *               or, while comparing, both years' averages and the change.
 *      Does:    (averages, regionId, years) -> { kind, text, values, change, label }
 *               years is [year] normally, [start, end] while comparing.
 *               kind: "loading" (not worked out yet), "empty" (no NASA data
 *               inside) or "ready". values (ready only): the averages shown,
 *               one or two. change (comparing only): end minus start.
 *               label: the full sentence for screen readers and tooltips.
 *      Written: 2026-12-06 · Claude Opus 5.5 · requested by David (as describe() in RegionPanel.js)
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by Lucas · values, for the colored chips
 *      Edited:  2026-12-08 · Claude Opus 5.5 · requested by Lucas · moved here; takes the shown years */
export function describeAverage(averages, regionId, years) {
  const results = years.map((year) => averages[averageKey(regionId, year)]);
  const comparing = years.length === 2;

  if (results.some((result) => result === undefined)) {
    return {
      kind: "loading",
      text: "…",
      label: comparing ? "Calculating average vegetation health for both years" : "Calculating average vegetation health",
    };
  }
  if (results.some((result) => result === null)) {
    return {
      kind: "empty",
      text: "No data",
      label: comparing ? "No vegetation data inside this outline for one of the years" : "No vegetation data inside this outline",
    };
  }

  const means = results.map((result) => result.mean);
  if (!comparing) {
    return {
      kind: "ready",
      text: twoDecimals(means[0]),
      values: means,
      label: `Average vegetation health ${twoDecimals(means[0])} for mid-August ${results[0].year}. Water and missing data are left out.`,
    };
  }

  const [start, end] = means.map(twoDecimals);
  // From the rounded values, so the change always matches the two numbers shown.
  const change = Number(end) - Number(start);
  return {
    kind: "ready",
    text: `${start} → ${end}`,
    values: means,
    change,
    label: `Average vegetation health ${start} in ${years[0]} and ${end} in ${years[1]}, a change of ${formatChange(change)}. Water and missing data are left out.`,
  };
}

/* [AI] Purpose: Show a region's average(s) so the color says how green it is
 *               before you read the number: 0.1 sits on a red chip, 0.7 on green.
 *      Does:    info from describeAverage() -> one chip, or "chip → chip" while
 *               comparing years. Each chip is filled with the map's NDVI color
 *               for that value (ndviChipColor). Loading / no data / editing
 *               show their plain text instead.
 *      Written: 2026-12-07 · Claude Opus 5.5 · requested by Lucas
 *      Edited:  2026-12-08 · Claude Opus 5.5 · requested by Lucas · moved here from RegionPanel.js */
export function AverageValue({ info }) {
  if (info.kind !== "ready") return info.text;
  return info.values.map((value, i) => {
    const color = ndviChipColor(value);
    return (
      <span key={i} className={styles.ndviChipGroup}>
        {i > 0 && <span className={styles.ndviArrow}>→</span>}
        <span className={styles.ndviChip} style={{ background: color.background, color: color.text }}>
          {twoDecimals(value)}
        </span>
      </span>
    );
  });
}

/* [AI] Purpose: The change between two compared years, colored as a gain,
 *               a loss or flat (anything that rounds to ±0.00).
 *      Does:    change (number) -> e.g. "+0.03" in the gain color.
 *      Written: 2026-12-07 · Claude Opus 5.5 · requested by Lucas (as changeClassOf)
 *      Edited:  2026-12-08 · Claude Opus 5.5 · requested by Lucas · one component for the list and the map card */
export function ChangeValue({ change }) {
  let tone = styles.regionChangeLoss;
  if (Math.abs(change) < 0.005) tone = styles.regionChangeFlat;
  else if (change > 0) tone = styles.regionChangeGain;
  return <span className={`${styles.regionChange} ${tone}`}>{formatChange(change)}</span>;
}
