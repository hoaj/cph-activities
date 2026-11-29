# Railway: the volume, the region, a redeploy, watch paths, traffic and backups

Research for [hoaj/cph-activities#82](https://github.com/hoaj/cph-activities/issues/82) (child of map #65; used by #69, #71 and #90). Dated 2026-11-29. Primary sources only: Railway's docs, pricing page, changelog, blog and CLI source, plus sqlite.org, Bun's docs and source, and (for two details) git's and Playwright's docs. Almost all of Railway's docs pages carry no date, so they are "as read on 2026-11-29". Nothing was run or changed on Railway. "Measured" and "estimate" are mine; anything I could not confirm is marked **unverified**.

## Short answer

- **Volume price and size**: **$0.15 per GB-month**, billed per minute on the space *used*, not the size. The limit is **0.5 GB on Free and Trial, 5 GB on Hobby, 1 TB on Pro** (default 50 GB). One volume per service. It can grow (live, paid plans) but never shrink. A small SQLite file on a 5 GB volume costs about **$0.03 a month** (estimate).
- **US West to EU West**: without a volume, change the region in the service settings, with no downtime and no change to the domain. With a volume the data is migrated and the service is down meanwhile. So **move first, then add the volume**, as #71 decided. The identifiers are `us-west2` and **`europe-west4-drams3a`**; `sfo` is not one of them. Region choice needs Hobby, Pro or the Trial.
- **Redeploy with a volume**: Railway does not let two deployments be active and mounted at once, so **every deploy has a short downtime, also with a health check**. Railway says "a few seconds" in one guide and gives no guarantee. Plan for a few seconds to two minutes (estimate). The old container gets SIGTERM and then SIGKILL, and **the default time between them is 0 seconds**. Set `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` (10 is plenty) and leave overlap at 0.
- **Non-root image**: the volume is mounted as root, so our `bun` user cannot write to it. Railway's answer is `RAILWAY_RUN_UID=0`. The volume is mounted only at runtime, not in the build or the pre-deploy command.
- **SQLite**: safe. WAL with `synchronous=NORMAL` loses nothing that was committed when the process is killed, and a half-written transaction rolls back on the next open. On SIGTERM: stop taking work, `db.close(true)`, `process.exit(0)`. Bun 1.4.3 has SQLite 3.53.4, which has the fix for the 2026 WAL-reset bug.
- **Watch paths** are gitignore-style patterns matched from the repo root. Nothing ties them to the Dockerfile's path or the root directory, so they work with ours. A push that matches nothing creates no new deployment, so the running one stays.
- **Egress**: **$0.05 per GB on every plan**, drawn from the plan's included usage ($1, $5 or $20 a month); no separate free traffic. An ordinary desktop visit is about 2.3 MB, so **about $0.11 per 1,000 visitors** (estimate; $0.04–0.29 over the cases below). Without compression at our server it is about $0.19.
- **CDN**: built in, off by default, no extra charge on any plan, and a cache hit costs no egress. I measured that it answers Range requests with 206 from its cache.
- **Backups**: cost only their own changed data, at the volume price. Daily (kept 6 days), weekly (27), monthly (89). **Whether Hobby has them is contradictory**: the docs name no plan, but the pricing page's table gives them to Pro and Enterprise only. Do not count on them before looking in the dashboard.

## 1. The volume: price, size, limits

| | Free | Trial | Hobby | Pro |
|---|---|---|---|---|
| Plan price | $0 | $5 once, 30 days | $5/month | $20/month |
| Usage included | $1/month | the $5 | $5/month | $20/month |
| Volume size | 0.5 GB | 0.5 GB | 5 GB | 50 GB by default, up to 1 TB self-service |
| Volumes per project | 1 | 3 | 10 | 20 (can be raised) |
| Grow live | no | no | yes | yes |

Sizes, counts and growing: [volumes reference][vol-ref], [Volumes][vol]. Prices and included usage: [Plans][plans], [Free plan][free].

- **Price**: $0.15 / GB / month, listed as $0.000003472222222 / GB / minute ([Plans][plans]; the [pricing page][pricing] rounds the same price to $0.00000006 / GB / second). Billed per GB and minute, invoiced monthly, and "you are only charged for the amount of storage used" ([volumes reference][vol-ref]).
- An empty volume already counts 2–3 % of its size as used, for the filesystem ([volumes reference][vol-ref]). On 5 GB that is 100–150 MB, about $0.02 a month. With a 50 MB database: about $0.03 (estimate). On Hobby it comes out of the included $5.
- **Growing**: live, without downtime, on Hobby and Pro. At 100 % full it is done offline instead, with a restart. **Shrinking is not supported** ([Volumes][vol], [volumes reference][vol-ref]).
- **One volume per service, and no replicas with a volume** ([volumes reference][vol-ref]). That fits one replica.
- 3,000 read and 3,000 write IOPS on every plan ([volumes reference][vol-ref]).
- A deleted volume can be restored for 48 hours through a link in a mail ([volumes reference][vol-ref]). After a plan ends, data is deleted after 30 days (Free/Trial), 60 (Hobby) or 90 (Pro) ([Plans][plans]).
- **The Free plan does not fit**: its services sleep after 5–10 minutes without outbound traffic, so a collector on a schedule in the same process would not run, and it has no region choice ([Free plan][free]).
- The plan we have was not looked up (no Railway access in this task). [The railway-chrome research][rc] assumed Hobby.

## 2. Moving from US West to EU West

**Names**, from the [regions page][regions] and, for the short form, [`railway scale`][scale]:

| Where | US West (California) | EU West (Amsterdam) |
|---|---|---|
| Region identifier (`multiRegionConfig`, IaC, the API) | `us-west2` | `europe-west4-drams3a` |
| Short name in `railway scale` | `us-west` | `eu-west` |
| `X-Railway-Upstream-Zone` debug header | `railway/us-west2` | `railway/europe-west4-drams3a` |

- `sfo` is in neither Railway's regions page nor the rest of its docs (I searched [llms-full.txt][full]) nor anywhere in the CLI's source at `8e55c20`. It looks like an airport code, the form Railway uses for its edge locations ([Edge networking][edge]), so where our `sfo` comes from is **unverified**. Read the service's actual `multiRegionConfig` first.
- One [IaC reference][iac] example writes `europe-west4` without the suffix. The regions page is the safer source.

**Without a volume** (our case now): "The region of a service can be changed at any time, without any changes to your domain, private networking, etc. There will be no downtime" ([regions][regions]). Creating and removing replicas is a staged change; applying it starts the new replica from the existing image and drains the old one, without a full redeploy ([Scaling][scaling]). Our service has no running deployment, so the change is only a setting.

**With a volume**: the volume follows the service's region. The data must be migrated, "which can take a while depending on the size of the volume, and will cause downtime" ([regions][regions]). The migration runs in the pre-deploy phase ([Slow deployments][slow]). A [changelog of 2024-10-25][cl-mig] claimed about 1.5 seconds of downtime whatever the size, but it predates Railway's own hardware and the docs do not repeat it. Attaching a detached volume from another region triggers the same migration ([regions][regions]).

**How:**

- Dashboard: service → Settings → Scale → Regions ([Optimize performance][opt]); then Deploy the staged change.
- CLI: `railway scale --service <name> us-west=0 eu-west=1`. It commits the change at once and sets `deploy.multiRegionConfig` ([`railway scale`][scale], [CLI source][cli-regions]). Use the key the service really has (`sfo=0` if that is what it shows; the CLI accepts an existing key for scaling down). Give both regions: the CLI only *merges* the arguments into what it read from the latest deployment, so `eu-west=1` alone would leave the US replica. Two regions would also be two replicas, which a volume forbids.
- Config as code: `deploy.multiRegionConfig: {"europe-west4-drams3a": {"numReplicas": 1}}` ([reference][cac]). But `railway.json`/`railway.toml` is deprecated: services that do not already use it cannot start, and it stops working on **2027-01-01** ([Config as code][cac-home]; our earlier research had 2026-12-01). Its successor, `.railway/railway.ts`, has `replicas: {"europe-west4-drams3a": 1}` and `volume(name, {region, sizeMB})` ([IaC reference][iac]), and it is applied from the CLI, not read in a deploy. For one service the dashboard or CLI is simpler.
- Check afterwards: `curl -sI -H 'X-Railway-Debug: 1' <address>` returns `X-Railway-Upstream-Zone` ([Edge networking][edge]); in the container, `RAILWAY_REPLICA_REGION` ([variables][vars]).

## 3. A redeploy with a volume

### What Railway does

- "To prevent data corruption, we prevent multiple deployments from being active and mounted to the same service. This means that there will be a small amount of downtime when re-deploying a service that has a volume attached, even if there is a healthcheck endpoint configured" ([volumes reference][vol-ref], [Healthchecks][health]). So two deployments' containers are not meant to have the volume mounted at the same time.
- **The exact order is not documented.** The sentence above implies: build, stop the old container, mount and start the new one, health check, live. The [teardown page][teardown] describes the opposite order (old stopped after the new is active), which is the case without a volume.
- **How long**: "a few seconds" ([Rotate credentials guide][secrets]), "a brief window" ([Roll back guide][rollback]). The whole deploy phase (pull the image, create the container, mount, start) typically takes 30 seconds to 2 minutes, and a large image is slower to pull to a new host ([Slow deployments][slow]). Ours holds Chrome. Whether the image is pulled before the old container stops is **unverified**, so: a few seconds, at worst about two minutes (estimate). The build itself causes no downtime.
- **Health check**: queried until the first 2xx, for up to 300 seconds (`RAILWAY_HEALTHCHECK_TIMEOUT_SEC`); only then does the deployment become active. Not used after that ([Healthchecks][health]). Every second before `/healthz` answers is downtime here, so it must answer at once and not wait for a collection. Without a volume, a failing check leaves the old deployment serving ([Roll back guide][rollback]). With one, whether the old container comes back after a failed check is **unverified**; assume the site is down until a rollback or a fix.
- **Overlap**: `RAILWAY_DEPLOYMENT_OVERLAP_SECONDS`, default 0 ([variables][vars]). It keeps the old deployment running beside the new one, which the volume rule excludes. What Railway does if both are set is **unverified**. Leave it unset.
- **Signals**: SIGTERM, then SIGKILL after `RAILWAY_DEPLOYMENT_DRAINING_SECONDS`, **default 0**. "We do not send any other signals under any circumstances" ([Deployments reference][dep-ref], [variables][vars]). A [2024-01-19 changelog][cl-drain] says the value works up to 3 hours. With the default, a handler may get no time at all. That draining also applies when the old container is stopped *before* the new one is inferred from the docs, not stated, so **unverified**. The drain time is an upper limit: the process can exit sooner.
- **Other redeploys**: variable changes, rollbacks, a crash restart, and deployments Railway starts itself to move the service to another host (Hobby may be moved pre-emptively; cannot be opted out of) ([Deployments reference][dep-ref]). All have the same downtime, so "only on merge" is not a promise.
- **Not at build or pre-deploy**: the volume is mounted when the container starts. Files the image has at the mount path are not on it ("not mounted as overlays"), and a pre-deploy command runs in a separate container without it ([Volumes][vol], [Pre-deploy][predeploy]). So schema migrations run in the server's start. Mount at `/data`, outside `/app`, or the image's files are hidden.
- `RAILWAY_VOLUME_MOUNT_PATH` gives the path at runtime ([Volumes][vol]).

### Permissions

"Volumes are mounted as the `root` user. If you run an image that uses a non-root user, you should set … `RAILWAY_RUN_UID=0`" ([Volumes][vol]). `RAILWAY_RUN_UID` is the UID of the main process ([variables][vars]). Our image has `USER bun` (uid 1000 in [Bun's Dockerfile][bun-docker]). Two ways:

1. **`RAILWAY_RUN_UID=0`**: Railway's documented way. The server, the skills and Chrome then run as root. Chrome refuses to run as root with its sandbox on; Playwright turns the sandbox off by default (`chromiumSandbox: false`, [Playwright][pw]) and `skills/billetto/cli/src/runtime/chrome.ts` does not turn it on, so it should start. That it does, in this image, is **unverified**: try it in Docker with `--user 0`.
2. **Root only to prepare**: an entrypoint that starts as root (the same variable), runs `chown bun:bun /data` and then `exec setpriv --reuid=bun --regid=bun --init-groups bun server/src/index.ts`. `exec` keeps bun as the process that gets SIGTERM. Better isolation, a few lines more; not in Railway's docs and **unverified** there.

The image's current `CMD ["bun", "server/src/index.ts"]` is right for signals: Railway warns only against starting through a package manager, which swallows SIGTERM ([SIGTERM page][sigterm]), and Bun's image entrypoint `exec`s its command ([source][bun-entry]). A start command set on Railway replaces the entrypoint, in exec form ([Start command][start]).

### SQLite's and Bun's side

- **Killed in the middle of a write**: "the partially written transaction should be automatically rolled back the next time the database file is accessed. The recovery process is fully automatic" ([How to corrupt][corrupt]). Committed transactions survive: "Transactions are durable across application crashes regardless of the synchronous setting or journal mode" ([PRAGMA synchronous][pragma]). SIGKILL is an application crash, not a power loss.
- **`synchronous`**: in WAL mode, `NORMAL` cannot corrupt but may lose the last commits on power loss or an OS crash; `FULL` also keeps those ([pragma][pragma]). `NORMAL` is right here: the next collection fetches lost rows again.
- **Checkpoints**: automatic at 1,000 pages (about 4 MB) and when the last connection closes, which then deletes `-wal` and `-shm`. After a kill they stay, and they are **part of the database**: never copy or restore the main file without its `-wal` ([WAL][wal]).
- **Two processes at once** (if it ever happened): allowed on the same host. One writer at a time, and readers do not block. WAL needs shared memory, so it is **not** safe from two hosts or on a network filesystem ([WAL][wal], [FAQ][faq]). Opening while the old process is closing, or while another recovers a crashed database, can give `SQLITE_BUSY` ([WAL §9][wal]), so set `PRAGMA busy_timeout = 5000` first (the default I read in Bun is 0). Railway does not document what its volumes are made of; the rule against two deployments is what protects us.
- **The WAL-reset bug**: versions up to 3.51.2 could, very rarely, corrupt a WAL database that two connections write or checkpoint at the same instant. Fixed in 3.51.3, 2026-03-13 ([WAL §11][wal], page updated 2026-08-25). Bun 1.4.3 (released 2026-10-10) bundles **3.53.4** on Linux ([source][bun-sqlite]), so we are past it.
- **Do not** read or copy the database file with `Bun.file` or `fs` in the process that has it open: closing that file drops SQLite's locks ([How to corrupt §2.2][corrupt]). Copy it with `VACUUM INTO`.
- **Bun**: `db.close(true)` finalizes all statements and releases the file at once; `db.close()` may wait for prepared statements ([bun:sqlite][bun-sqlite-docs]). On `process.exit()` Bun also checkpoints (`TRUNCATE`) and closes the databases of the exiting thread ([source][bun-js]). A process killed by a signal with no listener runs no exit code at all ([OS signals][bun-sig]). `await server.stop()` waits for requests in flight, and `stop(true)` cuts them ([Bun server][bun-server]).
- Measured (Bun 1.4.3 on macOS with Apple's SQLite, 200-row transactions in a loop): SIGTERM with `close(true)`, SIGTERM with only `process.exit(0)`, and SIGKILL all left `integrity_check` = ok and only whole transactions. After SIGKILL a 2.5 MB `-wal` was left and read in on the next open. Not run on Linux or Railway.

### A safe setup

```ts
db.run("PRAGMA busy_timeout = 5000");
db.run("PRAGMA journal_mode = WAL");
db.run("PRAGMA synchronous = NORMAL");

process.on("SIGTERM", () => {
  collector.stop();      // start no new source; what is half fetched is dropped
  server.stop(true);
  db.close(true);        // checkpoint, release the file
  process.exit(0);
});
```

- `bun:sqlite` is synchronous, so the handler never runs inside a write transaction as long as no `await` sits between BEGIN and COMMIT. Write one source and one day in one `db.transaction(...)`.
- Variables: `RAILWAY_DEPLOYMENT_DRAINING_SECONDS=10`, `RAILWAY_RUN_UID=0`; overlap unset.
- Today's handler (`server.stop(); process.exit(0)`) would already be safe for the data.
- A redeploy cuts a collection short. On start the collector should look at what is stale and not wait for the next scheduled time.

## 4. Watch paths

- **Syntax**: gitignore-style, one per line, negation allowed after an including rule ([Build configuration][build]). In [gitignore][gitignore] `*` does not match a slash, `**` does, and a leading slash anchors the pattern.
- **Relative to**: the repo root. Even with a root directory, "patterns still operate from `/`" ([Build configuration][build]). We have none, so the paths are the repo's. Config key: `build.watchPatterns` ([reference][cac]).
- **With `RAILWAY_DOCKERFILE_PATH=/server/Dockerfile`**: the docs have that form (`/build/Dockerfile`, [Dockerfiles][dockerfiles]). The two settings are independent; no page connects them. In that sense watch paths work; that I have not seen it run is the only reservation.
- For the paths in #71:

  ```gitignore
  /server/**
  /skills/*/cli/**
  /.dockerignore
  /package.json
  /bun.lock
  ```

- **No match**: the change "will skip creating a new deployment" ([Build configuration][build]), so the active one stays. Skipped ones appear in the history behind **Show Skipped** ([Autodeploys][auto]; [changelog 2026-05-01][cl-skip]).
- Empty commits trigger nothing when watch paths are set; use **Deploy Latest Commit** in the dashboard ([Autodeploys][auto]).
- Which commits a push is compared with (all its commits, or only the last) is **unverified**. With one squash-merge per push it makes no difference.
- **Wait for CI**: needs a GitHub workflow that runs on push to `main`, which `ci.yml` and `release.yml` do. The deployment is `WAITING` until **every** GitHub Actions check suite on the commit has finished. A failed workflow skips the deployment, and so does more than two hours ([Autodeploys][auto]). So a failing **release** run also blocks a deploy, not only `ci`. On 2026-11-29 the two took 10–90 seconds on `main`. Whether the watch paths are checked before or after the waiting is not documented (**unverified**); either way both must pass.
- Since `main` only takes PRs with green CI, Wait for CI mostly adds the push run and the release. It is a setting per service and needs no change in the repo.

## 5. Egress

- **Price**: $0.05 per GB on every plan. The docs' exact figure, $0.000000047683716 per KB, makes the GB 1,024² KB ([Plans][plans]). It comes out of the same included usage as CPU, RAM and the volume: $1 Free, $5 Hobby, $20 Pro. On its own, $1 is 20 GB ([Free plan][free]). There is no separate traffic allowance.
- **What counts**: outbound data from the service ([Understanding your bill][bill]). Incoming traffic has no price in the list. Private networking is free, a CDN cache hit is free ([CDN][cdn]), and builds are free, base-image downloads included ([Plans][plans]). The collector's requests to the sources count only for what they send. Whether headers and TLS count is **unverified**.
- A hard usage limit (minimum $10) can cap the bill, but when it is reached all workloads are taken offline ([Cost control][cost]).

### Estimate per 1,000 visitors

Measured on 2026-11-29 from our own file (`copenhagen.pmtiles`, 18.9 MB, release `map-data-2026-11-29`) with `pmtiles` 4.3.0: it has no leaf directories, so a visit is one 16 KB header request plus one Range request per tile. The tiles are gzipped inside the file.

| Zoom | Tiles in our box | Total | Median tile |
|---|---|---|---|
| 11 | 6 | 269 KB | 57 KB |
| 12 | 20 | 616 KB | 23 KB |
| 13 | 63 | 1.9 MB | 24 KB |
| 14 | 238 | 3.7 MB | 7 KB |
| 15 | 924 | 11.1 MB | 4 KB |

Assumptions (mine): the first view is the whole city at zoom 11.5; **an ordinary visit** then looks at one district at zoom 13 and pans between three street views at zoom 15; **a heavy visit** looks at four districts at zooms 13, 14 and 15. Desktop 1440×900, phone 390×844, 512 px tiles, nothing in the browser's cache, no CDN. Everything else is 0.75 MB compressed: MapLibre 6.20.0 471 KB gzip (main, worker and CSS, measured), three fonts' 0–255 range 143 KB gzip (measured), one 2x sprite 32 KB (measured), and 100 KB for the page, its script and the events (**assumed**). Uncompressed it is 2.4 MB (MapLibre 1.75 MB, fonts 233 KB, sprite 32 KB, page 400 KB assumed).

| Visit | Tile requests | Tiles | Per visit, compressed | **Per 1,000** | Per 1,000, uncompressed |
|---|---|---|---|---|---|
| First view only, phone | 3 | 0.14 MB | 0.88 MB | **$0.04** | $0.12 |
| First view only, desktop | 7 | 0.29 MB | 1.03 MB | **$0.05** | $0.13 |
| Ordinary, phone | 14 | 0.78 MB | 1.5 MB | **$0.07** | $0.15 |
| Ordinary, desktop | 30 | 1.6 MB | 2.3 MB | **$0.11** | $0.19 |
| Heavy, desktop | 92 | 3.8 MB | 4.6 MB | **$0.21** | $0.29 |
| Upper bound: the whole tile file | – | 18.9 MB | 19.6 MB | **$0.91** | $0.99 |

Even 10,000 ordinary desktop visits a month are about $1.10, inside Hobby's $5 if RAM and CPU leave room. A returning visitor with cached files costs far less. The price of traffic decides nothing here.

- **Compress at our server.** The edge compresses what it serves, so compressing is "optional" ([CDN][cdn]). But that is after the service has sent the bytes, so I take it that the uncompressed size is billed (**unverified**). Serving `.gz`/`.br` versions of the script and the fonts saves about $0.08 per 1,000.
- **Range at the origin**: `new Response(Bun.file(path))` from a Bun file route answers Range with 206 ([Bun routing][bun-routing]).

### CDN

- Off by default, per service, "available on all plans at no additional cost"; works on Railway's own domains ([CDN][cdn]). The page carries a Priority Boarding (beta) banner above "Enable", so it may have to be turned on under feature flags first (**unverified**). Announced 2026-06-04 ([blog][cdn-blog]).
- It caches GET and HEAD responses without `Set-Cookie`, up to 512 MB. The key is method, host, path, query and encoding. Types on its static list (scripts, CSS, images, fonts) are cached for 2 hours without any header; anything else only with `max-age` or `s-maxage` ([CDN][cdn]). **`.pmtiles` and `.pbf` are not on that list**, so send `Cache-Control: public, max-age=31536000, immutable` on a path with the map-data tag in it.
- **Range**: the docs do not mention it. Measured on 2026-11-29 on Railway's own blog, which runs on this CDN (a 48 KB font, location `ams1`): a Range request for a cached file gave `206`, `x-cache: HIT` and the right `content-range`. For an uncached URL the first Range request gave `206` with `x-cache: DYNAMIC`; one second later another range, and then the whole file, were both `HIT`. So the edge seems to fetch the whole file once and cut the ranges itself. For ours that would be 18.9 MB ($0.001) per location and refill, and then nothing. Behaviour with a 19 MB file from our server is **unverified**.
- A deploy clears only cached HTML by default, so the tiles stay. JSON (the events API) is cached only if we send `max-age` ([CDN][cdn]). Cache hits never reach our log or per-address limit. Changes to CDN settings are staged since [2026-10-16][cl-cdn].
- No edge location in Denmark; the nearest listed are Amsterdam, Oslo and Berlin ([list][pops]). The service in Amsterdam is close enough that the CDN is optional. It saves cents and some load on a one-replica server.

## 6. Backups

- **What**: snapshots of the whole volume, manual or scheduled, "such as an SQLite database" included ([Backups][backups]).
- **Plan**: the docs page names none. The comparison table on the [pricing page][pricing] has "Built-in database and volume backups" as a dash for Free and **Hobby** and a tick for Pro and Enterprise. They started in 2024 as a Pro feature ([changelog 2024-11-01][cl-backup]). **Which one holds for Hobby today is unverified**: look for the Backups tab on the service.
- **Schedules** (several can be on at once): daily, kept 6 days; weekly, kept 27 days; monthly, kept 89 days ([Backups][backups]).
- **Price**: the volume's, $0.15 per GB-month, only for data that is not in the volume or another backup (copy-on-write) ([Backups][backups]). For us, cents.
- **Restore**: Backups tab → Restore → a *staged* change that mounts a new volume, named by date, at the same path → Deploy. The old volume is kept, unmounted, with the newer backups ([Backups][backups]; the older [Postgres guide][pgbackup] says newer ones are removed). It is a redeploy, so it has downtime. The unmounted volume counts toward the number of volumes and goes on costing until it is deleted.
- **Limits**: a manual backup may be at most 50 % of the volume's size; wiping a volume deletes its backups; restore only into the same project and environment ([Backups][backups]).
- **SQLite**: whether a snapshot catches the database and its `-wal` at one and the same instant is not documented (**unverified**). If it does, it is like a power cut, which WAL survives. Independent of plan: `VACUUM INTO '/data/backup.db'` makes a consistent copy of a live database ([How to corrupt §1.2][corrupt]), and `railway volume files download` fetches it ([`railway volume`][cli-vol]).

## What this means for #90 (inputs, not decisions)

1. Move the service to `europe-west4-drams3a` while it has no volume and no running deployment. Check that only that region is left.
2. Add one volume at `/data`. Its size on Hobby is 5 GB at most, and you pay for what is used.
3. Variables: `RAILWAY_RUN_UID=0` (or the entrypoint above), `RAILWAY_DEPLOYMENT_DRAINING_SECONDS=10`. Health check `/healthz`, answering before any collection.
4. Watch paths as above, then reconnect GitHub. Wait for CI is optional, and then the release run counts too.
5. `.gz`/`.br` at our server and long `Cache-Control` on the versioned map files. CDN optional.
6. Everything in the store can be fetched again except the coordinates, which take hours at 4 Nominatim requests a minute. A nightly `VACUUM INTO` on the same volume guards against our own mistakes, not against losing the volume.

## Gaps (unverified)

- Which plan the account is on.
- Whether Hobby has volume backups (docs and pricing page disagree), and whether a snapshot is atomic across `.db` and `-wal`.
- The exact order of stop, mount and start with a volume; how long ours is down; whether the image is pulled first; whether draining applies in that order; what overlap does with a volume; whether the old container returns after a failed health check. One real redeploy with `curl` in a loop answers most of it.
- Chrome as root in our image under `RAILWAY_RUN_UID=0`, and the `chown` + `setpriv` variant on Railway.
- Watch paths: compared against which commits; order against Wait for CI. None of it run by me.
- Egress: whether headers and TLS count, and whether the size before or after edge compression is billed. The tiles per visit are an assumption; the page does not exist yet.
- The CDN with our file: Range on 19 MB, `.pmtiles` with `max-age`, and whether Priority Boarding is needed.
- The origin of the name `sfo`.
- The safe-shutdown test was on macOS with Apple's SQLite, not in the Linux image.

## Sources

Read on 2026-11-29. Dates are the pages' own, where they have one.

- Railway docs (undated): [Volumes][vol], [volumes reference][vol-ref], [Backups][backups], [Plans][plans], [Free plan][free], [Understanding your bill][bill], [Cost control][cost], [Regions][regions], [Scaling][scaling], [Optimize performance][opt], [Deployments reference][dep-ref], [Deployment teardown][teardown], [Healthchecks][health], [Slow deployments][slow], [Pre-deploy command][predeploy], [Start command][start], [Node.js SIGTERM][sigterm], [Variables reference][vars], [Build configuration][build], [Dockerfiles][dockerfiles], [GitHub autodeploys][auto], [Config as code][cac-home] and its [reference][cac], [IaC reference][iac], [CDN][cdn], [Edge networking][edge], [`railway scale`][scale], [`railway volume`][cli-vol], guides on [rolling back][rollback], [rotating credentials][secrets] and [Postgres backups][pgbackup], [all docs in one file][full].
- Railway, other: [pricing page][pricing], [list of edge locations][pops], [CDN blog post][cdn-blog] (2026-06-04, updated 2026-07-13), [CLI source][cli-regions] (master at `8e55c20`, 2026-11-28), changelogs of [2024-01-19][cl-drain], [2024-10-25][cl-mig], [2024-11-01][cl-backup], [2026-05-01][cl-skip] and [2026-10-16][cl-cdn].
- SQLite: [WAL][wal] (updated 2026-08-25), [PRAGMAs][pragma], [How to corrupt][corrupt], [FAQ][faq].
- Bun: [bun:sqlite][bun-sqlite-docs], [OS signals][bun-sig], [server][bun-server], [routing][bun-routing]; source at `bun-v1.4.3` (2026-10-10): [SQLite version][bun-sqlite], [closing on exit][bun-js], [Dockerfile][bun-docker], [entrypoint][bun-entry].
- Others: [gitignore][gitignore], [Playwright 1.63 options][pw]. MapLibre 6.20.0's files from jsDelivr; the tile file from our release `map-data-2026-11-29`.

[vol]: https://docs.railway.com/volumes
[vol-ref]: https://docs.railway.com/volumes/reference
[backups]: https://docs.railway.com/volumes/backups
[plans]: https://docs.railway.com/pricing/plans
[free]: https://docs.railway.com/pricing/free-plan
[bill]: https://docs.railway.com/pricing/understanding-your-bill
[cost]: https://docs.railway.com/pricing/cost-control
[pricing]: https://railway.com/pricing
[regions]: https://docs.railway.com/deployments/regions
[scaling]: https://docs.railway.com/deployments/scaling
[opt]: https://docs.railway.com/deployments/optimize-performance
[dep-ref]: https://docs.railway.com/deployments/reference
[teardown]: https://docs.railway.com/deployments/deployment-teardown
[health]: https://docs.railway.com/deployments/healthchecks
[slow]: https://docs.railway.com/deployments/troubleshooting/slow-deployments
[predeploy]: https://docs.railway.com/deployments/pre-deploy-command
[start]: https://docs.railway.com/deployments/start-command
[sigterm]: https://docs.railway.com/deployments/troubleshooting/nodejs-sigterm-handling
[vars]: https://docs.railway.com/variables/reference
[build]: https://docs.railway.com/builds/build-configuration#configure-watch-paths
[dockerfiles]: https://docs.railway.com/builds/dockerfiles
[auto]: https://docs.railway.com/deployments/github-autodeploys
[cac-home]: https://docs.railway.com/config-as-code
[cac]: https://docs.railway.com/config-as-code/reference
[iac]: https://docs.railway.com/infrastructure-as-code/reference
[cdn]: https://docs.railway.com/networking/cdn
[cdn-blog]: https://blog.railway.com/p/railway-cdn
[edge]: https://docs.railway.com/networking/edge-networking
[pops]: https://railway.com/.railway/pops
[scale]: https://docs.railway.com/cli/scale
[cli-vol]: https://docs.railway.com/cli/volume
[cli-regions]: https://github.com/railwayapp/cli/blob/8e55c20e49cfa1812ef9d11448f360be7f6eb96d/src/controllers/regions.rs
[rollback]: https://docs.railway.com/guides/roll-back-bad-deploy
[secrets]: https://docs.railway.com/guides/rotate-credentials-zero-downtime
[pgbackup]: https://docs.railway.com/guides/postgres-backups-restores
[full]: https://docs.railway.com/llms-full.txt
[cl-drain]: https://railway.com/changelog/2024-01-19-environment-creator-pb
[cl-mig]: https://railway.com/changelog/2024-10-25-faster-volume-migrations
[cl-backup]: https://railway.com/changelog/2024-11-01-railway-metal-new-region
[cl-skip]: https://railway.com/changelog/2026-05-01-undoable-deletes
[cl-cdn]: https://railway.com/changelog/2026-10-16-activity-feed-filters
[rc]: https://github.com/hoaj/cph-activities/blob/research/railway-chrome/research/railway-chrome.md
[wal]: https://sqlite.org/wal.html
[pragma]: https://sqlite.org/pragma.html#pragma_synchronous
[corrupt]: https://sqlite.org/howtocorrupt.html
[faq]: https://sqlite.org/faq.html#q5
[bun-sqlite-docs]: https://bun.com/docs/runtime/sqlite
[bun-sig]: https://bun.com/docs/guides/process/os-signals
[bun-server]: https://bun.com/docs/runtime/http/server#server-stop
[bun-routing]: https://bun.com/docs/runtime/http/routing
[bun-sqlite]: https://github.com/oven-sh/bun/blob/bun-v1.4.3/src/jsc/bindings/sqlite/sqlite3_local.h#L150
[bun-js]: https://github.com/oven-sh/bun/blob/bun-v1.4.3/src/jsc/bindings/sqlite/JSSQLStatement.cpp#L285-L322
[bun-docker]: https://github.com/oven-sh/bun/blob/bun-v1.4.3/dockerhub/debian/Dockerfile
[bun-entry]: https://github.com/oven-sh/bun/blob/bun-v1.4.3/dockerhub/debian/docker-entrypoint.sh
[gitignore]: https://git-scm.com/docs/gitignore#_pattern_format
[pw]: https://github.com/microsoft/playwright/blob/v1.63.0/docs/src/api/params.md
