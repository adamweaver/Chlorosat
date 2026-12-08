"use client";

import { useState } from "react";
import { labelledIndexes, nearestEnabledIndex } from "@/lib/map/pointSlider";
import styles from "./PointSlider.module.css";

/* [AI] Purpose: Compact slider for a small set of stops, such as the years
 *               on the map's Year timeline.
 *      Does:    points [{ short, label? }], value (selected index) and
 *               onChange(index) -> one thumb. With range { start, end,
 *               onChange(start, end), startAriaLabel, endAriaLabel } it shows
 *               two thumbs instead, and start always stays before end.
 *               disabled lists indexes with no data; labelEvery labels every
 *               Nth stop. A bubble shows the exact stop while dragging.
 *      Context: Used by YearSelector.js. Rules and tests: lib/map/pointSlider.js.
 *      Written: 2026-12-07 · Claude Fable 5.2 · requested by Carter */
export default function PointSlider({
  points,
  value,
  onChange,
  range = null,
  disabled = [],
  labelEvery = 1,
  ariaLabel = "Select point",
}) {
  const [draggedThumbName, setDraggedThumbName] = useState(null);
  const lastIndex = points.length - 1;

  const selectIndex = (targetIndex) => {
    const nextIndex = nearestEnabledIndex(targetIndex, value, lastIndex, disabled);
    if (nextIndex !== value) onChange(nextIndex);
  };
  const moveRangeStart = (targetIndex) => {
    const clampedIndex = Math.min(targetIndex, range.end - 1);
    const nextStart = nearestEnabledIndex(clampedIndex, range.start, lastIndex, disabled);
    if (nextStart < range.end && nextStart !== range.start) range.onChange(nextStart, range.end);
  };
  const moveRangeEnd = (targetIndex) => {
    const clampedIndex = Math.max(targetIndex, range.start + 1);
    const nextEnd = nearestEnabledIndex(clampedIndex, range.end, lastIndex, disabled);
    if (nextEnd > range.start && nextEnd !== range.end) range.onChange(range.start, nextEnd);
  };
  const moveNearestThumb = (targetIndex) => {
    if (!range) return selectIndex(targetIndex);
    const distanceToStart = Math.abs(targetIndex - range.start);
    const distanceToEnd = Math.abs(targetIndex - range.end);
    return distanceToStart <= distanceToEnd ? moveRangeStart(targetIndex) : moveRangeEnd(targetIndex);
  };

  const thumbs = range
    ? [
        { name: "start", index: range.start, moveTo: moveRangeStart, ariaLabel: range.startAriaLabel },
        { name: "end", index: range.end, moveTo: moveRangeEnd, ariaLabel: range.endAriaLabel },
      ]
    : [{ name: "single", index: value, moveTo: selectIndex, ariaLabel }];
  const draggedThumb = thumbs.find((thumb) => thumb.name === draggedThumbName);
  const bubbleIndex = (draggedThumb || thumbs[0]).index;

  const filledFromIndex = range ? range.start : 0;
  const filledToIndex = range ? range.end : value;
  const isFilled = (index) => index >= filledFromIndex && index <= filledToIndex;
  const isThumbIndex = (index) => thumbs.some((thumb) => thumb.index === index);
  const isDisabled = (index) => disabled.includes(index);

  // Center of a stop, lined up with the thumb (--thumb-size is set in CSS).
  const stopPosition = (index) =>
    `calc(var(--thumb-size) / 2 + (100% - var(--thumb-size)) * ${index / lastIndex})`;
  const fillStyle = {
    left: range ? stopPosition(filledFromIndex) : 0,
    width: range
      ? `calc((100% - var(--thumb-size)) * ${(filledToIndex - filledFromIndex) / lastIndex})`
      : stopPosition(filledToIndex),
  };
  // End labels line up with the edges so the panel doesn't clip them.
  const labelStyle = (index) => {
    if (index === 0) return { left: 0, transform: "none" };
    if (index === lastIndex) return { right: 0, left: "auto", transform: "none" };
    return { left: stopPosition(index) };
  };
  const labelClassName = (index) => {
    if (isThumbIndex(index)) return `${styles.label} ${styles.labelActive}`;
    if (range && isFilled(index)) return `${styles.label} ${styles.labelInRange}`;
    return styles.label;
  };
  const stopDragging = () => setDraggedThumbName(null);

  return (
    <div className={styles.wrap}>
      <div className={styles.trackArea}>
        <div className={styles.fill} style={fillStyle} />
        {points.map((point, index) => (
          <span
            key={index}
            className={`${styles.tick} ${isFilled(index) ? styles.tickFilled : ""} ${isDisabled(index) ? styles.tickDisabled : ""}`}
            style={{ left: stopPosition(index) }}
          />
        ))}
        <span
          className={`${styles.bubble} ${draggedThumb ? styles.bubbleVisible : ""}`}
          style={{ left: stopPosition(bubbleIndex) }}
          aria-hidden="true"
        >
          {points[bubbleIndex].short}
        </span>
        {thumbs.map((thumb) => (
          <input
            key={thumb.name}
            type="range"
            className={`${styles.slider} ${range ? styles.sliderThumbOnly : ""}`}
            min={0}
            max={lastIndex}
            step={1}
            value={thumb.index}
            onChange={(event) => thumb.moveTo(Number(event.target.value))}
            onPointerDown={() => setDraggedThumbName(thumb.name)}
            onPointerUp={stopDragging}
            onPointerCancel={stopDragging}
            onBlur={stopDragging}
            aria-label={thumb.ariaLabel}
            aria-valuetext={points[thumb.index].label || points[thumb.index].short}
          />
        ))}
      </div>

      <div className={styles.labels}>
        {labelledIndexes(points.length, labelEvery).map((index) => (
          <button
            key={index}
            type="button"
            tabIndex={-1}
            disabled={isDisabled(index)}
            className={labelClassName(index)}
            style={labelStyle(index)}
            onClick={() => moveNearestThumb(index)}
            title={points[index].label || points[index].short}
          >
            {points[index].short}
          </button>
        ))}
      </div>
    </div>
  );
}
