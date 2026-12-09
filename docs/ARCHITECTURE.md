# Architecture

This document describes the code that runs now. The older bounded
Leaflet/PNG architecture has been retired.

Component diagrams: [UML.md](UML.md).

## Runtime overview

```text
                                   ┌─ NASA GIBS: MODIS NDVI
Browser ── Next.js static site ────┼─ Esri: imagery and Wayback
   ▲                               ├─ OpenFreeMap/OpenMapTiles: vector map
   │                               └─ Photon: place search
nginx serves web/out/
```

The site is static: Next.js produces plain HTML, JavaScript and CSS in
`web/out/`, and nginx serves those files. The only server code is the small
[feedback API](#feedback-api), which saves messages from the feedback form.
The map does not use it.

The browser contacts the external map services directly. This makes the live
site independent of `pipeline/`.

## Routes and map lifetime

`web/src/app/layout.js` renders the header, the selected route and
`PersistentMap`.

- `/` is the lightweight landing page.
- `/about/` explains the data and controls.
- `/feedback/` is the feedback form. It posts to the feedback API. The
  header's Feedback link opens the same form as a pop-up over the current
  page; the page itself is where a direct link lands.
- `/map/` is represented by `app/map/page.js`, which intentionally returns
  `null`. The file is still required so Next.js creates the route.

`PersistentMap` dynamically creates `MapApp` on the first visit to `/map/`.
It hides rather than unmounts the map on other routes, preserving loaded
tiles and state when the user returns.

`MapApp` owns the selected year, opacity, visibility, basemap and the
compare-years state. It creates one globe engine and passes its methods to
the controls.

## Globe engine

`web/src/lib/map/chlorosatGlobeEngine.js` creates the MapLibre map and
performs all map-specific work:

- Uses a globe projection with worldwide movement and no regional bounds.
- Fetches precomputed MODIS Terra 16-day NDVI tiles from NASA GIBS.
- Decodes NASA’s indexed PNG palette into NDVI values.
- Recolors NDVI with Chlorosat’s continuous red-to-green display scale.
- Masks water with OpenMapTiles vectors, with a NASA mask fallback.
- Enlarges the native data at close zooms; it does not create additional
  measurement detail.
- Fetches Esri imagery from the Wayback release closest to August 13 of the
  selected year (falls back to current imagery if Wayback is unavailable).
- Draws the Map basemap from OpenFreeMap vector tiles.
- Draws the vegetation change layer when two years are compared (see
  [Vegetation change](#vegetation-change-compare-two-years)).
- Averages the NDVI inside an outline the user draws (`averageNdvi`, see
  [Region average](#region-average-drawn-outlines)).
- Supplies search, movement, geolocation and basemap methods to the UI.
- Builds the credit line in the map's corner, escaping the imagery part
  first (see the design choice below).

“Satellite” and “Map” are two basemap presentations on the same MapLibre
instance. Both remain global and both can show the same NDVI overlay.

Design choice:

- **Output escaping (CWE-79, cross-site scripting):** the credit line is the
  only place the site joins outside data into an HTML string. The pages show
  text as text (React does that), but MapLibre shows its credit as HTML, and
  the imagery part of it is built from Esri's metadata. `buildCreditHtml`
  (`lib/map/imageryCredit.js`) escapes that text (`& < > " '`) before adding
  the fixed credits, so a tag inside it is shown as plain text and never
  runs. The engine still only passes on a four-digit year and one of six
  fixed supplier names; escaping is the second layer, in case a later edit
  passes Esri's own text through. Two guards keep new HTML-building code
  out: the lint rule `react/no-danger` (`web/eslint.config.mjs`) rejects
  `dangerouslySetInnerHTML`, and `tests/unsafeHtmlSinks.test.mjs` fails if
  `web/src` uses calls such as `innerHTML` or `document.write`.

## Vegetation change (compare two years)

The change view shows where NDVI went up or down between two years. It is
calculated in the browser from the same NASA tiles as the one-year view; no
server or pipeline is involved.

In the order things happen:

1. `controls/CompareYears.js` shows the **Compare years** switch in the Data
   menu. The two years are picked with two dots on the Year timeline
   (`controls/YearSelector.js`). Both are display only.
2. `MapApp.changeCompare()` keeps the state and checks the pair with
   `validateYearRange` (`lib/map/inputValidation.js`). A bad pair shows a
   message and draws nothing.
3. The engine's `setCompare()` hides the one-year `veg` layer and shows the
   `vegchange` layer. The year slider, opacity and show/hide settings are kept.
4. For each `vegchange` tile the engine loads both years' NDVI and the
   tile's water outlines. Then `calculateDataChange` subtracts the years (end
   minus start), `removeWater` leaves out lakes and seas, and `plotDataChange`
   colors the result (all three in `lib/map/vegetationChange.js`): teal for a
   gain of 0.1 NDVI or more, orange for a loss of more than 0.1, clear
   otherwise.
5. `controls/ChangeLegend.js` replaces the normal legend. It reads the same
   color table (`CHANGE_CLASSES`) the tiles are colored with.

Design choices:

- **Input validation (CWE-20):** every input is checked where it enters a
  layer. The UI checks the years (`validateYearRange`), the engine checks them
  again (`selectYearRange`, also for the years inside a tile address), and
  the math rejects grids that can't be NDVI (`isValidNdviGrid`: values must
  be from -1 to 1, or NaN for no data).
- **Reliability:** a change tile that can't be drawn is left clear and
  reported to `MapApp`, which shows "Vegetation data couldn't load for these
  years." Nothing is thrown, so the rest of the map keeps working. Picking the
  pair again retries.
- **Complexity:** the math and checks are plain functions in `lib/map/` with
  unit tests; the engine only loads and draws; the controls only display.

NDVI at or below 0 (pavement, bare ground) counts as 0. Water is left clear:
the change layer uses the same OpenFreeMap water outlines as the one-year
layer, because NASA's readings over open water are noise (before this, the
Great Lakes were covered in colored squares). A pixel with no data in either
year is also left clear.

## Region average (drawn outlines)

The **Add region** tool lets a user outline up to five areas on the globe and
shows the average NDVI of the land inside each, for the year on screen or for
both compared years. Like the change view, it is calculated in the browser
from the NASA tiles the map already loads.

In the order things happen:

1. `controls/RegionPanel.js` holds the tool's state. While drawing,
   `controls/useOutlineDrawing.js` turns clicks and drags into corners, and
   `lib/map/regionOverlay.js` draws them on the map.
2. The math in `lib/region.js` keeps every outline simple: no crossing
   lines, never wider than half the globe, and edges across the date line go
   the short way.
3. On Finish, `buildBoundedRegions` checks the corners, and the engine's
   `averageNdvi(points, year)` averages the land pixels whose center is
   inside (`containsPoint`, `calculateRegionStats`). Water and missing data
   are left out.
4. The average is shown in the list (`controls/RegionRow.js`) and on a card
   above the region on the globe (`controls/RegionLabel.js`), on a chip in
   the map's NDVI color (`ndviChipColor`).

Design choices:

- **Complexity:** the math is plain functions in `lib/region.js` with unit
  tests; the engine only reads tiles; the controls only display.
- **Reliability:** each average reads at most 8 NASA tiles (a coarser zoom
  for large outlines). Averages are worked out one at a time and remembered,
  so changing back to a year is instant. A failed tile is skipped; a region
  with nothing left shows "No data".
- **Input validation:** `buildBoundedRegions` rejects corners that aren't
  numbers or are out of range, and `averageNdvi` checks the year.

## Oklahoma first

Chlorosat is mainly about Oklahoma, so `lib/map/oklahoma.js` makes the map
favour it in three small ways. The rest of the world works the same.

- **Start view:** the map opens on, and Reset returns to, a box around
  Oklahoma and parts of its neighbours (`START_VIEW_BOUNDS`). A box, not a
  zoom number, so phones and wide monitors show the same region.
- **Border:** Oklahoma's outline (U.S. Census Bureau, public domain,
  simplified to about 200 m) is drawn a little thicker than the other state
  borders. It fades out by zoom 9.5, where the simplified outline would no
  longer sit exactly on the basemap's border.
- **Loading order:** MapLibre requests the tiles on screen first, so the
  start view loads Oklahoma before anything else. Once that view is idle,
  the engine also downloads NASA's tiles covering Oklahoma for every year,
  one at a time, into Cache Storage, so the Year slider and Compare years
  need no download there. It uses the tile level the start view shows on
  that screen (12 tiles per year on a laptop, about 5 MB for all eight
  years). Stored tiles are not fetched again, and the download is skipped
  when the browser's data saver is on.

## Data processing and caching

NASA, not Chlorosat, calculates the NDVI used by the live site. The browser
does display processing only: decode, recolor, water-mask, smooth and upload
each requested tile to MapLibre.

Cache levels:

1. Raw NASA tiles use browser Cache Storage on secure origins, capped at
   1,500 entries. This survives a refresh.
2. Decoded source tiles and recolored output bitmaps use bounded in-memory
   caches. These are lost on a full refresh.
3. Keeping `PersistentMap` mounted preserves the in-memory caches while
   navigating between routes.
4. Selecting another year clears date-dependent in-memory results.

Therefore a refresh normally rebuilds visible colored tiles, but can rebuild
them from locally cached NASA responses instead of downloading them again.

## External data

| Purpose | Source |
|---|---|
| Vegetation | NASA GIBS, MODIS Terra L3 NDVI 16-day product |
| Satellite basemap | Esri World Imagery and Wayback |
| Street basemap, labels, borders, water | OpenFreeMap, OpenMapTiles and OpenStreetMap contributors |
| Place search | Photon by komoot |

External availability and usage terms affect the map. Attribution is shown
inside the map.

## Static deployment

`npm run build` creates `web/out/`. The deploy workflow sends only that
folder to the VPS; it cannot install or restart anything there. The VPS runs
no Python or satellite processing. The only app code on it is the feedback
API below, which the maintainer installs by hand.

See [DEPLOYMENT.md](DEPLOYMENT.md).

## Feedback API

Chlorosat is a static site plus one small Node API behind nginx. The API
(`server/feedback/`) saves each message from the feedback form as one JSON
file. It has no database, no dependencies, no secrets, and makes no outgoing
connections.

In the order things happen:

1. The form opens as a pop-up (`app/feedback/FeedbackDialog.js`, a browser
   `<dialog>` rendered once beside the header) or on the `/feedback/` page.
   The header's Feedback link and the About page's button
   (`app/feedback/FeedbackPopupLink.js`) open the pop-up; if it can't be
   opened they go to the page.
2. Either way `app/feedback/FeedbackForm.js` collects a topic, a message, an
   optional email and two optional questions (why the visitor uses Chlorosat
   and how easy it is to use, 1 to 5), and sends them with `sendFeedback`
   (`lib/feedback.js`). The page the visitor was on is sent too.
3. nginx passes `POST /api/feedback` to the API, which listens on
   `127.0.0.1` only. nginx also rate-limits the address per visitor.
4. `server.js` applies its limits, `validate.js` checks and cleans every
   field, and `store.js` writes the file.
5. The form shows "Thanks, we got it." only after the API answers that the
   message was saved.

Two more addresses exist for the maintainer's monitoring:
`/api/feedback/health` answers `ok`, and `/api/feedback/inbox` answers `empty`
or `new: N`. Neither ever returns feedback text. The maintainer reads the
responses on the server and passes them on to the team.

Design choices:

- **Input validation (CWE-20):** every field is checked on the server. The
  topic, page and reason must come from fixed lists, the message must be 5 to
  2000 characters, the ease rating must be a whole number from 1 to 5, and
  fields that aren't expected are dropped. The form shows the same limits
  and choices, and a unit test fails if the two disagree.
- **Terminal safety (CWE-150):** control characters are stripped before
  saving, because responses are read in a terminal where escape codes could
  act.
- **File names (CWE-22):** a file's name is made from the clock and random
  bytes only, never from anything a visitor sent, and existing files are
  never overwritten.
- **Limits (CWE-770):** 8 KB per request, 5 posts per visitor per 10 minutes,
  and 300 saved responses per day, on top of nginx's own rate limit.
- **Logs (CWE-117):** nothing a visitor wrote is logged, only the saved
  file's name.
- **Privacy:** the visitor's IP address is used for the rate limit and is
  never saved or logged with the feedback.
- **Reliability:** if the API can't be reached, the form says so, keeps what
  was typed and links to the team's Google Form. Closing the pop-up also
  keeps what was typed. Setting `FEEDBACK_MODE` to
  `"form"` in `lib/feedback.js` turns the whole site back to the Google Form.

## Future offline pipeline

`pipeline/` is a future, separate offline processing path. It is **not used
by the live site**.

The intended future workflow is:

```text
source satellite bands
  → fetch/crop
  → cloud mask and seasonal composite
  → NDVI and visible-light indexes
  → render layers and calculate statistics
  → export a format chosen for a future website integration
```

Only a manual local-file NDVI path is implemented. Fetching, composites,
visible-light detection, statistics, change maps, full multi-year execution
and website integration are not implemented.

There is currently no active pipeline-to-website data contract.
`pipeline/src/chlorosat/export.py` retains the earlier PNG/manifest experiment, but its
output is not committed and the website has no reader for it. A future
integration must be designed and approved before treating that format as a
contract.

Exact module status: [pipeline/README.md](../pipeline/README.md).

## Implemented and missing features

Implemented:

- Worldwide NDVI globe for one selected year.
- Two-year comparison: gained / lost greenness with its own legend.
- Average NDVI inside up to five drawn outlines, for one year or two compared
  years.
- Satellite and street basemaps.
- Year, opacity and visibility controls.
- Search, geolocation and map navigation.
- Responsive static pages and deployment.
- Feedback form (a pop-up on every page, and the `/feedback/` page) with its
  own small API.

Not implemented:

- Statistics beyond the drawn-outline average (e.g. trends, downloads).
- Visible-light vegetation detection.
- Method selection.
- Pipeline-fed map layers.
- Region-specific processing or downloadable outputs.
- Restoring map state from a shared URL.

## Decisions

| Decision | Status |
|---|---|
| Static Next.js export served by nginx | Active |
| Worldwide MapLibre globe | Approved by the team for the current product |
| Browser reads NASA MODIS NDVI directly | Active |
| Vegetation change is calculated in the browser from two NASA NDVI years | Active; plan agreed by the team in person (Dec 2026) |
| Feedback is saved by a small Node API on the VPS, the site's only server code | Active; approved by the team and the VPS owner (Dec 2026) |
| Satellite/Map switch changes basemap layers, not geographic bounds | Active |
| Future offline pipeline remains in the repo but disconnected | Approved; future work |
| Pipeline output format and website integration | Open; requires team approval |
| Landing page is the home page; map code loads only on `/map/` | Proposed; in place, team to discuss |
| Every merge to `main` deploys automatically, with a deploy key locked to the site folder | Proposed; in place, team to discuss ([DEPLOYMENT.md](DEPLOYMENT.md)) |
| Public repository; secrets only in the GitHub `production` environment; the server IP is treated as secret | Repo public at the professor's request; secrets rules in place, team to discuss ([AGENTS.md](../AGENTS.md#security--secrets)) |
