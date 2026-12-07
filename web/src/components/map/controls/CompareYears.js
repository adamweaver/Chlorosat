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
 *      Written: 2026-12-06 · Claude Fable 5.2 · requested by Adam Weaver
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · each picker lists
 *               only years that make a valid pair (From before To), so a
 *               rejected pair can't be picked; the checkbox is styled as a
 *               switch in Globe.module.css
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · the From/To
 *               dropdowns are gone: the two years are now picked with two
 *               dots on the Year timeline (YearSelector's range mode), so
 *               this keeps the switch, the message and the note */
export default function CompareYears({ years, on, start, end, message, onChange, inMenu = false }) {
  return (
    <div className={inMenu ? styles.menuSection : styles.comparePanel}>
      <label className={styles.compareToggle}>
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked, start, end)} />
        Compare years
      </label>
      {on && (
        <>
          {/* role="alert": screen readers read the message when it appears. */}
          {message && <p className={styles.compareMessage} role="alert">{message}</p>}
          <p className={styles.compareNote}>
            Drag the two dots on the timeline above to pick the years. NASA MODIS, mid-August of each year, about 250 m per pixel. Water shows no change.
          </p>
        </>
      )}
    </div>
  );
}
