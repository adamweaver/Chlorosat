"use client";

import styles from "../Globe.module.css";
import useHoverExpand from "./useHoverExpand";
import PointSlider from "./PointSlider";

/* [AI] Purpose: Choose which annual NASA NDVI layer the globe displays.
 *      Does: Renders a discrete slider over the years supplied by MapApp.
 *      `availableYears` can disable missing years if the source list later
 *      becomes sparse; today MapApp supplies every year from 2014–2026.
 *      Was a permanently-open panel; David asked for it to collapse down
 *      to just the current year and pop the slider open on hover (same
 *      idea as BaseMapToggle), with the header always reading "Year 2025"
 *      (not just the bare number) whether collapsed or expanded. Expansion
 *      grows straight down from a top-anchored box, so - unlike
 *      BaseMapToggle's upward popup - this doesn't need the invisible
 *      hover-hitbox trick: the panel is simply taller while expanded, all
 *      still within its own bounds. `onHoverChange` reports the hover
 *      state up to MapApp so it can push the opacity panel (which sits
 *      right below this one) further down out of the way while this is
 *      expanded, rather than letting the two overlap.
 *      Update (mobile): open/close now comes from useHoverExpand, so it
 *      still opens on hover with a mouse but opens on tap (and closes on a
 *      tap elsewhere) on a phone, which has no hover.
 *      Written: 2026-09-24 · Claude Sonnet 5 · requested by David
 *      Ported:  2026-09-30 · Claude Opus 5.5 (for David) · from chlorosat-map-demo app/components/YearSlider.jsx
 *      Edited:  2026-10-12 · GPT-5.6 Sol · requested by Lucas · remove obsolete manifest behavior. */
/* [AI] inMenu: David asked for Year and opacity to live in a menu on phones
 *      (the three-bar button in the search bar, like Google Maps' phone
 *      layout). MapApp renders a second copy of this control inside that
 *      menu with inMenu set: always open, no hover/tap toggling, and laid out
 *      as a menu section instead of a floating panel. The floating copy is
 *      hidden on phones by CSS (Globe.module.css phone section).
 *      Written: 2026-09-29 · Claude Opus 5.5 · requested by David */
/* [AI] range (optional): { start, end, onChange(start, end) }. While Compare
 *      years is on, MapApp passes it and the timeline shows two dots, the
 *      From and To years, joined by a green bar, in place of the single
 *      year dot. They are two ordinary range inputs stacked on one track
 *      (only their dots take clicks), so each still works with the keyboard
 *      and a screen reader. A dot can't reach or pass the other one: the
 *      start always stays before the end, which validateYearRange requires.
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David
 *      Edited:  2026-12-07 · Claude Fable 5.2 · requested by Carter · the track and
 *               labels (one dot or two) are now drawn by PointSlider.js, which
 *               fits 2014-2026 by labelling every other year */
export default function YearSelector({ years, year, availableYears, onChange, onHoverChange, range = null, inMenu = false }) {
  const hover = useHoverExpand(inMenu ? undefined : onHoverChange);
  const expanded = inMenu || hover.expanded;
  const { rootRef, rootProps, toggleFromTap } = inMenu ? { rootRef: undefined, rootProps: {}, toggleFromTap: undefined } : hover;

  const lastYearIndex = years.length - 1;
  const yearPoints = years.map((yearText) => ({ short: yearText }));
  const yearIndexesWithoutData = years.flatMap((yearText, yearIndex) => (availableYears.includes(yearText) ? [] : [yearIndex]));
  const selectedYearIndex = years.includes(year) ? years.indexOf(year) : lastYearIndex;

  const compareStartIndex = range ? Math.max(0, years.indexOf(range.start)) : 0;
  const compareEndIndex = range ? Math.max(compareStartIndex + 1, years.indexOf(range.end)) : lastYearIndex;
  const compareIndexRange = range && {
    start: compareStartIndex,
    end: compareEndIndex,
    onChange: (startIndex, endIndex) => range.onChange(years[startIndex], years[endIndex]),
    startAriaLabel: 'Compare from year',
    endAriaLabel: 'Compare to year',
  };

  return (
    <div
      ref={rootRef}
      className={inMenu ? `${styles.menuSection} ${styles.yearPanelExpanded}` : `${styles.yearPanel} ${expanded ? styles.yearPanelExpanded : ''}`}
      {...rootProps}
    >
      <div className={styles.yearPanelHeader} onClick={toggleFromTap}>
        <span className={styles.yearPanelHeaderLabel}>{range ? 'Compare' : 'Year'}</span>
        <span className={`${styles.yearPanelHeaderValue} ${range ? styles.yearPanelHeaderValueRange : ''}`}>
          {range ? `${range.start} → ${range.end}` : year}
        </span>
        <svg className={styles.yearPanelChevron} width="13" height="13" viewBox="0 0 24 24" fill="none">
          <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div className={styles.yearPanelBody}>
        <PointSlider
          points={yearPoints}
          value={selectedYearIndex}
          onChange={(yearIndex) => onChange(years[yearIndex])}
          range={compareIndexRange}
          labelEvery={2}
          disabled={yearIndexesWithoutData}
          ariaLabel="Select year"
        />
      </div>
    </div>
  );
}
