/* [AI] Purpose: Build the map's credit line safely (CWE-79, cross-site
 *               scripting). MapLibre puts the credit on the page as HTML, and
 *               part of it describes imagery using data from Esri's metadata
 *               service, which Chlorosat does not control.
 *      Does:    escapeHtml(text) -> the same text with the five characters
 *               HTML treats as code (& < > " ') replaced by harmless codes.
 *               buildCreditHtml(imageryText) -> the full credit HTML. The
 *               imagery text is always escaped; the only real tag in the
 *               result is the fixed Esri link written in this file.
 *      Context: Used by setImageryCredit() in chlorosatGlobeEngine.js, the
 *               only place the site joins outside data into an HTML string.
 *               Tests: tests/imageryCredit.test.mjs.
 *      Written: 2026-12-08 · Claude Fable 5.2 · requested by Carter */
const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

const ESRI_LINK = 'Powered by <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>';
const OTHER_CREDITS = '© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors | NDVI: NASA MODIS';

// imageryText === null -> Map view: no Esri imagery on screen, so no Esri credit.
export function buildCreditHtml(imageryText) {
  if (imageryText === null) return OTHER_CREDITS;
  return escapeHtml(imageryText) + ' | ' + ESRI_LINK + ' | ' + OTHER_CREDITS;
}
