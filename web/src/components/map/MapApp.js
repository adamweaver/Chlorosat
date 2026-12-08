"use client";

import { useEffect, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { createChlorosatGlobe } from "@/lib/map/chlorosatGlobeEngine";
import { NDVI_YEARS, MAX_YEAR } from "@/lib/map/plotGivenYear";
import { validateYearRange } from "@/lib/map/inputValidation";

import YearSelector from "./controls/YearSelector";
import OpacitySlider from "./controls/OpacitySlider";
import SearchBar from "./controls/SearchBar";
import SideControls from "./controls/SideControls";
import Legend from "./controls/Legend";
import CompareYears from "./controls/CompareYears";
import DataMenu from "./controls/DataMenu";
import ChangeLegend from "./controls/ChangeLegend";
import RegionPanel from "./controls/RegionPanel";
import BaseMapToggle from "./controls/BaseMapToggle";
import styles from "./Globe.module.css";

/* [AI] Purpose: The map page's app: the MapLibre globe plus the controls that drive it.
 *      Does:    Creates one globe instance on mount (chlorosatGlobeEngine.js: live NASA
 *      GIBS NDVI, per-pixel recoloring, water masking, off-screen prefetching), tears it
 *      down on unmount, and holds the year/opacity/visibility/basemap state that drives
 *      it. Client-only: PersistentMap.js loads it with next/dynamic ssr:false.
 *      `engine` is null for one render while the globe spins up - every child
 *      component that calls it (SearchBar, SideControls) guards for that.
 *      Context: Replaced the earlier Leaflet 2D map (2026-09-30), ported from the
 *      team's chlorosat-map-demo prototype.
 *      Written: 2026-09-24 · Claude Sonnet 5 · requested by David
 *      Ported:  2026-09-30 · Claude Opus 5.5 (for David) · from chlorosat-map-demo app/components/MapView.jsx
 *      Edited:  2026-10-12 · Claude Opus 5.5 · requested by Adam Weaver · comment describes the current app
 *      Edited:  2026-10-29 · Composer · requested by Lucas · pass the globe to RegionPanel so it can draw
 *      Edited:  2026-10-29 · Composer · requested by Lucas · tell RegionPanel which year the globe is showing
 *      Edited:  2026-12-06 · Claude Fable 5.2 · requested by Adam Weaver · vegetation change view: compare state, CompareYears and ChangeLegend
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · Year, opacity, Compare years and Draw region moved into one top-left Data menu (DataMenu.js)
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · compare years picked with two dots on the Year timeline; the globe waits for the dots to rest
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · both legends kept in one fixed-size box that crossfades between them
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · RegionPanel gets the compared years so each region shows both
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by David · on desktop the list of regions shows under the Data menu's header, even with the menu closed */

// 2026 added once NASA's Aug 13, 2026 NDVI composite and Esri's Aug 5, 2026
// Wayback imagery were both published (checked 2026-09-29).
// Same as the phone rules in Globe.module.css.
const PHONE_QUERY = '(max-width: 640px), (max-height: 500px)';

const YEARS = ['2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026'];

// Vegetation change view. validateYearRange takes numbers; the app stores
// years as text.
const COMPARE_YEARS = NDVI_YEARS.map(Number);
// The pair shown when comparison is first switched on: up to the newest year,
// from a start year that gives a clear mix of gained and lost areas.
const DEFAULT_COMPARE_START = '2022';
// Shown when NASA's data for a comparison can't be loaded or read.
const CHANGE_LOAD_MESSAGE = "Vegetation data couldn't load for these years.";

export default function MapApp() {
  const mapContainerRef = useRef(null);
  const engineRef = useRef(null);

  const [engine, setEngine] = useState(null);
  const [year, setYear] = useState('2026');
  // The year the globe is actually drawing. The slider label moves at once;
  // this updates only after setYear runs, so a region average uses that year.
  const [mapYear, setMapYear] = useState('2026');
  const [opacity, setOpacity] = useState(1.0);
  const [vegVisible, setVegVisible] = useState(true);
  const [basemap, setBasemap] = useState('satellite');
  // Draw region tool's state, reported by RegionPanel: whether corners are
  // being placed (keeps the Data menu open) and the average to show in the
  // menu's collapsed row.
  const [regionStatus, setRegionStatus] = useState({ drawing: false, readout: null, count: 0 });
  // The Data menu's slot under its header (set by DataMenu), where the list
  // of regions shows on desktop. Phones keep the list under the floating
  // Add region button, since the Data menu isn't shown there.
  const [regionSlot, setRegionSlot] = useState(null);
  const [isDesktop, setIsDesktop] = useState(() => !window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(PHONE_QUERY);
    const onChange = () => setIsDesktop(!query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  // Whether the basemap toggle is popped open (hover) - pushes SideControls'
  // button stack, which David moved to sit right above it, further up so
  // the two don't overlap.
  const [basemapHovered, setBasemapHovered] = useState(false);
  // [AI] Phone-only Year + opacity menu (the three-bar button in the search
  //      bar). A tap anywhere outside the menu or its button closes it.
  //      Written: 2026-09-29 · Claude Opus 5.5 · requested by David
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menuOpen) return undefined;
    function onPointerDown(e) {
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      if (e.target.closest && e.target.closest('[data-map-menu-toggle]')) return;
      setMenuOpen(false);
    }
    // Capture phase, because the map canvas handles its own pointer events.
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [menuOpen]);

  function changeYear(y) {
    setYear(y);
    scheduleEngineYear(y);
  }

  function changeOpacity(v) {
    setOpacity(v);
    engine && engine.setOpacity(v);
  }

  function toggleVegVisible() {
    const next = !vegVisible;
    setVegVisible(next);
    engine && engine.setVegVisible(next);
  }

  // Vegetation change view: whether it is switched on, the two years, the
  // message for a pair that can't be compared (null when the pair is fine),
  // and whether the globe reported that its data couldn't load.
  const [compareOn, setCompareOn] = useState(false);
  const [compareStart, setCompareStart] = useState(DEFAULT_COMPARE_START);
  const [compareEnd, setCompareEnd] = useState(MAX_YEAR);
  const [compareError, setCompareError] = useState(null);
  const [compareFailed, setCompareFailed] = useState(false);
  // The change layer is on the globe only for a valid pair.
  const comparing = compareOn && compareError === null;

  /* [AI] Purpose: One place that handles every change to the Compare years
   *               control: the checkbox and both year pickers.
   *      Does:    (on, start, end) -> saves the new state, checks the years
   *               (CWE-20: validateYearRange), then tells the globe to draw
   *               the change layer for a valid pair or to go back to the
   *               one-year layer. An invalid pair draws no change map and
   *               its message is shown beside the pickers.
   *      Written: 2026-12-06 · Claude Fable 5.2 · requested by Adam Weaver
   *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · optional delayMs:
   *               the two dots on the Year timeline pass it, so dragging
   *               across years only loads the pair the dots rest on (same
   *               pause as the Year slider), not every pair passed over. */
  const compareTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(compareTimerRef.current), []);
  function changeCompare(on, start, end, delayMs = 0) {
    const error = on ? validateYearRange(Number(start), Number(end), COMPARE_YEARS) : null;
    setCompareOn(on);
    setCompareStart(start);
    setCompareEnd(end);
    setCompareError(error);
    setCompareFailed(false);
    clearTimeout(compareTimerRef.current);
    const apply = () => {
      if (!engine) return;
      if (on && error === null) engine.setCompare(start, end);
      else engine.setCompare(null, null);
    };
    if (delayMs > 0) compareTimerRef.current = setTimeout(apply, delayMs);
    else apply();
  }
  // While comparing, the Year timeline shows two dots (start and end)
  // instead of one; moving either one updates the pair after a pause.
  const compareRange = compareOn
    ? { start: compareStart, end: compareEnd, onChange: (start, end) => changeCompare(true, start, end, YEAR_LOAD_DELAY_MS) }
    : null;
  const compareMessage = compareError || (compareFailed ? CHANGE_LOAD_MESSAGE : null);


  // [AI] Slider pause. Swiping across the year slider used to start loading
  //      every year it passed over (a full set of NASA tiles and satellite
  //      photos each time). The label still updates instantly, but the map
  //      only switches once the slider has rested on a year for
  //      YEAR_LOAD_DELAY_MS - years swiped past never load.
  //      Written: 2026-09-29 · Claude Opus 5.5 · requested by David
  const YEAR_LOAD_DELAY_MS = 450;
  const yearTimerRef = useRef(null);
  const engineYearRef = useRef('2026');
  function scheduleEngineYear(y) {
    clearTimeout(yearTimerRef.current);
    yearTimerRef.current = setTimeout(() => {
      if (engine && engineYearRef.current !== y) {
        engineYearRef.current = y;
        engine.setYear(y);
        setMapYear(String(y));
      }
    }, YEAR_LOAD_DELAY_MS);
  }
  useEffect(() => () => clearTimeout(yearTimerRef.current), []);

  // Create the real globe engine on mount, and destroy it on unmount.
  // Strict Mode is off (next.config.mjs), so this runs once in development
  // too; if it's ever turned back on, the cleanup still handles the extra
  // create -> destroy -> create.
  useEffect(() => {
    if (!mapContainerRef.current) return;
    // No onLoadingChange here anymore - David asked for the "Loading
    // tiles..." badge to be removed; the engine treats that callback as
    // optional.
    const instance = createChlorosatGlobe({
      container: mapContainerRef.current,
      // Reliability: if comparison data can't load, say so beside the year
      // pickers. The rest of the map keeps working.
      onChangeTilesFailed: () => setCompareFailed(true)
    });
    engineRef.current = instance;
    setEngine(instance);
    return () => {
      instance.destroy();
      engineRef.current = null;
    };
  }, []);

  return (
    <>
      {/* Night sky behind the globe: a fixed image (public/stars.svg, see
          .night-sky in globals.css), so it never redraws or changes. */}
      <div className="night-sky" style={{ position: 'absolute', inset: 0, zIndex: 0 }} />
      <div
        ref={mapContainerRef}
        style={{ position: 'absolute', inset: 0, background: 'transparent', zIndex: 1 }}
      />

      {/* [AI] Desktop: Year, opacity, Compare years and Draw region in one
          hover-to-open menu in the top-left corner (David, 2026-12-06).
          Phones use the three-bar menu below instead; see DataMenu.js. */}
      <DataMenu
        summary={comparing ? `${compareStart}–${compareEnd}` : year}
        readout={regionStatus.readout}
        keepOpen={regionStatus.drawing}
        pinnedRef={setRegionSlot}
        pinned={isDesktop && regionStatus.count > 0}
      >
        <YearSelector years={YEARS} year={year} availableYears={YEARS} onChange={changeYear} range={compareRange} inMenu />
        <div className={`${styles.mapMenuDivider} ${styles.dataMenuDivider}`} />
        <OpacitySlider
          opacity={opacity}
          onChange={changeOpacity}
          visible={vegVisible}
          onToggleVisible={toggleVegVisible}
          inMenu
        />
        <div className={`${styles.mapMenuDivider} ${styles.dataMenuDivider}`} />
        <CompareYears
          years={NDVI_YEARS}
          on={compareOn}
          start={compareStart}
          end={compareEnd}
          message={compareMessage}
          onChange={changeCompare}
          inMenu
        />
        <div className={`${styles.mapMenuDivider} ${styles.dataMenuDivider}`} />
        <div className={styles.dataMenuRegion}>
          <div className={styles.dataMenuSectionTitle}>Region average</div>
          <p className={styles.dataMenuHint}>
            Press Add region and click the map to place corners, then click the first corner or Finish. Up to 5 regions; with Compare years on, each shows both years and the change.
          </p>
          <RegionPanel
            engine={engine}
            mapYear={mapYear}
            compare={comparing ? { start: compareStart, end: compareEnd } : null}
            onStatusChange={setRegionStatus}
            listTarget={isDesktop ? regionSlot : null}
          />
        </div>
      </DataMenu>
      <SearchBar
        engine={engine}
        menuOpen={menuOpen}
        onMenuToggle={() => setMenuOpen((open) => !open)}
        onSearchFocus={() => setMenuOpen(false)}
      />
      {menuOpen && (
        <div ref={menuRef} className={styles.mapMenu}>
          <YearSelector years={YEARS} year={year} availableYears={YEARS} onChange={changeYear} range={compareRange} inMenu />
          <div className={styles.mapMenuDivider} />
          <OpacitySlider
            opacity={opacity}
            onChange={changeOpacity}
            visible={vegVisible}
            onToggleVisible={toggleVegVisible}
            inMenu
          />
          <div className={styles.mapMenuDivider} />
          <CompareYears
            years={NDVI_YEARS}
            on={compareOn}
            start={compareStart}
            end={compareEnd}
            message={compareMessage}
            onChange={changeCompare}
            inMenu
          />
        </div>
      )}
      <SideControls engine={engine} pushedUp={basemapHovered} />
      {/* [AI] Both legends are always rendered, stacked in one spot, and the
          box is sized to the bigger of the two, so swapping between the
          normal legend and the change legend crossfades without the box
          changing size (David, 2026-12-06). The hidden one is invisible to
          screen readers and the mouse. */}
      <div className={styles.legendStack}>
        <div className={`${styles.legendFace} ${comparing ? '' : styles.legendFaceShown}`} aria-hidden={comparing}>
          <Legend />
        </div>
        <div className={`${styles.legendFace} ${comparing ? styles.legendFaceShown : ''}`} aria-hidden={!comparing}>
          <ChangeLegend start={compareStart} end={compareEnd} />
        </div>
      </div>
      <BaseMapToggle
        basemap={basemap}
        onChange={(mode) => {
          setBasemap(mode);
          engine && engine.switchBasemap(mode);
        }}
        onHoverChange={setBasemapHovered}
      />
    </>
  );
}
