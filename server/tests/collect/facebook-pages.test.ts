/** Facebook's pages, each read on its own and kept from its last good reading. Values are planted. */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCollector, type CollectorOptions } from "../../src/collect/collector";
import { daysOf, EVENT_PAGE_EVERY, FRESH_FOR, KEEP_FOR, pagesDue, pagesGone, READ_EVERY, RETRY_AFTER, type Reading } from "../../src/collect/facebook";
import { placedDay } from "../../src/places";
import type { SourceError } from "../../src/collect/fetch-day";
import { Store } from "../../src/store";

const HOUR = 3600_000;
const START = Date.parse("2026-12-01T12:00:00+01:00");
const ev = (page: string, date: string, id = `${page}-${date}`) => ({
  id, title: `Planted ${id}`, date, time: "20:00", venue: page, address: null, host: page, page, area: "cph", cancelled: false, url: `https://www.facebook.com/events/${id}/`,
});
const reading = (page: string, over: Partial<Reading> = {}, out: Partial<Reading["output"]> = {}): Reading => ({
  at: START, from: "2026-12-01", to: "2026-12-15",
  output: { events: [ev(page, "2026-12-03")], unreadable: 0, total: 1, wholeBefore: null, ...out }, ...over,
});
const wall: SourceError = { kind: "input", code: 2, message: "Facebook shows no page", command: "event list" };

describe("pagesDue", () => {
  test("a page is read again after READ_EVERY when it worked, RETRY_AFTER when it did not; the one tried longest ago first", () => {
    const attempts = { a: { at: START, ok: true }, b: { at: START, ok: false }, c: { at: START - HOUR / 2, ok: false } };
    expect(pagesDue(["a", "b", "c", "new"], attempts, START + HOUR)).toEqual(["new"]);
    expect(pagesDue(["a", "b", "c", "new"], attempts, START + RETRY_AFTER)).toEqual(["new", "c", "b"]);
    expect(pagesDue(["a", "b", "c"], attempts, START + READ_EVERY)).toEqual(["c", "a", "b"]);
  });
});

describe("daysOf", () => {
  test("a day holds every page's last good events, also of a page that did not read this time", () => {
    const [day] = daysOf(["a", "b"], { a: reading("a"), b: reading("b", { at: START - 2 * 24 * HOUR }) }, ["2026-12-03"], START);
    expect(day!.items.map((i) => i.id).sort()).toEqual(["facebook:a-2026-12-03", "facebook:b-2026-12-03"]);
  });
  test("a page's events go after KEEP_FOR without a good reading", () => {
    const [day] = daysOf(["a"], { a: reading("a") }, ["2026-12-03"], START + KEEP_FOR + 1);
    expect(day!.items).toEqual([]);
  });
  test("complete only when every page has a fresh reading that covers the date", () => {
    const fresh = { a: reading("a"), b: reading("b") };
    const complete = (readings: Record<string, Reading>, date = "2026-12-03", now = START) => daysOf(["a", "b"], readings, [date], now)[0]!.complete;
    expect(complete(fresh)).toBe(true);
    expect(complete({ a: reading("a") })).toBe(false);
    expect(complete(fresh, "2026-12-03", START + 25 * HOUR)).toBe(false);
    // the day it was read on lacks only what had ended, so it is no older than the reading
    expect(complete(fresh, "2026-12-01")).toBe(true);
    // signed out a page shows only its soonest events: what lies past them is not known, and not old either
    expect(complete({ ...fresh, b: reading("b", {}, { wholeBefore: "2026-12-03" }) })).toBe(true);
    expect(complete({ ...fresh, b: reading("b", {}, { unreadable: 1 }) })).toBe(false);
    expect(complete({ ...fresh, b: reading("b", {}, { total: 2 }) })).toBe(false);
  });
  test("a date no reading asked for is not covered", () => {
    const [inside, outside] = daysOf(["a"], { a: reading("a") }, ["2026-12-03", "2026-12-16"], START);
    expect([inside!.covered, outside!.covered]).toEqual([true, false]);
  });
});

describe("pagesGone", () => {
  test("a page whose last attempt failed and whose last good reading is older than KEEP_FOR", () => {
    const state = { readings: { a: reading("a"), b: reading("b") }, attempts: { a: { at: START, ok: false, kind: "input" }, b: { at: START, ok: true }, c: { at: START, ok: false } } };
    expect(pagesGone(["a", "b", "c"], state, START + KEEP_FOR)).toEqual([{ page: "c", kind: "bug" }]);
    expect(pagesGone(["a", "b", "c"], state, START + KEEP_FOR + 1)).toEqual([{ page: "a", kind: "input" }, { page: "c", kind: "bug" }]);
  });
});

describe("the collector's Facebook", () => {
  let store: Store, time: number, stateRoot: string, asked: string[], filed: string[], shown: string[];
  beforeEach(() => {
    store = new Store(":memory:");
    time = START;
    stateRoot = mkdtempSync(join(tmpdir(), "facebook-pages-test-"));
    asked = [];
    filed = [];
    shown = [];
  });
  afterEach(() => (store.close(), rmSync(stateRoot, { recursive: true, force: true })));
  const collector = (walled: (page: string) => boolean, o: Partial<CollectorOptions> = {}, date = "2026-12-03") =>
    createCollector({
      store, log: () => {}, stateRoot, now: () => time, tickMs: 0, facebookPauseMs: 0, sources: ["facebook"], facebookPages: ["a", "b", "c"],
      filer: { file: async (r) => (filed.push(r.source), "created"), keep: async () => true, resolve: async () => 0 },
      runSkill: async (_s, argv) => {
        if (argv[0] === "event" && argv[1] === "show") {
          const url = argv[argv.indexOf("--url") + 1]!;
          shown.push(url);
          return eventPage(url);
        }
        const page = argv[argv.indexOf("--page") + 1]!;
        asked.push(page);
        return walled(page) ? { ok: false, error: wall } : { ok: true, output: { events: [ev(page, date)], unreadable: 0, total: 1, wholeBefore: null } };
      },
      geocode: async () => null, geocodePauseMs: 0,
      ...o,
    });
  let eventPage: (url: string) => Awaited<ReturnType<NonNullable<CollectorOptions["runSkill"]>>>;
  beforeEach(() => {
    eventPage = (url) => ({ ok: true, output: { id: url, title: "Planted", description: `Planted text of ${url}`, endTime: "23:00", price: null, ticketUrl: null, url } });
  });

  test("one reading per page for every date, then none until READ_EVERY", async () => {
    const c = collector(() => false);
    await c.round();
    expect(asked).toEqual(["a", "b", "c"]);
    expect(store.rows("2026-12-03").map((r) => r.id).sort()).toEqual(["facebook:a-2026-12-03", "facebook:b-2026-12-03", "facebook:c-2026-12-03"]);
    time += READ_EVERY - 1;
    await c.round();
    expect(asked).toHaveLength(3);
    time += 1;
    await c.round();
    expect(asked).toHaveLength(6);
  });
  test("stops at the first wall, keeps the walled page's events, and starts with the pages left the next time", async () => {
    let walled = false;
    const c = collector((p) => walled && p === "b");
    await c.round();
    walled = true;
    time += READ_EVERY;
    await c.round();
    expect(asked.slice(3)).toEqual(["a", "b"]);
    expect(store.rows("2026-12-03").map((r) => r.id)).toContain("facebook:b-2026-12-03");
    walled = false;
    time += RETRY_AFTER;
    await c.round();
    expect(asked.slice(5)).toEqual(["c", "b"]);
  });
  test("a walled page's events leave the map after KEEP_FOR, the page's issue is filed, and the others stay", async () => {
    let walled = false;
    // a date still ahead once KEEP_FOR has passed
    const c = collector((p) => walled && p === "a", {}, "2026-12-10");
    await c.round();
    walled = true;
    while (time < START + KEEP_FOR + 1) (time += RETRY_AFTER), await c.round();
    expect(store.rows("2026-12-10").map((r) => r.id).sort()).toEqual(["facebook:b-2026-12-10", "facebook:c-2026-12-10"]);
    expect(filed).toEqual([]);
    // the second failed visit since it left the map
    (time += RETRY_AFTER), await c.round();
    expect(filed).toEqual(["facebook a"]);
  });
  test("each page's reading is saved as it comes, so a crash later in the visit keeps it", async () => {
    const c = collector((p) => {
      if (p === "b") throw new Error("crash");
      return false;
    });
    await c.round();
    await collector(() => false).round();
    expect(asked).toEqual(["a", "b", "b", "c"]);
  });
  test("a restart remembers what was read", async () => {
    await collector(() => false).round();
    await collector(() => false).round();
    expect(asked).toEqual(["a", "b", "c"]);
  });
  test("a wall is no failure of the source while a page has read within a day; after that it is", async () => {
    const c = collector(() => true);
    await c.round();
    time += RETRY_AFTER;
    await c.round();
    expect(filed).toEqual(["facebook"]);
    expect(store.states("2026-12-01", "2026-12-15").every((s) => s.error === "input")).toBe(true);

    filed.length = 0;
    let walled = false;
    const d = collector(() => walled, { stateRoot: mkdtempSync(join(tmpdir(), "facebook-pages-test-")) });
    await d.round();
    walled = true;
    for (let i = 0; i < 2; i++) (time += FRESH_FOR / 3), await d.round();
    expect(filed).toEqual([]);
    // the second failed visit after a day without any page read
    for (let i = 0; i < 3; i++) (time += FRESH_FOR / 3), await d.round();
    expect(filed).toEqual(["facebook"]);
  });
  test("a page the server's own address is walled on is read through the proxy at once, and the rest of the visit too", async () => {
    const through: string[] = [];
    const lines: Record<string, unknown>[] = [];
    const c = collector(() => false, {
      facebookProxy: "http://planted:pw@proxy.example:80", log: (evt, f) => void (evt === "source_done" && lines.push(f ?? {})),
      runSkill: async (_s, argv, deps) => {
        const proxy = deps?.env?.SITE_CLI_PROXY;
        if (argv[1] === "show") return (shown.push(argv[3]!), { ok: false, error: wall });
        const page = argv[argv.indexOf("--page") + 1]!;
        through.push(`${page} ${proxy ? "proxy" : "own"}`);
        if (!proxy && page !== "a") return { ok: false, error: { ...wall, kind: "network" } };
        if (proxy) deps!.note!("proxy traffic: 500 KB");
        return { ok: true, output: { events: [ev(page, "2026-12-03")], unreadable: 0, total: 1, wholeBefore: page === "c" ? "2026-12-19" : null } };
      },
    });
    await c.round();
    expect(through).toEqual(["a own", "b own", "b proxy", "c proxy"]);
    expect(lines).toMatchObject([{ read: 3, failed: 0, left: 0, proxied: 2, proxyKb: 1000, cut: ["c"] }]);
    expect(store.rows("2026-12-03")).toHaveLength(3);
    // every page has been read: the days are whole, and nothing is old
    expect(store.states("2026-12-03", "2026-12-03")[0]!.error).toBeNull();
    // the event pages wait for the server's own address
    expect(shown).toEqual([]);
  });
  test("a page that fails through the proxy too ends the visit, and no page is read for RETRY_AFTER, also across a restart", async () => {
    const through: string[] = [];
    const o: Partial<CollectorOptions> = {
      facebookProxy: "http://planted:pw@proxy.example:80",
      runSkill: async (_s, _argv, deps) => (through.push(deps?.env?.SITE_CLI_PROXY ? "proxy" : "own"), { ok: false, error: { ...wall, kind: "network" } }),
    };
    await collector(() => true, o).round();
    expect(through).toEqual(["own", "proxy"]);
    time += RETRY_AFTER - 1;
    await collector(() => true, o).round();
    expect(through).toHaveLength(2);
    time += 1;
    await collector(() => true, o).round();
    expect(through).toEqual(["own", "proxy", "own", "proxy"]);
  });
  test("each event's own page once, one every EVENT_PAGE_EVERY, after the pages (#159)", async () => {
    const c = collector(() => false);
    await c.round();
    expect(shown).toEqual(["https://www.facebook.com/events/a-2026-12-03/"]);
    await c.round();
    expect(shown).toHaveLength(1);
    time += EVENT_PAGE_EVERY;
    await c.round();
    time += EVENT_PAGE_EVERY;
    await c.round();
    time += EVENT_PAGE_EVERY;
    await c.round();
    expect(shown.slice(1)).toEqual(["https://www.facebook.com/events/b-2026-12-03/", "https://www.facebook.com/events/c-2026-12-03/"]);
  });
  test("the reported event has its text, its end and the ticket link as «Læs mere» on the website (#159)", async () => {
    eventPage = (url) => ({ ok: true, output: { id: url, title: "Planted", description: "Uffe vender tilbage!\nEntré: Gratis", start: "2026-12-03T20:00", endTime: "23:00", price: { text: "Gratis", minDKK: 0, maxDKK: 0, free: true }, ticketUrl: "https://tickets.example/1", url } });
    await collector(() => false, { facebookPages: ["a"] }).round();
    const [e] = placedDay(store, "2026-12-03").events;
    expect(e).toMatchObject({ description: "Uffe vender tilbage! Entré: Gratis", end: "2026-12-03T23:00", price: { kind: "free" }, home: "https://tickets.example/1" });
  });
  test("an end the page gives for another start (another date of a series) is not the row's", async () => {
    eventPage = (url) => ({ ok: true, output: { id: url, title: "Planted", description: "x", start: "2026-12-10T20:00", endTime: "23:00", price: null, ticketUrl: null, url } });
    await collector(() => false, { facebookPages: ["a"] }).round();
    expect(placedDay(store, "2026-12-03").events[0]!.end).toBeNull();
  });
  test("a wall on an event page holds the pages' readings back for RETRY_AFTER too, also across a restart", async () => {
    await collector(() => false).round();
    expect(asked).toHaveLength(3);
    eventPage = () => ({ ok: false, error: { kind: "network", code: 5, message: "the site showed its sign-in page instead", command: "event show" } });
    time += READ_EVERY;
    await collector(() => false, { facebookPages: [] }).round();
    // a restart, with every page due
    await collector(() => false).round();
    expect(asked).toHaveLength(3);
    time += RETRY_AFTER;
    await collector(() => false).round();
    expect(asked).toHaveLength(6);
  });
  test("no event page after a page hit the wall, nor for RETRY_AFTER after an event page did; that event waits a day", async () => {
    let walled = true;
    const c = collector((p) => walled && p === "a");
    await c.round();
    expect(shown).toEqual([]);
    walled = false;
    time += RETRY_AFTER;
    await c.round();
    expect(shown).toHaveLength(1);
    eventPage = () => ({ ok: false, error: { kind: "network", code: 5, message: "the site showed its sign-in page instead", command: "event show" } });
    time += EVENT_PAGE_EVERY;
    await c.round();
    expect(shown).toHaveLength(2);
    time += RETRY_AFTER - 1;
    await c.round();
    expect(shown).toHaveLength(2);
    eventPage = (url) => ({ ok: true, output: { id: url, title: "Planted", description: "x", endTime: null, price: null, ticketUrl: null, url } });
    time += 1;
    await c.round();
    // not the one that walled, but the next
    expect(shown[2]).not.toBe(shown[1]);
    expect(filed).toEqual([]);
  });
  test("an event Facebook no longer shows is gone, and Drift on an event page is filed", async () => {
    eventPage = () => ({ ok: false, error: { kind: "input", code: 2, message: "Facebook shows no event", command: "event show" } });
    const c = collector(() => false);
    await c.round();
    time += EVENT_PAGE_EVERY;
    eventPage = () => ({ ok: false, error: { kind: "drift", code: 3, message: "drift", fingerprint: "cph-activities:facebook:GET /events/:id/:zod:event.id:invalid_type", command: "event show" } });
    await c.round();
    // the gone one is not asked again
    expect(new Set(shown).size).toBe(2);
    expect(filed).toEqual([]);
    // the collector files a failure the second time in a row
    time += RETRY_AFTER;
    await c.round();
    expect(new Set(shown).size).toBe(3);
    expect(filed).toEqual(["facebook pages"]);
  });
});
