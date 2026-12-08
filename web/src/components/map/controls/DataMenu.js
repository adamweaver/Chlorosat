"use client";

import { useEffect, useRef, useState } from 'react';
import styles from "../Globe.module.css";
import useHoverExpand from "./useHoverExpand";

// Open width; keep in step with .dataMenuSections in Globe.module.css.
const OPEN_WIDTH = 320;
// Collapsed width = the header's content plus what surrounds it: the
// header's 14px side padding (x2), the 10px gap and 13px chevron, and the
// panel's 1px border (x2).
const HEADER_EXTRA_WIDTH = 14 * 2 + 10 + 13 + 2;

/* [AI] Purpose: The "Data" dropdown in the top-left corner of the map. It
 *               holds Year, Vegetation layer opacity, Compare years and the
 *               Draw region tool in one place.
 *      Does:    Collapsed, it is one row: "Data", the year being shown (or
 *               the two years being compared), and the region's average once
 *               one is drawn. It opens while the mouse is over it (tap the
 *               row on a touch screen, via useHoverExpand), while keyboard
 *               focus is inside it, and while `keepOpen` is true (MapApp
 *               sets that while a region is being drawn, so Clear and Finish
 *               stay in view while the mouse is out on the map).
 *               The sections are passed in as children and are only hidden
 *               when the menu is closed, never removed, so the region being
 *               drawn and its average survive the menu closing.
 *      Context: Desktop and tablet only. Phones keep the three-bar menu in
 *               the search bar for Year, opacity and Compare years; the
 *               phone rules in Globe.module.css hide everything here except
 *               the Draw region button, which stays in its usual spot above
 *               the legend.
 *      Written: 2026-12-06 · Claude Opus 5.5 · requested by David
 *      Edited:  2026-12-06 · Claude Opus 5.5 · requested by David · smooth open/close:
 *               width and height animate between measured pixel sizes (CSS
 *               can't animate to "fit the content") */
/* [AI] readout: the full badge text from RegionPanel ("Avg 0.50", "Change
 *      +0.06", "3 regions"). Edited: 2026-12-06 · Claude Opus 5.5 · requested by David */
/* [AI] pinnedRef / pinned: a slot at the bottom of the menu that stays in
 *      view with the menu closed (the sections above it fold away, so it
 *      slides up under the header as the menu closes, and back down as it
 *      opens). MapApp gives the slot to RegionPanel for its list
 *      of regions; while it holds one (pinned), the closed menu is as narrow
 *      as the header or the widest row (without its pencil and ×, which are
 *      hidden then), whichever is wider, and the header's readout badge is
 *      left out, since the list already shows the numbers.
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by David · closed width fits the list
 *      Edited: 2026-12-07 · Claude Opus 5.5 · requested by David */
export default function DataMenu({ summary, readout, keepOpen = false, pinnedRef = null, pinned = false, children }) {
  const { expanded: hovered, rootRef, rootProps, toggleFromTap } = useHoverExpand();
  // Open while a keyboard user has tabbed into the menu. Mouse clicks don't
  // count (they leave no :focus-visible), so a clicked slider doesn't hold
  // the menu open after the mouse leaves.
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const expanded = hovered || keyboardFocus || keepOpen;

  // The collapsed row's width in pixels, re-measured whenever its text
  // changes size (a new year, the Avg badge, the web font loading).
  const headerContentRef = useRef(null);
  const [collapsedWidth, setCollapsedWidth] = useState(null);
  useEffect(() => {
    const el = headerContentRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      setCollapsedWidth(Math.ceil(el.getBoundingClientRect().width) + HEADER_EXTRA_WIDTH);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // With a list in the slot: the widest row's own width. A row's parts keep
  // their natural widths (only the gap before the number stretches), so
  // adding them up gives the narrowest the row can be. Re-measured when the
  // list changes (a region added, a number loaded, a rename).
  const [slotEl, setSlotEl] = useState(null);
  const [pinnedWidth, setPinnedWidth] = useState(0);
  useEffect(() => {
    if (!slotEl || typeof MutationObserver === 'undefined') return undefined;
    const measure = () => {
      let widest = 0;
      for (const row of slotEl.querySelectorAll('li')) {
        const parts = [...row.children].filter((el) => !el.classList.contains(styles.regionRemove));
        const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
        // scrollWidth: a name already squeezed by a narrow menu still counts
        // at its full width (up to its own max-width).
        const sum = parts.reduce((total, el) => {
          const cap = parseFloat(getComputedStyle(el).maxWidth) || Infinity;
          return total + Math.min(cap, Math.max(el.getBoundingClientRect().width, el.scrollWidth + 2));
        }, 0);
        widest = Math.max(widest, sum + gap * Math.max(0, parts.length - 1));
      }
      const pad = parseFloat(getComputedStyle(slotEl).paddingLeft) + parseFloat(getComputedStyle(slotEl).paddingRight);
      setPinnedWidth(widest ? Math.ceil(widest + pad + 2) : 0); // 2: the panel's border
    };
    measure();
    const mutations = new MutationObserver(measure);
    mutations.observe(slotEl, { childList: true, subtree: true, characterData: true });
    return () => mutations.disconnect();
  }, [slotEl]);
  const setSlot = (el) => {
    setSlotEl(el);
    if (typeof pinnedRef === 'function') pinnedRef(el);
  };
  const closedWidth = pinned && collapsedWidth ? Math.min(OPEN_WIDTH, Math.max(collapsedWidth, pinnedWidth)) : collapsedWidth;
  const width = expanded ? OPEN_WIDTH : closedWidth;

  // The sections' full height, so the body can animate from 0 to it.
  const sectionsRef = useRef(null);
  const [sectionsHeight, setSectionsHeight] = useState(null);
  useEffect(() => {
    const el = sectionsRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      setSectionsHeight(Math.ceil(el.getBoundingClientRect().height));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // `settled`: the opening slide has finished. From then on the body is
  // height:auto, so a section that grows or shrinks (Compare years turned
  // on) resizes it at once with nothing clipped and no scrollbar flashing
  // mid-animation (on Windows a scrollbar takes width and nudges the
  // contents sideways). It scrolls only when the menu is taller than the
  // map. Closing needs a pixel height to animate from (CSS can't animate
  // from "auto"), so it first pins the current height for a frame, then
  // goes to 0.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (expanded || !settled) return undefined;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setSettled(false));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [expanded, settled]);
  const pixelHeight = sectionsHeight ?? 'auto';
  const bodyHeight = expanded
    ? (settled ? 'auto' : pixelHeight)
    : (settled ? pixelHeight : 0);

  return (
    <div
      ref={rootRef}
      className={`${styles.dataMenu} ${expanded ? styles.dataMenuOpen : ''}`}
      style={width ? { width } : undefined}
      {...rootProps}
      // A mouse leaving the menu also ends "keyboard" opening: a box typed
      // into and then removed (a region's name) never reports losing focus,
      // which would otherwise keep the menu stuck open.
      onPointerLeave={(e) => {
        rootProps.onPointerLeave(e);
        if (e.pointerType === 'mouse') setKeyboardFocus(false);
      }}
      onFocus={(e) => {
        if (e.target.matches && e.target.matches(':focus-visible')) setKeyboardFocus(true);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setKeyboardFocus(false);
      }}
    >
      <button
        type="button"
        className={styles.dataMenuHeader}
        aria-expanded={expanded}
        aria-controls="data-menu-body"
        onClick={toggleFromTap}
      >
        <span ref={headerContentRef} className={styles.dataMenuHeaderContent}>
          <span className={styles.dataMenuTitle}>Data</span>
          <span className={styles.dataMenuSummary}>{summary}</span>
          {readout && !pinned && <span className={styles.dataMenuReadout}>{readout}</span>}
        </span>
        <svg className={styles.dataMenuChevron} width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div
        id="data-menu-body"
        className={`${styles.dataMenuBody} ${expanded && settled ? styles.dataMenuBodyScroll : ''}`}
        style={{ height: bodyHeight }}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && e.propertyName === 'height' && expanded) setSettled(true);
        }}
      >
        <div ref={sectionsRef} className={styles.dataMenuSections}>{children}</div>
      </div>
      <div ref={setSlot} className={pinned ? styles.dataMenuPinned : undefined} />
    </div>
  );
}
