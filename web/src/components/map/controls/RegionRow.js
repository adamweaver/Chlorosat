"use client";

import { useState } from "react";
import styles from "../Globe.module.css";
import { AverageValue, ChangeValue } from "./RegionAverage";

const NAME_MAX = 40;

// The name a region shows: the one typed in, or "Region 2" by default.
export const regionDisplayName = (region) => region.name.trim() || `Region ${region.num}`;

/* [AI] Purpose: One region in the list: color dot, name, average, and its
 *               edit (pencil) and remove (×) buttons.
 *      Does:    Clicking the name turns it into a text box; Enter or
 *               clicking away saves (trimmed, at most 40 characters), Escape
 *               cancels. `info` comes from describeAverage(). While Compare
 *               years is on, the row wraps onto two lines on phones
 *               (.regionRowCompare in Globe.module.css).
 *      Props:   region; info; isEditing (this region's corners are being
 *               moved); comparing; canEdit (false while any outline is being
 *               drawn); onRename(name); onEdit(); onRemove().
 *      Written: 2026-12-06 · Claude Opus 5.5 · requested by David (inside RegionPanel.js)
 *      Edited:  2026-12-07 · Claude Opus 5.5 · requested by David · names, neater pencil and × buttons, "Avg"
 *      Edited:  2026-12-08 · Claude Opus 5.5 · requested by Lucas · own component; the row
 *               keeps its own "renaming" state */
export default function RegionRow({ region, info, isEditing, comparing, canEdit, onRename, onEdit, onRemove }) {
  const [isRenaming, setIsRenaming] = useState(false);
  const name = regionDisplayName(region);

  function saveName(typed) {
    onRename(typed.trim().slice(0, NAME_MAX));
    setIsRenaming(false);
  }

  return (
    <li
      className={`${styles.regionRow} ${isEditing ? styles.regionRowEditing : ""} ${comparing ? styles.regionRowCompare : ""}`}
      title={info.label}
    >
      <span className={styles.regionDot} style={{ background: region.color }} aria-hidden="true" />

      {isRenaming ? (
        <input
          className={styles.regionNameInput}
          defaultValue={region.name}
          placeholder={`Region ${region.num}`}
          maxLength={NAME_MAX}
          aria-label={`Name for region ${region.num}`}
          autoFocus
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === "Enter") saveName(e.currentTarget.value);
            if (e.key === "Escape") setIsRenaming(false);
          }}
          onBlur={(e) => saveName(e.currentTarget.value)}
        />
      ) : (
        <button
          type="button"
          className={styles.regionName}
          title="Click to rename"
          aria-label={`${name}. Click to rename.`}
          onClick={() => setIsRenaming(true)}
        >
          {name}
        </button>
      )}

      <span className={styles.regionValue} role="status" aria-label={`${name}: ${info.label}`}>
        {info.kind === "ready" && <span className={styles.regionAvg} aria-hidden="true">Avg</span>}
        <AverageValue info={info} />
      </span>
      {info.change !== undefined && <ChangeValue change={info.change} />}

      <button
        type="button"
        className={styles.regionRemove}
        aria-label={`Edit ${name}`}
        title={canEdit ? "Move this region's corners" : "Finish the outline you're drawing first"}
        disabled={!canEdit}
        onClick={onEdit}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M14.5 5.5l3 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      <button
        type="button"
        className={styles.regionRemove}
        aria-label={`Remove ${name}`}
        title="Remove this region"
        disabled={isEditing}
        onClick={onRemove}
      >
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      </button>
    </li>
  );
}
