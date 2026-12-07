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

The site has no backend. Next.js produces plain HTML, JavaScript and CSS in
`web/out/`; nginx only serves those files.

The browser contacts the external map services directly. This makes the live
site independent of `pipeline/`.

## Routes and map lifetime

`web/src/app/layout.js` renders the header, the selected route and
`PersistentMap`.

- `/` is the lightweight landing page.
- `/about/` explains the data and controls.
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
- Supplies search, movement, geolocation and basemap methods to the UI.

“Satellite” and “Map” are two basemap presentations on the same MapLibre
instance. Both remain global and both can show the same NDVI overlay.

## Vegetation change (compare two years)

The change view shows where NDVI went up or down between two years. It is
calculated in the browser from the same NASA tiles as the one-year view; no
server or pipeline is involved.

In the order things happen:

1. `controls/CompareYears.js` shows the **Compare years** checkbox and the
   From / To year pickers. It is display only.
2. `MapApp.changeCompare()` keeps the state and checks the pair with
   `validateYearRange` (`lib/map/inputValidation.js`). A bad pair shows a
   message and draws nothing.
3. The engine's `setCompare()` hides the one-year `veg` layer and shows the
   `vegchange` layer. The year slider, opacity and show/hide settings are kept.
4. For each `vegchange` tile the engine loads both years' NDVI, then
   `calculateDataChange` subtracts them (end minus start) and `plotDataChange`
   colors the result (both in `lib/map/vegetationChange.js`): teal for a gain
   of 0.1 NDVI or more, orange for a loss of more than 0.1, clear otherwise.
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

NDVI at or below 0 (water, pavement) counts as 0, so water shows no change.
A pixel with no data in either year is left clear.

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
folder to the VPS. The VPS does not run Node, Python or satellite processing.

See [DEPLOYMENT.md](DEPLOYMENT.md).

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
- Satellite and street basemaps.
- Year, opacity and visibility controls.
- Search, geolocation and map navigation.
- Responsive static pages and deployment.

Not implemented:

- Statistics.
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
| Satellite/Map switch changes basemap layers, not geographic bounds | Active |
| Future offline pipeline remains in the repo but disconnected | Approved; future work |
| Pipeline output format and website integration | Open; requires team approval |
| Landing page is the home page; map code loads only on `/map/` | Proposed; in place, team to discuss |
| Every merge to `main` deploys automatically, with a deploy key locked to the site folder | Proposed; in place, team to discuss ([DEPLOYMENT.md](DEPLOYMENT.md)) |
| Public repository; secrets only in the GitHub `production` environment; the server IP is treated as secret | Repo public at the professor's request; secrets rules in place, team to discuss ([AGENTS.md](../AGENTS.md#security--secrets)) |
