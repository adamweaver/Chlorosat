/* [AI] Purpose: Unit tests for the CWE-79 (cross-site scripting) fix in
 *               src/lib/map/imageryCredit.js: the map's credit line is shown
 *               as HTML, so outside text must be escaped before it goes in.
 *      Does:    Checks escapeHtml and buildCreditHtml with normal credits,
 *               script and attribute attacks, and odd input.
 *      Context: Run from web/:  npm test
 *               (only this file: node --test tests/imageryCredit.test.mjs)
 *      Written: 2026-12-08 · Claude Fable 5.2 · requested by Carter */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { escapeHtml, buildCreditHtml } from "../src/lib/map/imageryCredit.js";

const ESRI_LINK = 'Powered by <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>';
const OTHER_CREDITS = "© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors | NDVI: NASA MODIS";

// What is left once the one allowed link is taken out. If this still has a
// "<" or ">", some other tag got into the credit.
const withoutEsriLink = (creditHtml) => creditHtml.replace(ESRI_LINK, "");

describe("escapeHtml: text that is safe to put inside HTML", () => {
  // ---- Correct ----
  test("TC1.1 Correct: ordinary credit text is left unchanged", () => {
    assert.equal(escapeHtml("Imagery ©2020–2024 Maxar, Esri"), "Imagery ©2020–2024 Maxar, Esri");
  });

  // ---- Incorrect (attacks) ----
  test("TC2.1 Incorrect: a script tag comes out as plain text", () => {
    assert.equal(escapeHtml("<script>alert(1)</script>"), "&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  test("TC2.2 Incorrect: an image tag that runs code on error comes out as plain text", () => {
    assert.equal(escapeHtml("<img src=x onerror=alert(1)>"), "&lt;img src=x onerror=alert(1)&gt;");
  });

  // ---- Boundary ----
  test("TC3.1 Boundary: each of the five special characters is replaced", () => {
    assert.equal(escapeHtml("&"), "&amp;");
    assert.equal(escapeHtml("<"), "&lt;");
    assert.equal(escapeHtml(">"), "&gt;");
    assert.equal(escapeHtml('"'), "&quot;");
    assert.equal(escapeHtml("'"), "&#39;");
  });

  test("TC3.2 Boundary: empty text stays empty", () => {
    assert.equal(escapeHtml(""), "");
  });

  // ---- Edge ----
  test("TC4.1 Edge: text that is already escaped is escaped again, not trusted", () => {
    assert.equal(escapeHtml("&lt;b&gt;"), "&amp;lt;b&amp;gt;");
  });

  test("TC4.2 Edge: values that are not text are turned into text without crashing", () => {
    assert.equal(escapeHtml(2024), "2024");
    assert.equal(escapeHtml(null), "null");
    assert.equal(escapeHtml(undefined), "undefined");
  });
});

describe("buildCreditHtml: the credit line MapLibre shows as HTML", () => {
  // ---- Correct ----
  test("TC1.1 Correct: a normal imagery credit reads the same as before the fix", () => {
    assert.equal(
      buildCreditHtml("Imagery ©2020–2024 Maxar, Esri"),
      `Imagery ©2020–2024 Maxar, Esri | ${ESRI_LINK} | ${OTHER_CREDITS}`
    );
  });

  test("TC1.2 Correct: Map view (null) shows the other credits and no Esri credit", () => {
    assert.equal(buildCreditHtml(null), OTHER_CREDITS);
  });

  // ---- Incorrect (attacks) ----
  test("TC2.1 Incorrect: a script tag in the imagery text can't become a real tag", () => {
    const creditHtml = buildCreditHtml("<script>alert(1)</script>");
    assert.ok(creditHtml.startsWith("&lt;script&gt;alert(1)&lt;/script&gt; | "));
    assert.doesNotMatch(withoutEsriLink(creditHtml), /[<>]/);
  });

  test("TC2.2 Incorrect: an image tag in the imagery text can't become a real tag", () => {
    const creditHtml = buildCreditHtml("Imagery © <img src=x onerror=alert(1)>");
    assert.doesNotMatch(creditHtml, /<img/);
    assert.doesNotMatch(withoutEsriLink(creditHtml), /[<>]/);
  });

  test("TC2.3 Incorrect: an extra link in the imagery text can't become a real link", () => {
    const creditHtml = buildCreditHtml('<a href="https://example.com">click</a>');
    assert.equal(creditHtml.match(/<a /g).length, 1, "only the fixed Esri link is a link");
  });

  // ---- Edge ----
  test("TC4.1 Edge: quotes are escaped, so text can't break out of an attribute", () => {
    const creditHtml = buildCreditHtml(`" onmouseover="alert(1)`);
    assert.ok(creditHtml.startsWith("&quot; onmouseover=&quot;alert(1) | "));
  });

  test("TC4.2 Edge: an ampersand in a supplier name shows as an ampersand", () => {
    assert.ok(buildCreditHtml("Imagery © A&B").startsWith("Imagery © A&amp;B | "));
  });

  test("TC4.3 Edge: empty imagery text still gives the fixed credits", () => {
    assert.equal(buildCreditHtml(""), ` | ${ESRI_LINK} | ${OTHER_CREDITS}`);
  });
});
