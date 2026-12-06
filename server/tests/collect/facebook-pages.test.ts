/** Facebook's pages, each read on its own and kept from its last good reading. Values are planted. */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCollector, type CollectorOptions } from "../../src/collect/collector";
import { daysOf, KEEP_FOR, pagesDue, pagesGone, READ_EVERY, RETRY_AFTER, type Reading } from "../../src/collect/facebook";
import type { SourceError } from "../../src/collect/fetch-day";
import { Store } from "../../src/store";

const HOUR = 3600_000;
const START = Date.parse("2026-12-01T12:00:00+01:00");
const ev = (page: string, date: string, id = `${page}-${date}`) => ({
  id, title: `Planted ${id}`, date, time: "20:00", venue: page, address: null, host: page, page, area: "cph", cancelled: false, url: `https://www.facebook.com/events/${id}/`,
});
const reading = (page: string, over: Partial<Reading> = {}, out: Partial<Reading["output"]> = {}): Reading => ({
  at: START, day: "2026-12-01", from: "2026-12-01", to: "2026-12-15",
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
  test("complete only when every page has a fresh reading that is whole on the date", () => {
    const fresh = { a: reading("a"), b: reading("b") };
    const complete = (readings: Record<string, Reading>, date = "2026-12-03", now = START) => daysOf(["a", "b"], readings, [date], now)[0]!.complete;
    expect(complete(fresh)).toBe(true);
    expect(complete({ a: reading("a") })).toBe(false);
    expect(complete(fresh, "2026-12-03", START + 25 * HOUR)).toBe(false);
    // the day it was read on may have lost what had started
    expect(complete(fresh, "2026-12-01")).toBe(false);
    expect(complete({ ...fresh, b: reading("b", {}, { wholeBefore: "2026-12-03" }) })).toBe(false);
    expect(complete({ ...fresh, b: reading("b", {}, { wholeBefore: "2026-12-04" }) })).toBe(true);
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
  let store: Store, time: number, stateRoot: string, asked: string[], filed: string[];
  beforeEach(() => {
    store = new Store(":memory:");
    time = START;
    stateRoot = mkdtempSync(join(tmpdir(), "facebook-pages-test-"));
    asked = [];
    filed = [];
  });
  afterEach(() => (store.close(), rmSync(stateRoot, { recursive: true, force: true })));
  const collector = (walled: (page: string) => boolean, o: Partial<CollectorOptions> = {}, date = "2026-12-03") =>
    createCollector({
      store, log: () => {}, stateRoot, now: () => time, tickMs: 0, facebookPauseMs: 0, sources: ["facebook"], facebookPages: ["a", "b", "c"],
      filer: { file: async (r) => (filed.push(r.source), "created"), resolve: async () => 0 },
      runSkill: async (_s, argv) => {
        const page = argv[argv.indexOf("--page") + 1]!;
        asked.push(page);
        return walled(page) ? { ok: false, error: wall } : { ok: true, output: { events: [ev(page, date)], unreadable: 0, total: 1, wholeBefore: null } };
      },
      geocode: async () => null, geocodePauseMs: 0,
      ...o,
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
    for (let i = 0; i < 2; i++) (time += READ_EVERY), await d.round();
    expect(filed).toEqual([]);
    // the second failed visit after a day without any page read
    for (let i = 0; i < 3; i++) (time += READ_EVERY), await d.round();
    expect(filed).toEqual(["facebook"]);
  });
});
