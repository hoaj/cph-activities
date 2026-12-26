/**
 * Collects the sources' days into the store, on a schedule, reads each event page once, and has each event analysed
 * once (hoaj/hvaskerder#144), and reads the organisers' own pages again before each day, for a cancellation (#154).
 * The website reads only the store. One date at a time per source, each source at its own pace.
 */
import { readFileSync } from "node:fs";
import { analyseDays, FAILURES, TRIES, type ask, type LlmConfig } from "../analyse";
import { archivePast } from "../archive";
import { inScope } from "../events/scope";
import type { Log } from "../log";
import type { Store } from "../store";
import { join } from "node:path";
import { EXTRA_SKILL, fetchDay, runSkill, type DayFetch, type FetchDayDeps, type SourceError, type Visit } from "./fetch-day";
import { daysOf, EVENT_PAGE_EVERY, facebookArgs, FRESH_FOR, pagesDue, pagesGone, pagesStore, RETRY_AFTER } from "./facebook";
import type { FailureReport, IssueFiler } from "./issues";
import { askHome, homeKey, homeOf, homePage, homeQuestion, homesDue, quotedYes, readHome, type HomePage } from "./homes";
import { PAGED, pageArgs, toPage } from "./pages";
import { missingPins, PINS_LABEL, PINS_TITLE, pinsBody } from "./pins";
import { DAYS, due, today } from "./schedule";
import { SOURCE_DEFS } from "./sources";
import { sourcesOf, type Source } from "./types";
import { addDays, copenhagen, days } from "../clock";
import { findPlaces } from "../places";
import { geocode as geocodeOf } from "../places/geocode";

/** What every city's collector takes its turn at. */
export interface Share {
  /** Every source is due at the same hours: so many at once at most, the others wait their turn, so the server's memory does not grow with the number of sources. */
  free: number;
  waiting: (() => void)[];
  /** When the geocoder may be asked next (performance.now()). */
  geocodeAt: number;
}
export const createShare = (atOnce = 8): Share => ({ free: atOnce, waiting: [], geocodeAt: 0 });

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
  /** Between two event pages of one source, and two organisers' pages. Default 500 ms. */
  pagePauseMs?: number;
  /** Between two Facebook pages. Default 5 seconds. */
  facebookPauseMs?: number;
  /** The Facebook pages to follow. Default: server/cities/kbh/facebook-pages.json. */
  facebookPages?: readonly string[];
  /** A proxy (http://user:password@host:port) that Facebook's pages are read through while Facebook walls the server's own address, and the sources marked `throughProxy` always. */
  facebookProxy?: string;
  geocode?: typeof geocodeOf;
  /** Between two geocodings. Default 15 seconds: Nominatim allows a scheduled job 4 requests a minute. */
  geocodePauseMs?: number;
  /** Between two looks at what is due. Default a minute. */
  tickMs?: number;
  /** What the cities' collectors have in common. Default: this one's own. */
  share?: Share;
  /** The analysis, and the organisers' pages, are off without it. */
  llm?: LlmConfig | null;
  ask?: typeof ask;
  askHome?: typeof askHome;
}

const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** So many pages in a row that could not be read end the source's reading for an hour. */
const PAGE_FAILURES = 3;
const DAY_TIMEOUT_MS = 300_000;
/** A visit with no row is failing (`empty`) when the source has given at least so many events for its dates before: one or two may go legitimately. */
const EMPTY_AFTER = 3;
/** Read when a report needs it, and never the reason a visit stops: "unknown" when it cannot be read. */
const skillVersion = (source: string): string => {
  try {
    return String(JSON.parse(readFileSync(new URL(`../../../skills/${source}/cli/package.json`, import.meta.url), "utf8")).version);
  } catch {
    return "unknown";
  }
};

export function createCollector(o: CollectorOptions) {
  const { store, log } = o;
  const now = o.now ?? Date.now;
  const iso = () => new Date(now()).toISOString();
  const { city } = store;
  const share = o.share ?? createShare();
  const sources = o.sources ?? sourcesOf(city);
  const abort = new AbortController();
  const sleep = (ms: number) =>
    new Promise<void>((done) => {
      if (abort.signal.aborted) return done();
      const stop = () => (clearTimeout(timer), done());
      const timer = setTimeout(() => (abort.signal.removeEventListener("abort", stop), done()), ms);
      abort.signal.addEventListener("abort", stop, { once: true });
    });

  /** A fetch that counts. Billetto's Chrome start is none, so it is not in the count. */
  const counted = (source?: Source) => {
    const c = { requests: 0, fetch };
    const proxy = source && SOURCE_DEFS[source].throughProxy ? o.facebookProxy : undefined;
    c.fetch = ((url: Parameters<typeof fetch>[0], init?: RequestInit) => (c.requests++, (o.fetch ?? fetch)(url, proxy ? { ...init, proxy } : init))) as typeof fetch;
    return c;
  };
  const depsOf = (f: typeof fetch): FetchDayDeps => ({ fetch: f, stateRoot: o.stateRoot });
  /** A skill whose requests go from its own Chrome gets no fetch: one handed in would replace that Chrome. Not counted either. */
  const depsFor = (source: Source, f: typeof fetch): FetchDayDeps => {
    const { fromChrome, retryDelays } = SOURCE_DEFS[source];
    return { ...(fromChrome ? { stateRoot: o.stateRoot } : depsOf(f)), ...(retryDelays && { retryDelays }) };
  };

  // The filer lists the open issues and then posts: one call at a time. A subject (a source's days, its pages, a step)
  // that fails twice in a row is reported, each issue at most once an hour, since 14 days of one source share it; one
  // that works again has its issues closed.
  let filing: Promise<unknown> = Promise.resolve();
  const queue = (what: string, call: () => Promise<unknown>) => {
    filing = filing.then(call).catch((e) => log("issue_failed", { title: what, message: (e as Error).message }));
  };
  const reported = new Map<string, number>();
  /** Failed turns in a row, by subject. */
  const failing = new Map<string, number>();
  /** Subjects that may have an open issue from before this start, closed when they first work. */
  const maybeOpen = new Set<string>([...sources.flatMap((s) => [s, `${s} pages`, ...(EXTRA_SKILL[s] ?? [])]), "places", "prune", "analyse"]);
  function turnFailed(subject: string, source: string | null, errors: { kind: string; fingerprint?: string }[]) {
    const n = (failing.get(subject) ?? 0) + 1;
    failing.set(subject, n);
    if (n < 2) return;
    for (const e of new Map(errors.map((e) => [e.kind === "drift" && e.fingerprint ? e.fingerprint : e.kind, e])).values()) {
      const r: FailureReport = { source: subject, kind: e.kind, ...(e.kind === "drift" && e.fingerprint && { fingerprint: e.fingerprint }), ...(source && { skillVersion: skillVersion(source) }), at: iso() };
      const key = `${subject}\0${r.fingerprint ?? r.kind}`;
      const last = reported.get(key);
      if (last !== undefined && now() - last < HOUR) continue;
      reported.set(key, now());
      queue(key, () => o.filer.file(r));
    }
  }
  function turnWorked(subject: string) {
    // what GitHub could not close is tried again at the next turn that works
    if ((failing.get(subject) ?? 0) >= 2 || maybeOpen.has(subject)) queue(`collector: ${subject}`, async () => { if ((await o.filer.resolve(subject, iso())) === null) maybeOpen.add(subject); });
    // a failure that comes back after this is a new one: reported at once, not an hour after the last
    for (const key of reported.keys()) if (key.startsWith(`${subject}\0`)) reported.delete(key);
    failing.delete(subject);
    maybeOpen.delete(subject);
  }

  /** One date of a source. */
  async function collectDay(source: Source, date: string, warnings: SourceError[], asked: Set<string>, visit: Visit): Promise<DayFetch> {
    const c = counted(source);
    const started = now();
    const at = iso();
    const r: DayFetch = await (o.fetchDay ?? fetchDay)(source, date, { city, timeoutMs: DAY_TIMEOUT_MS, deps: depsFor(source, c.fetch), visit });
    warnings.push(...r.warnings);
    r.asked.forEach((s) => asked.add(s));
    if (r.ok) {
      store.saveDay(source, date, r.items, at, r.complete);
      changed = true;
    } else {
      store.failDay(source, date, r.errors[0]?.kind ?? "bug", at);
    }
    store.countLoad(source, copenhagen(now()).slice(0, 10), c.requests);
    log(r.ok ? "day_collected" : "day_failed", {
      source, date, rows: r.items.length, requests: c.requests, ms: now() - started, ...(!r.complete && { complete: false }),
      ...(!r.ok && { errors: r.errors.map((e) => ({ kind: e.kind, command: e.command, message: e.message.slice(0, 200) })) }),
      ...(r.warnings.length > 0 && { warnings: r.warnings.map((e) => ({ kind: e.kind, command: e.command, message: e.message.slice(0, 200) })) }),
    });
    return r;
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
    const errors: SourceError[] = [];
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
        errors.push(r.error);
        log("page_failed", { source, id: row.id, kind: r.error.kind, message: r.error.message.slice(0, 200) });
      }
      await sleep(o.pagePauseMs ?? 500);
    }
    if (read || gone || failed) {
      store.countLoad(`${source} pages`, copenhagen(now()).slice(0, 10), c.requests);
      log("pages_read", { source, read, gone, failed, requests: c.requests });
    }
    // one reading is one turn: failed when at least half its pages failed (one odd page among many is no fault of the
    // source), working when pages were read and none failed
    if (errors.length && failed >= read) turnFailed(`${source} pages`, source, errors);
    else if (read && !errors.length) turnWorked(`${source} pages`);
  }

  const facebook = pagesStore(join(o.stateRoot, "facebook-readings.json"));
  const facebookPages = o.facebookPages ?? city.facebookPages;
  // an issue a page left open before a restart is closed by the page's first reading after it
  if (sources.includes("facebook")) for (const p of facebookPages) maybeOpen.add(`facebook ${p}`);
  /**
   * Facebook's pages, each on its own and kept from its last good reading (see ./facebook): the pages due, until the
   * first that fails, then every date of the website from what each page last gave. Once Facebook walls the server's own
   * address, the pages are read through the proxy, when there is one.
   */
  const walled = () => now() < (facebook.state.walledUntil ?? 0);
  const held = () => now() < (facebook.state.heldUntil ?? 0) || (walled() && !o.facebookProxy);
  /** Returns how many pages it read. */
  async function readFacebook(): Promise<number> {
    const todo = held() ? [] : pagesDue(facebookPages, facebook.state.attempts, now());
    if (!todo.length) return 0;
    const c = counted();
    const from = copenhagen(now()).slice(0, 10);
    const dates = days(from, DAYS + 1);
    const to = dates.at(-1)!;
    let read = 0;
    let proxied = 0;
    let proxyKb = 0;
    const cut: string[] = [];
    const readPage = (page: string) => {
      const deps = depsFor("facebook", c.fetch);
      if (walled()) {
        proxied++;
        deps.env = { SITE_CLI_PROXY: o.facebookProxy };
        // what the proxy bills, as the skill's progress notes say it
        deps.note = (m) => void (proxyKb += Number(/^proxy traffic: (\d+) KB$/.exec(m)?.[1] ?? 0));
      }
      return (o.runSkill ?? runSkill)("facebook", facebookArgs(page, from, to), deps, DAY_TIMEOUT_MS);
    };
    let failedPage: string | undefined;
    const errors: SourceError[] = [];
    for (const page of todo) {
      if (abort.signal.aborted) break;
      if (read) await sleep(o.facebookPauseMs ?? 5_000);
      const own = !walled();
      let r = await readPage(page);
      if (own && !r.ok && r.error.kind === "network" && o.facebookProxy) {
        facebook.state.walledUntil = now() + RETRY_AFTER;
        r = await readPage(page);
      }
      facebook.state.attempts[page] = r.ok ? { at: now(), ok: true } : { at: now(), ok: false, kind: r.error.kind };
      if (r.ok) facebook.state.readings[page] = { at: now(), from, to, output: r.output };
      // the next readings would only make Facebook's wall likelier: the pages left are first after RETRY_AFTER, and no event page before then
      else facebook.state.heldUntil = facebook.state.walledUntil = now() + RETRY_AFTER;
      // after each page: a deploy that stops the visit midway must not have it read again what it has read
      facebook.save();
      if (r.ok) {
        read++;
        if (r.output.wholeBefore != null) cut.push(page);
        turnWorked(`facebook ${page}`);
        continue;
      }
      errors.push(r.error);
      failedPage = page;
      log("page_failed", { source: "facebook", id: page, kind: r.error.kind, message: r.error.message.slice(0, 200) });
      break;
    }
    const at = iso();
    const known = facebookPages.some((p) => facebook.state.readings[p]);
    for (const d of daysOf(facebookPages, facebook.state.readings, dates, now())) {
      // the rows are every page's last good events, all there is to show, so they replace the date's even when incomplete
      if (d.covered) store.saveDay("facebook", d.date, d.items, at, d.complete, true);
      else if (!known) store.failDay("facebook", d.date, errors[0]?.kind ?? "bug", at);
    }
    changed ||= known;
    store.countLoad("facebook", copenhagen(now()).slice(0, 10), c.requests);
    log("source_done", { source: "facebook", read, failed: errors.length, left: todo.length - read - errors.length, requests: c.requests, proxied, proxyKb, cut });
    // a walled reading is routine (the others' events stay): the source is failing only once no page has read for FRESH_FOR
    const newest = Math.max(0, ...facebookPages.map((p) => facebook.state.readings[p]?.at ?? 0));
    if (read) turnWorked("facebook");
    else if (now() - newest > FRESH_FOR) turnFailed("facebook", "facebook", errors);
    // and a page is failing once its events have left the map, whatever the others do
    for (const g of pagesGone(facebookPages, facebook.state, now())) if (g.page === failedPage) turnFailed(`facebook ${g.page}`, "facebook", [{ kind: g.kind }]);
    return read;
  }

  /** When the next Facebook event page may be read. */
  let facebookEventAt = 0;
  /**
   * One Facebook event's own page not read yet (see ./facebook): its text, end, price and ticket link. Facebook answers
   * an event that is gone with its sign-in page too, so an event page that does not read is left for a day, and after a
   * wall nothing of Facebook's is read for RETRY_AFTER.
   */
  async function readFacebookEvent(pagesRead: number): Promise<void> {
    if (walled() || now() < facebookEventAt) return;
    const row = store.unread("facebook", today(now()), new Date(now() - DAY).toISOString()).find((r) => r.url && inScope(r) && !paused(r.id));
    if (!row) return;
    if (pagesRead) await sleep(o.facebookPauseMs ?? 5_000);
    const c = counted();
    const r = await (o.runSkill ?? runSkill)("facebook", pageArgs(row), depsFor("facebook", c.fetch), DAY_TIMEOUT_MS);
    facebookEventAt = now() + EVENT_PAGE_EVERY;
    if (r.ok || r.error.kind === "input") {
      store.savePage(row.id, r.ok ? toPage(r.output) : { page: null, point: null }, iso());
      changed = true;
      log("pages_read", { source: "facebook", read: r.ok ? 1 : 0, gone: r.ok ? 0 : 1, failed: 0, requests: c.requests });
      if (r.ok) turnWorked("facebook pages");
      return;
    }
    pauses.set(row.id, now() + DAY);
    log("page_failed", { source: "facebook", id: row.id, kind: r.error.kind, message: r.error.message.slice(0, 200) });
    // a wall is routine, and holds every reading back; anything else (Drift, a bug) is filed
    if (r.error.kind === "network") {
      facebook.state.walledUntil = now() + RETRY_AFTER;
      facebook.save();
    } else turnFailed("facebook pages", "facebook", [r.error]);
  }

  /** Everything of a source that is due, then its pages not yet read. One at a time; a second call joins the one under way. */
  const flights = new Map<Source, Promise<void>>();
  const broken = new Map<Source, number>();
  async function work(source: Source): Promise<void> {
    // what threw may have kept nothing (a full disk): without a pause it would ask the source again every minute
    if (now() < (broken.get(source) ?? 0)) return;
    if (source === "facebook") {
      try {
        await readFacebookEvent(await readFacebook());
      } catch (e) {
        broken.set(source, now() + HOUR);
        turnFailed(source, source, [{ kind: "crash" }]);
        log("source_failed", { source, message: (e as Error).message.slice(0, 300) });
      }
      return;
    }
    const errors: SourceError[] = [];
    const warnings: SourceError[] = [];
    const asked = new Set<string>();
    try {
      const todo = dueOf(source);
      let rows = 0, unreadable = 0;
      // the dates one call answers (Visit); today alone, since a venue's list drops what has begun and calls itself incomplete for it
      const calendar = copenhagen(now()).slice(0, 10);
      const visit: Visit = { dates: todo.map((d) => d.date).filter((d) => d > calendar) };
      const { crawlDelayMs } = SOURCE_DEFS[source];
      for (const [i, d] of todo.entries()) {
        if (i && crawlDelayMs) await sleep(crawlDelayMs);
        if (abort.signal.aborted) return;
        const r = await collectDay(source, d.date, warnings, asked, visit);
        if (!r.ok) errors.push(...r.errors);
        rows += r.items.length;
        unreadable = Math.max(unreadable, r.unreadable);
      }
      if (todo.length) {
        // a site that changed may still answer, with nothing (#319): a visit that gives no row is failing (empty) when
        // the source has given at least EMPTY_AFTER events for the dates after today that it asked, or some and its
        // answer could not read more than one row (most skills count those over their whole list, not the asked dates).
        // Not for today alone, whose events many sources drop once they have begun.
        const before = !errors.length && !rows ? store.seenOn(source, visit.dates) : 0;
        const empty = before >= EMPTY_AFTER || (before > 0 && unreadable > 1);
        log("source_done", { source, fetched: todo.length, ...(empty && { empty: true, unreadable }) });
        // a visit counts as one turn: failed when any date failed, or when it was empty. One that gave no row is no
        // turn at all of a source that has ever given EMPTY_AFTER events, so it closes no issue of a source that gives
        // nothing: today and tomorrow alone may legitimately have nothing, and an empty source stays open once the
        // dates it had events for have passed
        if (errors.length) turnFailed(source, source, errors);
        else if (empty) turnFailed(source, source, [{ kind: "empty" }]);
        else if (rows || store.seenOn(source) < EMPTY_AFTER) turnWorked(source);
        // each extra skill is a subject of its own, so its issue names it, and a failing source does not hide it;
        // one that no date of the visit asked (no Folketeatret show that day) has not worked either
        for (const extra of EXTRA_SKILL[source] ?? []) {
          const failed = warnings.filter((w) => w.command.startsWith(`${extra} `));
          if (failed.length) turnFailed(extra, extra, failed);
          else if (!errors.length && asked.has(extra)) turnWorked(extra);
        }
      }
    } catch (e) {
      broken.set(source, now() + HOUR);
      turnFailed(source, source, [...errors, { kind: "crash" }]);
      log("source_failed", { source, message: (e as Error).message.slice(0, 300) });
      return;
    }
    if (!(PAGED as readonly Source[]).includes(source)) return;
    try {
      await readPages(source);
    } catch (e) {
      pauses.set(source, now() + HOUR);
      turnFailed(`${source} pages`, source, [{ kind: "crash" }]);
      log("pages_failed", { source, message: (e as Error).message.slice(0, 300) });
    }
  }
  async function inTurn(f: () => Promise<void>): Promise<void> {
    if (share.free) share.free--;
    else await new Promise<void>((go) => share.waiting.push(go));
    try {
      if (!abort.signal.aborted) await f();
    } finally {
      const next = share.waiting.shift();
      if (next) next();
      else share.free++;
    }
  }
  const visit = (source: Source): Promise<void> => {
    if (!flights.has(source)) flights.set(source, inTurn(() => work(source)).finally(() => flights.delete(source)));
    return flights.get(source)!;
  };
  /** The store has rows or pages whose places have not been looked for. */
  let changed = true;
  let placesBroken = 0;
  let placing: Promise<void> | undefined;
  const unasked = new Set<string>();
  /** Between two requests of any time and any city, not only of one looking. */
  const geocodePause = async () => {
    const now = performance.now();
    const turn = Math.max(now, share.geocodeAt);
    share.geocodeAt = turn + (o.geocodePauseMs ?? 15_000);
    if (turn > now) await sleep(turn - now);
  };
  /** When no source is at work: the sources' own points come first. A second call joins the one under way. */
  const places = (): Promise<void> =>
    (placing ??= (async () => {
      if (!changed || flights.size || now() < placesBroken) return;
      changed = false;
      let asked = 0, answered = 0;
      const geocode: typeof geocodeOf = async (of, q) => {
        asked++;
        const found = await (o.geocode ?? geocodeOf)(of, q);
        answered++;
        return found;
      };
      try {
        await findPlaces(store, today(now()), log, { now, stopped: () => abort.signal.aborted, pause: geocodePause, failed: unasked, geocode });
        // the geocoders work when one answered, and are down when every asking failed (it throws only at three);
        // a looking that asked nothing says nothing of them
        if (answered) turnWorked("places");
        else if (asked) turnFailed("places", null, [{ kind: "failed" }]);
      } catch (e) {
        changed = true;
        placesBroken = now() + HOUR;
        turnFailed("places", null, [{ kind: "failed" }]);
        log("places_failed", { message: (e as Error).message.slice(0, 300) });
      }
    })().finally(() => (placing = undefined)));
  /** The store's version when nothing was left to ask; asking again only once it has changed. */
  let analysedAt = -1;
  let analyseBroken = 0;
  /** Failed questions by key: one the model cannot answer is not asked every minute. */
  const analyseTries = new Map<string, number>();
  let analysing: Promise<void> | undefined;
  /** When no source is at work: each event of the 14 days that has no analysis. A second call joins the one under way. */
  const analyse = (): Promise<void> =>
    (analysing ??= (async () => {
      if (!o.llm || flights.size || now() < analyseBroken || store.version === analysedAt) return;
      // what is saved by this looking changes the version: the next looking finds nothing and settles it
      const version = store.version;
      try {
        const r = await analyseDays(store, today(now()), { llm: o.llm, log, now, stopped: () => abort.signal.aborted, ask: o.ask, tries: analyseTries });
        if (r.asked === r.answered) analysedAt = version;
        if (r.answered) turnWorked("analyse");
      } catch (e) {
        analyseBroken = now() + HOUR;
        turnFailed("analyse", null, [{ kind: "failed" }]);
        log("analyse_stopped", { message: (e as Error).message.slice(0, 300) });
      }
    })().finally(() => (analysing = undefined)));
  /** The store's version when the places without a pin were last listed, and the text the issue then got. */
  let pinnedAt = -1;
  let pinsSaid: string | null | undefined;
  let pinsBroken = 0;
  let pinning: Promise<void> | undefined;
  /**
   * The issue of the places without a pin (./pins): once every place has been looked for and every event asked about. A
   * second call joins the one under way; after a failure it is left alone for an hour.
   */
  const pins = (): Promise<void> =>
    (pinning ??= (async () => {
      if (flights.size || changed || now() < pinsBroken || store.version === pinnedAt || (o.llm && store.version !== analysedAt)) return;
      const version = store.version;
      try {
        const body = pinsBody(city, await missingPins(store, today(now()), !!o.llm));
        // changed meanwhile: a half of each is no list
        if (abort.signal.aborted || store.version !== version) return;
        if (body !== pinsSaid) {
          let kept = false;
          queue(PINS_TITLE, async () => void (kept = await o.filer.keep(PINS_TITLE, PINS_LABEL, body)));
          await filing;
          if (!kept) return void (pinsBroken = now() + HOUR);
          pinsSaid = body;
        }
        pinnedAt = version;
      } catch (e) {
        pinsBroken = now() + HOUR;
        log("pins_failed", { message: (e as Error).message.slice(0, 300) });
      }
    })().finally(() => (pinning = undefined)));
  // without the model nothing is dropped, nor by what it said before: removing its key undoes a wrong verdict
  if (!o.llm) store.forgetHomes();
  let homing: Promise<void> | undefined;
  let homesBroken = 0;
  /** Failed questions by key, as the analysis keeps them. */
  const homeTries = new Map<string, number>();
  /**
   * The organisers' pages that are due (./homes), one at a time, each once for all the rows that link to it. A page about
   * the row's event with a cancel word is put to the model, once per question. A page that cannot be read keeps what was
   * said before; a question that fails shows the event until it is answered; three failures in a row leave the model alone
   * for an hour. One site's failure is none of ours, so it is only counted in the log. Off without the model.
   */
  const homes = (): Promise<void> =>
    (homing ??= (async () => {
      const llm = o.llm;
      if (!llm || now() < homesBroken) return;
      const c = counted();
      // only what is kept of each page: null when it has no cancel word, undefined when it could not be read
      const read = new Map<string, HomePage | null | undefined>();
      let cancelled = 0, failed = 0, asked = 0, tokens = 0, inARow = 0, stop = false;
      try {
        for (const row of homesDue(store.rowsFrom(today(now())), now())) {
          if (abort.signal.aborted) break;
          const url = homeOf(row)!;
          if (!read.has(url)) {
            if (read.size) await sleep(o.pagePauseMs ?? 500);
            read.set(url, await readHome(url, c.fetch).then((html) => (html === null ? null : homePage(html)), () => (failed++, undefined)));
          }
          const page = read.get(url);
          const q = page && homeQuestion(page, row);
          const key = q ? homeKey(q.input, llm.model) : null;
          // a page read whose question is not answered shows the event, though the page said before that it is cancelled
          let says: boolean | null = page === undefined ? null : false;
          let answered: string | null = null;
          if (q && key) {
            const before = store.homeVerdict(key);
            if (before !== undefined) [says, answered] = [before, key];
            else if ((homeTries.get(key) ?? 0) < TRIES) {
              asked++;
              try {
                const a = await (o.askHome ?? askHome)(llm, q.input);
                [says, answered] = [quotedYes(a, q.text, row), key];
                tokens += a.tokens;
                inARow = 0;
                homeTries.delete(key);
                if (says) log("home_cancelled", { title: row.title, date: row.date, url, quote: a.quote.slice(0, 300) });
              } catch (e) {
                const n = (homeTries.get(key) ?? 0) + 1;
                homeTries.set(key, n);
                log("home_ask_failed", { title: row.title, message: (e as Error).message.slice(0, 200), ...(n >= TRIES && { gaveUp: true }) });
                if (++inARow >= FAILURES) {
                  homesBroken = now() + HOUR;
                  stop = true;
                }
              }
            }
          }
          if (says) cancelled++;
          if (!stop) store.saveHome(row.id, row.date, says, iso(), answered);
          else {
            // the one it stopped at keeps its read time, so it is asked again after the hour; a yes of its old page is not kept
            if (row.homeReadAt) store.saveHome(row.id, row.date, says, row.homeReadAt, answered);
            break;
          }
        }
      } catch (e) {
        log("homes_failed", { message: (e as Error).message.slice(0, 300) });
      }
      if (read.size) log("homes_read", { read: read.size, failed, cancelled, asked, tokens, requests: c.requests, ...(homesBroken > now() && { stopped: true }) });
    })().finally(() => (homing = undefined)));
  const prune = () => {
    try {
      // the past days are kept before their rows go: a failure here prunes nothing. One today for both, or a day
      // that begins in between would be pruned unkept
      const before = today(now());
      archivePast(store, before, new Date(now()).toISOString());
      store.prune(before);
      turnWorked("prune");
    } catch (e) {
      turnFailed("prune", null, [{ kind: "failed" }]);
      log("prune_failed", { message: (e as Error).message.slice(0, 300) });
    }
  };

  return {
    /** One visit to every source. */
    async round(): Promise<void> {
      prune();
      await Promise.all(sources.map(visit));
      await places();
      await analyse();
      await homes();
      await pins();
      await filing;
    },
    /** Visits every source, each at its own pace, until it is stopped. */
    async run(): Promise<void> {
      await Promise.all(
        sources.map(async (source, i) => {
          while (!abort.signal.aborted) {
            if (i === 0) prune();
            await visit(source);
            void places().then(analyse).then(pins);
            if (i === 0) void homes();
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
