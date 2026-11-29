# cph-activities server

The public map website of Copenhagen events, under construction ([the map](https://github.com/hoaj/cph-activities/issues/65)). For now it holds what the collector is built from, and an HTTP server that answers the health check and the icons. Where things go is decided on [Where does the code live](https://github.com/hoaj/cph-activities/issues/71).

The server that was here before, and the planner, are at the tag [`mcp-server-last`](https://github.com/hoaj/cph-activities/tree/mcp-server-last).

| Folder | What |
|---|---|
| `src/collect` | `fetchDay` (one source, one day), normalising, the per-source caps, the Drift filer. |
| `src/events` | Text helpers and the Danish keyword lists. |
| `public` | The logo. |
| `tests/fixtures/snapshot.json` | A recording of public listings for 18, 21 and 22 Nov 2026 in `Item` shape, with rows of two sources the website does not use (wannasport, dmi's weather). |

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
- brugbyen filters on the site by audience: `opts.audience` makes one call for one group (børn, unge, voksne); without it all three are asked and merged. kultunaut makes two calls (the day, and from 17:00) because a day can hold more than the 200-row ceiling.
- `runSkill(source, argv, deps)` runs one other command of a skill, such as an event's page.

## Drift issues

On Drift the filer opens one GitHub issue, titled `collector: <Fingerprint>` and labelled `collector` (shapes only: Fingerprint, source, skill version, time), unless an open issue is titled with the bare Fingerprint: that one is the daily drift check's or a user's. While the collector's own is open, at most one comment a day is added.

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
