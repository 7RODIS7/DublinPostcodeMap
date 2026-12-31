# DublinPostcodeMap

[Open the live map](https://7rodis7.github.io/DublinPostcodeMap/)

Interactive map of Dublin postal areas for comparing neighborhoods, sharing local references, and discussing where to live.

The app combines:
- classic Dublin postal districts such as `D1-D24` and `D6W`
- nearby suburban Eircode routing key areas such as `A94`, `A96`, `K36`
- a low-noise Leaflet map with adjustable polygon opacity
- sidebar navigation for districts, neighborhoods, streets, and other local places
- starter district fit scores, tiers, lifestyle tags, and transport overlays

## Features
- Transparent district overlays that keep the basemap readable
- In Settings, choose Extended to show the code, grade and average for every label. At zoom 12 and above each label also shows six scores. Zoom in to reveal crowded labels and park markers. Tap **?** for layer details.
- Search by short code or routing key, including separate D06 and D6W. Use **Expand** for a larger selection panel on phones.
- Sidebar search with matching places expanded. Use **Filters** for score, lifestyle and sorting. On short screens the filters start collapsed.
- Places marked **Area view** focus their district because precise coordinates are unavailable.
- Saved points stay in this browser. Export them as JSON for backup. Import validates the whole file and asks before replacing an existing list.
- Selection panel with summary, metrics, tags, and quick Google Maps handoff
- Local Daft shortlist for saving listing links, addresses, notes, and map points
- Curated green-place markers for parks, playgrounds, seafront walks, and public nature spots
- Transport overlays for rail, Luas, main bus corridors, and planned MetroLink
- Static local data loading with no paid map API dependency

## Reading the area cards

- Boundaries use the open Autoaddress postcode KML with shared-edge corrections. Reviewed coastal sections and Lambay follow the [OpenStreetMap high-water line](https://wiki.openstreetmap.org/wiki/Tag:natural%3Dcoastline). Exposed tidal flats may be outside the colour fill. The [postal GeoJSON](public/data/dublin-postal-areas.geojson), [coastal data](scripts/postal-coast.json) and updated Dollymount and Skerries points include [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) data under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Treat them as a guide. Check an address with [Eircode Finder](https://finder.eircode.ie/).
- [CSO HPM08](https://data.cso.ie/table/HPM08) supplies the median price for household purchases filed over 12 months through October 2026 by routing key, across dwelling and buyer types. Recent figures are provisional. Individual valuations and rents can differ substantially.
- [CSO CJA11](https://data.cso.ie/table/CJA11) gives recorded counts for four offence groups in 2024 and 2025 by Garda station. We matched 41 stations to [Dublin City Council points](https://data.gov.ie/dataset/garda-station-dcc) to suggest stations inside each outline. The [reporting boundaries](https://www.cso.ie/en/methods/surveybackgroundnotes/recordedcrime/) differ from postal boundaries. Counts depend on population, visitors and reporting. They do not measure personal risk. The fit scores remain independent of these series.
- [NTA / Transport for Ireland GTFS](https://data.gov.ie/dataset/nta-gtfs) supplies scheduled tracks and selected bus corridors. Stop names use rail and Luas platform locations from feeds starting 30 December 2026. A station can span two areas. The map shows typical bus paths per direction and no live service information. [MetroLink](https://www.metrolink.ie/about-the-project/route-description/) is a planned alignment.
- The park sample includes up to three named parks per area using an interior point in each outline. It is separate from the curated markers. Missing entries indicate limited coverage. Verify public access and entrances before visiting. Data from 15 March 2026 and basemap © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
- CSO, Dublin City Council and NTA data adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The map combines and filters these sources independently.

## Stack
- React
- TypeScript
- Vite
- Leaflet + react-leaflet
- Node.js data prep scripts

## Local Development
```bash
npm install
npm run dev
```

Windows launch helpers:

```text
start-dev.cmd
start-prod.cmd
```

The development helper starts Vite. The production helper builds the app and opens a local preview. Both helpers install missing dependencies and fetch district geometry if its file is missing.

Build the production bundle and start a local preview:

```bash
npm run build
npm run preview
```

## Data Refresh
Postal areas, transport, and generated green-space scores are prepared offline and committed as static app data.

Refresh them when needed:

```bash
npm run fetch:districts
npm run fetch:transport
npm run fetch:green
```

Normal postal refreshes apply the checked-in coastal segments after aligning shared boundaries. Use `npm run fetch:districts -- --cached` to reuse `data/raw/eircode-routing-keys.kml`. A changed base geometry stops the refresh before it can apply obsolete vertex indices.

To update the coastline, run this query in Overpass and save the JSON response in `data/raw/coast/coast.json`.

```text
[out:json][timeout:60];way["natural"="coastline"](53.145,-6.34,53.69,-5.955);out geom;
```

Use the following offline steps with Shapely 2.1+. Omit `--cached` on the first command to download a new KML. Review the anchors in `scripts/prepare-coast.py` against the generated base before rebuilding. Only the listed outer sections and the existing Lambay part of K56 are replaced.

```bash
npm run fetch:districts -- --cached --base-only
python scripts/prepare-coast.py
npm run fetch:districts -- --cached
python scripts/validate-coverage.py
npm run validate:subareas
```

Check dry land, roads and offshore points on both sides of the estuaries before committing the snapshot and GeoJSON together. No coastline queries run in the browser.

To rebuild the area cards, keep the generated green-space files and transport archives from the commands above. Save [HPM08](https://ws.cso.ie/public/api.restful/PxStat.Data.Cube_API.ReadDataset/HPM08/JSON-stat/2.0/en) and [CJA11](https://ws.cso.ie/public/api.restful/PxStat.Data.Cube_API.ReadDataset/CJA11/JSON-stat/2.0/en) as HPM08.json and CJA11.json under `data/raw/area-facts/`, along with the DCC Garda station GeoJSON as stations.geojson. Run `npm run prepare:areas`. Review source dates, station matches, attribution and test expectations before publishing. The browser only needs the prepared files.

Use `npm run fetch:transport -- --cached` to reuse local archives and the cached MetroLink alignment. Set GTFS_SNAPSHOT for both transport and area preparation to read an alternative directory of original GTFS_*.zip downloads.

Optional validations:

```bash
npm run validate:transport
npm run validate:subareas
```

For a full pairwise overlap and seam check run `python scripts/validate-coverage.py` with Shapely 2.1 or later and GEOS 3.12 or later. This check also preserves four source cutouts in D13.

## Testing
```bash
npm run validate:subareas
npm run validate:transport
npm run test:e2e
```

Playwright covers the main user flows:
- loading the app
- selecting districts
- hiding and reopening the sidebar
- toggling labels and transport overlays
- filtering by score range and lifestyle tags
- saving Daft listing points from Google Maps coordinates
- reaching map settings and selection details on a small screen
- delayed geometry, invalid imports, cancelled deletion and storage failures
- toggling curated green-place markers
- opening Google Maps handoff links

## GitHub Pages
This project is a static Vite app and can be published directly on GitHub Pages.

The repository includes:

```text
.github/workflows/deploy-pages.yml
```

Setup steps:
1. Push the project to the `main` branch.
2. Open `Settings -> Pages` in GitHub.
3. Choose `Source -> GitHub Actions`.
4. GitHub will build the app and publish the generated `dist` output.

You do not need to point Pages at a specific `index.html` file. The workflow uploads the built site with `dist/index.html` at the root of the published artifact.

## Notes
- The app loads postal geometry from static files in `public/data`.
- `A/K` routing key boundaries are practical guide areas rather than strict official An Post polygons.
- `Green` scores are generated from public-access OSM green and outdoor spaces and try to avoid counting private club land as a benefit.
- Standard OSM tiles are fine for a low-traffic shared project. If the site grows, consider a more robust tile setup.

## Project Structure
```text
public/
  data/
    dublin-postal-areas.geojson
    dublin-transport.geojson

scripts/
  fetch-dublin-postal.js
  fetch-dublin-transport.js
  fetch-dublin-green.js
  prepare-area-facts.js
  postal-seams.js
  postal-coast.json
  prepare-coast.py
  validate-coverage.py
  validate-subareas.js
  validate-transport.js

src/
  components/
  data/
  lib/
  styles/
```
