# cph-activities server

The public map website of Copenhagen events, under construction ([the map](https://github.com/hoaj/cph-activities/issues/65)). For now it holds what the collector is built from, and an HTTP server that answers the health check and the icons. Where things go is decided on [Where does the code live](https://github.com/hoaj/cph-activities/issues/71).

The server that was here before, and the planner, are at the tag [`mcp-server-last`](https://github.com/hoaj/cph-activities/tree/mcp-server-last).

| Folder | What |
|---|---|
| `src/collect` | `fetchDay` (one source, one day), normalising, the per-source caps, the Drift filer. |
| `src/events` | Rows to events: `toEvents(rows, day)`, pure. |
| `public` | The logo. |
| `data` | The eleven areas, and the pin of the map data (below). |
| `tests/fixtures/snapshot.json` | A recording of public listings for 18, 21 and 22 Nov 2026 in `Item` shape, with rows of two sources the website does not use (wannasport, dmi's weather). Its teaterbilletter times are corrected by the hour that source was read wrong by then (#95). |

A PR that changes only this folder, `GLOSSARY.md` or the root `README.md` needs no version bump.

## What it serves

| Route | What |
|---|---|
| `GET`/`HEAD /healthz` | `200 ok`. Starts no Chrome and calls no source; not logged. |
| `GET`/`HEAD /icon.svg`, `/icon.png` (512x512), `/icon-192.png`, `/favicon.ico` | The compass logo from `public/`, read once at start. `Cache-Control: public, max-age=86400`. |
| anything else | a bare `404`. |

Logs are JSON lines on stderr. Every line passes through a redactor that hides bearer tokens and the secret in an address of the retired server.

## fetchDay

```ts
import { fetchDay } from "./src/collect/fetch-day";

const r = await fetchDay("kultunaut", "2026-11-28", { deps: { fetch: counter.fetchFor("kultunaut"), stateRoot: "/data" } });
// r = { source, date, ok, items: Item[], errors: SourceError[], rawCount, calls }
```

- Sources: kulturkbh, billetto, kultunaut, brugbyen, teaterbilletter, kglteater, absalon, visitorservice (Christmas markets), culturebox and hangaren (club nights).
- Each skill is imported from `skills/<skill>/cli/src/{main,site,registry}.ts` and called as `run(argv, { site, operations, commands, deps })` with fixed broad arguments. Nothing in a skill changes. The skills keep their own `node_modules`; run `bun install` in each `skills/*/cli`.
- `deps.env` is per call, with `SITE_CLI_HOME=<stateRoot>/<source>` (default `<tmp>/cph-state/<source>`). `deps.fetch` replaces the skill's network fetch. Billetto reads `SITE_CLI_CHROME` from `process.env`, not `deps.env`; its Chrome start is no `fetch`, so the collector counts it with `counter.record("billetto")`.
- It never throws for a source. A failing call becomes an entry in `errors` with the envelope's `kind` (never `instanceof`: each skill has its own runtime copy): `drift` (exit 3, with `fingerprint`), `network` (5), `input` (2: a missing Chrome, not Drift), `session` (4), `bug` (1) and `timeout` (the call took longer than `opts.timeoutMs`, default 120 s). Calls that did succeed still return their items.
- brugbyen filters on the site by audience: `opts.audience` makes one call for one group (børn, unge, voksne); without it all three are asked and merged. kultunaut reads the whole day (`--all`, 20 to 50 requests), without what lasts three days or more; one that does not go on to its end is not `ok`.
- `runSkill(source, argv, deps)` runs one other command of a skill, such as an event's page.

## toEvents

`toEvents(rows, day)` makes the events of one day (05:00 to 05:00) from the rows of any sources; hand in the next date's rows too. The rules are in [What is an event in the API?](https://github.com/hoaj/cph-activities/issues/70).

- Out of scope is KultuNaut's own genres for training, courses, church services and cinema, and class words in its titles (`scope.ts`). An event stays if any of its rows is in scope, and goes if a source lists it only as cancelled.
- A row becomes one showing per start (`showings.ts`). A brugbyen row showing another date than the one it was found on gives none, unless `row.page.days` lists that date.
- Showings are joined around a lead (`merge.ts`): title, start within 30 minutes, place (venue names, or points within 300 m). `row.page` (what an event's own page adds), and `row.point` where the source gives none, are the collector's to fill; without them rows are joined on venue names alone, or on identical titles when one has no place.
- Billetto gives nearly every event a point (not its placeholder) and the whole text. A series is on the days it lists, though its time may be another date's (`extra.timeMayDiffer`, which the merge takes as it is); its end is known only for its last day. One with only a period is ongoing once it has begun.
- A text the source cut off ends with "..." after its last whole word.

## Drift issues

On Drift the filer opens one GitHub issue, titled `collector: <Fingerprint>` and labelled `collector` (shapes only: Fingerprint, source, skill version, time), unless an open issue is titled with the bare Fingerprint: that one is the daily drift check's or a user's. While the collector's own is open, at most one comment a day is added.

## The map data

**Areas.** `data/areas.geojson` (for placing events) and `data/areas-simple.geojson` (simplified at 10 m, for the browser): Copenhagen's ten districts and Frederiksberg in WGS84. Each has `id` (the municipality's `bydel_nr` as text, or `frederiksberg`), `name` and `frame` (`[west, south, east, north]` of its largest part: Indre By has three sea forts). Remake them with `bun server/scripts/make-areas.ts`.

**Tiles, fonts and sprites** are not in git, since installing the plugin clones this repo. They are `map.tar.gz` on a release tagged `map-data-<date>`, pinned by tag and SHA-256 in `data/map.json`; `bun server/scripts/get-map.ts` (which the Dockerfile runs) fetches them into `server/map/`:

| Path | What |
|---|---|
| `copenhagen.pmtiles` | A Protomaps extract, zoom 0–15, from 12.42 to 12.77 and 55.58 to 55.75. Outside it there is nothing to draw, so the page sets `maxBounds`. |
| `fonts/<font>/<range>.pbf` | The four Noto Sans fonts `@protomaps/basemaps` asks for. |
| `sprites/<flavor>[@2x].{json,png}` | The sprites of the flavors `light`, `grayscale` and `white`. |
| `LICENSES.txt` | Where they come from. |

To refresh them: `bun server/scripts/make-map.ts <build>`, upload with the command it prints (the release must not become the repo's Latest), then commit `data/map.json`. Never change or delete a published one, since an older commit's image needs it: to pack the same build again, give the script a new tag.

**The page must show**, on the map (MapLibre adds none of it by itself from a PMTiles source):

- `© OpenStreetMap`, linked to https://www.openstreetmap.org/copyright (the tiles, ODbL)
- `Bydele: Københavns Kommune (CC BY)`. `Kommunegrænse: Klimadatastyrelsen, DAGI (CC BY 4.0)`.
- only with the `light` flavor and only if the page can be zoomed out past 7 (the style fades landcover out there): the credit on https://esa-worldcover.org/en/data-access

## Environment

| Variable | Meaning |
|---|---|
| `PORT` | Port to listen on. Default 8080 (Railway sets it). |
| `TRUST_PROXY` | Default on: the client address in the log is the last entry of `X-Forwarded-For` (what Railway's proxy appends). Set `0` to use the socket address. |
| `SITE_CLI_CHROME` | Path to Chrome for the Billetto skill. The image sets `/opt/google/chrome/chrome`. |

Read by modules the server does not start yet (the collector will):

| Variable | Meaning |
|---|---|
| `SOURCE_CAP_PER_HOUR` | Upstream requests one source may make in a sliding hour (`counterFromEnv`). Defaults per source: kultunaut 150, visitorservice 60, every other source 30. This variable sets the default for sources without their own entry; `SOURCE_CAP_PER_HOUR_<SOURCE>` (e.g. `SOURCE_CAP_PER_HOUR_KULTUNAUT=300`) overrides any one source. Counted by a wrapper around each skill's `fetch`, retries and pages included. |
| `GITHUB_TOKEN` | Secret. A fine-grained personal access token for the repository `hoaj/cph-activities` only, with the single permission **Issues: read and write** (and nothing else). It files Drift issues (`filerFromEnv`). Without it the issue is logged instead (`drift_issue_would_file`). |
| `GITHUB_REPO` | The repository for those issues. Default `hoaj/cph-activities`. |

## The logo

`public/icon.svg` is the source; `icon-512.png`, `icon-192.png` and `favicon.ico` (an ICO holding a 64x64 PNG) are generated from it. After changing the SVG, run `bun server/scripts/make-icons.ts` (headless Google Chrome; `SITE_CLI_CHROME` overrides the path) and commit the three files.

## Run and test

```sh
cd server && bun install
bun scripts/get-map.ts   # the map data, into map/
bun start
bun test            # in server/, or `bun test server` from the repo root
bun run typecheck
```

## Run in Docker

The build context is the repo root, because the image copies `server/` and `skills/`. Google Chrome ships for amd64 only, so on an Apple-silicon Mac add `--platform linux/amd64`.

```sh
docker build --platform linux/amd64 -f server/Dockerfile -t cph-server .
docker run --rm -p 8080:8080 cph-server
curl localhost:8080/healthz
```

The image is `oven/bun:1.4.3-debian` plus `google-chrome-stable` and `fonts-noto-core`, runs as the image's non-root `bun` user and starts `bun server/src/index.ts` on `$PORT`. Each of `server/` and `skills/*/cli` gets its own production `node_modules`.

## Railway

One service from this folder's Dockerfile, with the repo root as build context: `RAILWAY_DOCKERFILE_PATH=/server/Dockerfile`, root directory unset, health check `/healthz`, one replica. It is taken down and not connected to GitHub until the website is deployed (see the map).
