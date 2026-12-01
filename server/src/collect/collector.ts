/**
 * Collects the sources' days into the store, on a schedule, and reads each event page once. The website reads
 * only the store. One date at a time per source, each source at its own pace.
 */
import { readFileSync } from "node:fs";
import { inScope } from "../events/scope";
import type { Log } from "../log";
import type { Store } from "../store";
import { fetchDay, runSkill, type DayFetch, type FetchDayDeps, type SourceError } from "./fetch-day";
import type { DriftReport, IssueFiler } from "./issues";
import { PAGED, pageArgs, toPage } from "./pages";
import { DAYS, due, today } from "./schedule";
import { SOURCES, type Source } from "./types";
import { addDays } from "../clock";
import { findPlaces } from "../places";
import type { geocode } from "../places/geocode";

export interface CollectorOptions {
  store: Store;
  filer: IssueFiler;
  log: Log;
  /** Parent of each skill's own state. */
  stateRoot: string;
  sources?: readonly Source[];
  now?: () => number;
  /** The network. Default: the global fetch. */
  fetch?: typeof fetch;
  fetchDay?: typeof fetchDay;
  runSkill?: typeof runSkill;
  /** Between two event pages of one source. Default 500 ms. */
  pagePauseMs?: number;
  geocode?: typeof geocode;
  /** Between two geocodings. Default 15 seconds: Nominatim allows a scheduled job 4 requests a minute. */
  geocodePauseMs?: number;
  /** Between two looks at what is due. Default a minute. */
  tickMs?: number;
}

const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** So many pages in a row that could not be read end the source's reading for an hour. */
const PAGE_FAILURES = 3;
const DAY_TIMEOUT_MS = 300_000;

const skillVersion = (source: Source): string =>
  JSON.parse(readFileSync(new URL(`../../../skills/${source}/cli/package.json`, import.meta.url), "utf8")).version;

export function createCollector(o: CollectorOptions) {
  const { store, log } = o;
  const now = o.now ?? Date.now;
  const iso = () => new Date(now()).toISOString();
  const sources = o.sources ?? SOURCES;
  const abort = new AbortController();
  const sleep = (ms: number) =>
    new Promise<void>((done) => {
      if (abort.signal.aborted) return done();
      const stop = () => (clearTimeout(timer), done());
      const timer = setTimeout(() => (abort.signal.removeEventListener("abort", stop), done()), ms);
      abort.signal.addEventListener("abort", stop, { once: true });
    });

  /** A fetch that counts. Billetto's Chrome start is none, so it is not in the count. */
  const counted = () => {
    const c = { requests: 0, fetch };
    c.fetch = ((...a: Parameters<typeof fetch>) => (c.requests++, (o.fetch ?? fetch)(...a))) as typeof fetch;
    return c;
  };
  const depsOf = (f: typeof fetch): FetchDayDeps => ({ fetch: f, stateRoot: o.stateRoot });

  // The filer lists the open issues and then posts: one report at a time, and each Fingerprint at most once an hour,
  // since 14 days of one drifting source share it.
  const reported = new Map<string, number>();
  let filing: Promise<unknown> = Promise.resolve();
  function report(source: Source, errors: SourceError[]) {
    for (const fingerprint of new Set(errors.flatMap((e) => (e.kind === "drift" && e.fingerprint ? [e.fingerprint] : [])))) {
      const last = reported.get(fingerprint);
      if (last !== undefined && now() - last < HOUR) continue;
      reported.set(fingerprint, now());
      const r: DriftReport = { fingerprint, source, skillVersion: skillVersion(source), at: iso() };
      filing = filing.then(() => o.filer.file(r)).catch((e) => log("drift_issue_failed", { title: fingerprint, message: (e as Error).message }));
    }
  }

  async function collectDay(source: Source, date: string): Promise<void> {
    const c = counted();
    const started = now();
    const at = iso();
    const r: DayFetch = await (o.fetchDay ?? fetchDay)(source, date, { timeoutMs: DAY_TIMEOUT_MS, deps: depsOf(c.fetch) });
    if (r.ok) {
      store.saveDay(source, date, r.items, at, r.complete);
      changed = true;
    } else {
      store.failDay(source, date, r.errors[0]?.kind ?? "bug", at);
      report(source, r.errors);
    }
    log(r.ok ? "day_collected" : "day_failed", {
      source, date, rows: r.items.length, requests: c.requests, ms: now() - started, ...(!r.complete && { complete: false }),
      ...(!r.ok && { errors: r.errors.map((e) => ({ kind: e.kind, command: e.command, message: e.message.slice(0, 200) })) }),
    });
  }

  const dueOf = (source: Source) => {
    const first = today(now());
    return due(store.states(first, addDays(first, DAYS + 1)), now(), [source]);
  };

  /** Until when a page or a source's pages are left alone (by id, or by source), after they could not be read. */
  const pauses = new Map<string, number>();
  const paused = (key: string) => now() < (pauses.get(key) ?? 0);

  async function readPages(source: Source): Promise<void> {
    if (paused(source)) return;
    const c = counted();
    let read = 0, gone = 0, failed = 0, inARow = 0;
    for (const row of store.unread(source, today(now()), new Date(now() - DAY).toISOString()).filter((r) => r.url && inScope(r) && !paused(r.id))) {
      // the days come first: a slow site's pages must not keep them waiting
      if (abort.signal.aborted || inARow === PAGE_FAILURES || dueOf(source).length) break;
      const r = await (o.runSkill ?? runSkill)(source, pageArgs(row), depsOf(c.fetch));
      if (r.ok) {
        store.savePage(row.id, toPage(r.output), iso());
        changed = true;
        read++;
        inARow = 0;
      } else if (r.error.kind === "input" || r.error.fingerprint?.endsWith("::404")) {
        // taken down since it was listed: no Drift, and asked for again after a day. The daily check notices if every page's address has changed.
        store.savePage(row.id, { page: null, point: null }, iso());
        changed = true;
        gone++;
        inARow = 0;
      } else {
        failed++;
        // longer than the source, so that the next time begins with other pages
        pauses.set(row.id, now() + DAY);
        if (++inARow === PAGE_FAILURES) pauses.set(source, now() + HOUR);
        report(source, [r.error]);
        log("page_failed", { source, id: row.id, kind: r.error.kind, message: r.error.message.slice(0, 200) });
      }
      await sleep(o.pagePauseMs ?? 500);
    }
    if (read || gone || failed) log("pages_read", { source, read, gone, failed, requests: c.requests });
  }

  /** Everything of a source that is due, then its pages not yet read. One at a time; a second call joins the one under way. */
  const flights = new Map<Source, Promise<void>>();
  const broken = new Map<Source, number>();
  async function work(source: Source): Promise<void> {
    // what threw may have kept nothing (a full disk): without a pause it would ask the source again every minute
    if (now() < (broken.get(source) ?? 0)) return;
    try {
      const todo = dueOf(source);
      for (const d of todo) {
        if (abort.signal.aborted) return;
        await collectDay(source, d.date);
      }
      if (todo.length) log("source_done", { source, fetched: todo.length });
      if ((PAGED as readonly Source[]).includes(source)) await readPages(source);
    } catch (e) {
      broken.set(source, now() + HOUR);
      log("source_failed", { source, message: (e as Error).message.slice(0, 300) });
    }
  }
  const visit = (source: Source): Promise<void> => {
    if (!flights.has(source)) flights.set(source, work(source).finally(() => flights.delete(source)));
    return flights.get(source)!;
  };
  /** The store has rows or pages whose places have not been looked for. */
  let changed = true;
  let placesBroken = 0;
  let placing: Promise<void> | undefined;
  const unasked = new Set<string>();
  /** Between two requests of any time, not only of one looking. */
  let geocodedAt = 0;
  const geocodePause = async () => {
    const wait = geocodedAt + (o.geocodePauseMs ?? 15_000) - performance.now();
    if (geocodedAt && wait > 0) await sleep(wait);
    geocodedAt = performance.now();
  };
  /** When no source is at work: the sources' own points come first. A second call joins the one under way. */
  const places = (): Promise<void> =>
    (placing ??= (async () => {
      if (!changed || flights.size || now() < placesBroken) return;
      changed = false;
      try {
        await findPlaces(store, today(now()), log, { now, stopped: () => abort.signal.aborted, pause: geocodePause, failed: unasked, ...(o.geocode && { geocode: o.geocode }) });
      } catch (e) {
        changed = true;
        placesBroken = now() + HOUR;
        log("places_failed", { message: (e as Error).message.slice(0, 300) });
      }
    })().finally(() => (placing = undefined)));
  const prune = () => {
    try {
      store.prune(today(now()));
    } catch (e) {
      log("prune_failed", { message: (e as Error).message.slice(0, 300) });
    }
  };

  return {
    /** One visit to every source. */
    async round(): Promise<void> {
      prune();
      await Promise.all(sources.map(visit));
      await places();
      await filing;
    },
    /** Visits every source, each at its own pace, until it is stopped. */
    async run(): Promise<void> {
      await Promise.all(
        sources.map(async (source, i) => {
          while (!abort.signal.aborted) {
            if (i === 0) prune();
            await visit(source);
            void places();
            await sleep(o.tickMs ?? 60_000);
          }
        }),
      );
    },
    /** Starts nothing more. What is under way is not waited for: the store holds whole fetches only. */
    stop(): void {
      abort.abort();
    },
  };
}
