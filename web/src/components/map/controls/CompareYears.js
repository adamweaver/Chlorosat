"use client";

import styles from "../Globe.module.css";

/* [AI] Purpose: Let the user turn on the vegetation change view and pick the
 *               two years to compare (PlotVegetationChange, CS-023).
 *      Does:    Shows a "Compare years" checkbox. While it is on, also shows
 *               From and To year pickers, a message if the pair can't be
 *               compared or the data couldn't load, and a short note about
 *               the data. Every change is reported as onChange(on, start, end).
 *      Context: Display only: MapApp owns the state, checks the years
 *               (validateYearRange) and tells the globe engine what to draw.
 *               Uses the browser's own checkbox and <select>, so keyboard and
 *               touch work without extra code. MapApp renders a second copy
 *               in the phone menu with inMenu set, the same way as
 *               YearSelector; the floating copy is hidden on phones by CSS.
 *      Written: 2026-12-06 · Claude Fable 5.2 · requested by Adam Weaver */
export default function CompareYears({ years, on, start, end, message, onChange, inMenu = false }) {
  return (
    <div className={inMenu ? styles.menuSection : styles.comparePanel}>
      <label className={styles.compareToggle}>
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked, start, end)} />
        Compare years
      </label>
      {on && (
        <>
          <div className={styles.compareYears}>
            <YearPicker label="From" value={start} years={years} onChange={(year) => onChange(on, year, end)} />
            <YearPicker label="To" value={end} years={years} onChange={(year) => onChange(on, start, year)} />
          </div>
          {/* role="alert": screen readers read the message when it appears. */}
          {message && <p className={styles.compareMessage} role="alert">{message}</p>}
          <p className={styles.compareNote}>
            NASA MODIS, mid-August of each year, about 250 m per pixel. Water shows no change.
          </p>
        </>
      )}
    </div>
  );
}

/* [AI] Purpose: One labeled year dropdown, used for both From and To.
 *      Does:    (label, value, years, onChange) -> a <select> listing every
 *               year; picking one calls onChange with that year as text.
 *      Written: 2026-12-06 · Claude Fable 5.2 · requested by Adam Weaver */
function YearPicker({ label, value, years, onChange }) {
  return (
    <label className={styles.comparePicker}>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {years.map((year) => (
          <option key={year} value={year}>{year}</option>
        ))}
      </select>
    </label>
  );
}
