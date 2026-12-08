// [AI] Purpose: The globe's real vegetation heatmap ramp (red -> yellow ->
//      green -> dark green), split into its own zero-dependency file so
//      both the rendering engine (chlorosatGlobeEngine.js) and the Legend
//      component can import just these constants without either one
//      pulling in maplibre-gl - keeps Legend safe to use in any context.
//      Written: 2026-09-24 · Claude Sonnet 5 · requested by David
//      Ported:  2026-09-30 · Claude Opus 5.5 (for David) · from chlorosat-map-demo app/lib/heatColors.js
export const HEAT_RED = [211, 47, 47];
export const HEAT_YELLOW = [255, 214, 0];
export const HEAT_GREEN = [76, 175, 80];
export const HEAT_DARK_GREEN = [23, 82, 27];

/* [AI] Purpose: Give a region's average NDVI the same color the map would
 *               paint it, so a glance at the number says "barren" or "lush".
 *      Does:    ndvi (number) -> { background: "rgb(r, g, b)", text: "#111" or "#fff" }
 *               Uses the globe's ramp and stops: red at 0, yellow at 0.35,
 *               green at 0.55, dark green at 1. Values below 0 count as 0 and
 *               above 1 as 1 (the map paints NDVI <= 0 as "no vegetation").
 *               `text` is whichever of dark or white contrasts more with the
 *               chip, so the number stays readable. Not a number -> null.
 *      Context: Same stops as the HEAT_LUT loop in chlorosatGlobeEngine.js and
 *               the gradient in Legend.js. Used by RegionPanel.js.
 *               Tests: tests/ndviChipColor.test.mjs.
 *      Written: 2026-12-07 · Claude Opus 5.5 · requested by Lucas */
export function ndviChipColor(ndvi) {
  if (typeof ndvi !== "number" || !Number.isFinite(ndvi)) return null;
  const t = Math.min(1, Math.max(0, ndvi));

  // Pick the two ramp colors t falls between, and how far along it is.
  let from, to, along;
  if (t < 0.35) { from = HEAT_RED; to = HEAT_YELLOW; along = t / 0.35; }
  else if (t < 0.55) { from = HEAT_YELLOW; to = HEAT_GREEN; along = (t - 0.35) / 0.2; }
  else { from = HEAT_GREEN; to = HEAT_DARK_GREEN; along = (t - 0.55) / 0.45; }
  const [r, g, b] = from.map((start, i) => Math.round(start + (to[i] - start) * along));

  // Pick whichever text color has more contrast with the chip (WCAG's
  // formula). White is luminance 1; #111 is about 0.0056.
  const luminance = relativeLuminance(r, g, b);
  const whiteContrast = 1.05 / (luminance + 0.05);
  const darkContrast = (luminance + 0.05) / 0.0556;
  return { background: `rgb(${r}, ${g}, ${b})`, text: darkContrast > whiteContrast ? "#111" : "#fff" };
}

// WCAG relative luminance of an sRGB color: 0 = black, 1 = white.
function relativeLuminance(r, g, b) {
  const linear = (channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}
