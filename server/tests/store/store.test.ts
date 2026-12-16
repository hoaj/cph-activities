import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../../src/store";
import { DAY, row } from "../events/helpers";

const NEXT = "2026-12-06";
const AT = "2026-12-01T03:00:00.000Z";
let dir: string;
let store: Store;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "store-test-"));
  store = new Store(join(dir, "events.sqlite"));
});
afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});
const ids = (day = DAY) => store.rows(day).map((r) => r.id);

describe("rows", () => {
  test("a day's rows are its date's and the next one's, as they were handed in", () => {
    const a = row({ id: "a", categories: ["Musik"], ageFrom: 15, extra: { text: "Whole." } });
    const b = row({ id: "b", date: NEXT, time: "01:00" });
    store.saveDay("kultunaut", DAY, [a], AT);
    store.saveDay("kultunaut", NEXT, [b], AT);
    store.saveDay("kultunaut", "2026-12-07", [row({ id: "c" })], AT);
    expect(store.rows(DAY)).toEqual([{ ...a, point: null }, { ...b, point: null }]);
  });
  test("an event gone from a fetch that succeeded is gone; other sources' and dates' stay", () => {
    store.saveDay("kultunaut", DAY, [row({ id: "a" }), row({ id: "b" })], AT);
    store.saveDay("billetto", DAY, [row({ id: "x", source: "billetto" })], AT);
    store.saveDay("kultunaut", NEXT, [row({ id: "a" })], AT);
    store.saveDay("kultunaut", DAY, [row({ id: "b" })], AT);
    expect(ids().sort()).toEqual(["a", "b", "x"]);
  });
  test("two rows of one id are both kept", () => {
    store.saveDay("billetto", DAY, [row({ id: "a", time: "10:00" }), row({ id: "a", time: "12:00" })], AT);
    expect(store.rows(DAY).map((r) => r.time)).toEqual(["10:00", "12:00"]);
  });
  test("a failed fetch keeps the rows and their age", () => {
    store.saveDay("kultunaut", DAY, [row({ id: "a" })], AT);
    store.failDay("kultunaut", DAY, "network", "2026-12-01T07:00:00.000Z");
    expect(ids()).toEqual(["a"]);
    expect(store.states(DAY, DAY)).toEqual([{ source: "kultunaut", date: DAY, okAt: AT, triedAt: "2026-12-01T07:00:00.000Z", error: "network", changedAt: AT }]);
    store.saveDay("kultunaut", DAY, [], "2026-12-01T10:00:00.000Z");
    expect(store.states(DAY, DAY)[0]).toMatchObject({ okAt: "2026-12-01T10:00:00.000Z", error: null });
  });
  test("an incomplete answer keeps what it lacks, but not the same event with another time", () => {
    const at = (id: string, time: string, title: string) => row({ id, time, title, venue: "Planted Teater", source: "kglteater" });
    store.saveDay("kglteater", DAY, [at("a-19", "19:00", "A"), at("b-19", "19:00", "B")], AT);
    store.saveDay("kglteater", DAY, [at("a-20", "20:00", "A")], "2026-12-01T07:00:00.000Z", false);
    expect(ids()).toEqual(["a-20", "b-19"]);
    store.saveDay("kglteater", DAY, [at("a-20", "20:00", "A")], "2026-12-01T10:00:00.000Z");
    expect(ids()).toEqual(["a-20"]);
  });
  test("an incomplete answer that is whole on what it holds replaces the rows, so a source dropped from it goes", () => {
    store.saveDay("facebook", DAY, [row({ id: "a", source: "facebook" }), row({ id: "gone", source: "facebook" })], AT);
    store.saveDay("facebook", DAY, [row({ id: "a", source: "facebook" })], "2026-12-01T10:00:00.000Z", false, true);
    expect(store.rows(DAY).map((r) => r.id)).toEqual(["a"]);
    expect(store.states(DAY, DAY)[0]).toMatchObject({ okAt: AT, error: "incomplete" });
  });

  test("the first answer is the rows' age, complete or not", () => {
    store.saveDay("kultunaut", DAY, [], AT, false);
    expect(store.states(DAY, DAY)[0]).toMatchObject({ okAt: AT, error: "incomplete" });
  });
  test("a date that never succeeded has no age", () => {
    store.failDay("kultunaut", DAY, "drift", AT);
    expect(store.states(DAY, NEXT)).toEqual([{ source: "kultunaut", date: DAY, okAt: null, triedAt: AT, error: "drift", changedAt: null }]);
  });
  test("it is all there when the file is opened again", () => {
    store.saveDay("kultunaut", DAY, [row({ id: "a" })], AT);
    store.savePage("a", { page: { priceMin: 50 }, point: { lat: 55.6, lng: 12.5 } }, AT);
    store.close();
    store = new Store(join(dir, "events.sqlite"));
    expect(store.rows(DAY)[0]).toMatchObject({ id: "a", page: { priceMin: 50 }, point: { lat: 55.6, lng: 12.5 } });
  });
});

describe("pages", () => {
  test("a page's point is the row's only when the source gives none", () => {
    const own = { lat: 1, lng: 2 };
    store.saveDay("kultunaut", DAY, [row({ id: "a" }), row({ id: "b", point: own })], AT);
    for (const id of ["a", "b"]) store.savePage(id, { page: {}, point: { lat: 3, lng: 4 } }, AT);
    expect(store.rows(DAY).map((r) => r.point)).toEqual([{ lat: 3, lng: 4 }, own]);
  });
  test("unread: each event of the source once, the earliest date first, from a date on", () => {
    store.saveDay("brugbyen", DAY, [row({ id: "b", source: "brugbyen" }), row({ id: "read", source: "brugbyen" })], AT);
    store.saveDay("brugbyen", NEXT, [row({ id: "b", source: "brugbyen", date: NEXT }), row({ id: "a", source: "brugbyen", date: NEXT })], AT);
    store.saveDay("brugbyen", "2026-12-04", [row({ id: "old", source: "brugbyen" })], AT);
    store.saveDay("billetto", DAY, [row({ id: "x", source: "billetto" })], AT);
    store.savePage("read", { page: null, point: null }, AT);
    expect(store.unread("brugbyen", DAY, "2026-01-01").map((r) => [r.id, r.date])).toEqual([["b", DAY], ["a", NEXT]]);
  });
  test("a page that is gone is read, and adds nothing", () => {
    store.saveDay("kultunaut", DAY, [row({ id: "a" })], AT);
    store.savePage("a", { page: null, point: null }, AT);
    expect(store.unread("kultunaut", DAY, "2026-01-01")).toEqual([]);
    expect(store.rows(DAY)[0]).not.toHaveProperty("page");
  });
});

describe("organisers' pages", () => {
  test("a date its organiser's page says is cancelled; a page that could not be read keeps what it said", () => {
    store.saveDay("kultunaut", DAY, [row({ id: "a" })], AT);
    store.saveDay("kultunaut", NEXT, [row({ id: "a", date: NEXT })], AT);
    expect(store.rowsFrom(DAY).map((r) => r.homeReadAt)).toEqual([null, null]);
    store.saveHome("a", DAY, true, AT);
    store.saveHome("a", NEXT, null, AT);
    expect(store.rows(DAY).map((r) => [r.date, r.homeCancelled])).toEqual([[DAY, true], [NEXT, undefined]]);
    store.saveHome("a", DAY, null, "2026-12-01T06:00:00.000Z");
    expect(store.rowsFrom(DAY).map((r) => [r.homeCancelled, r.homeReadAt])).toEqual([[true, "2026-12-01T06:00:00.000Z"], [undefined, AT]]);
    store.saveHome("a", DAY, false, AT);
    expect(store.rows(DAY)[0]).not.toHaveProperty("homeCancelled");
    store.prune(NEXT);
    store.saveDay("kultunaut", DAY, [row({ id: "a" })], AT);
    expect(store.rowsFrom(DAY)[0]!.homeReadAt).toBeNull();
  });
  test("the model's verdict by its question's key, for any row; a page that could not be read keeps the key", () => {
    expect(store.homeVerdict("k1")).toBeUndefined();
    store.saveHome("a", DAY, true, AT, "k1");
    store.saveHome("b", DAY, false, AT, "k2");
    expect([store.homeVerdict("k1"), store.homeVerdict("k2")]).toEqual([true, false]);
    store.saveHome("a", DAY, null, AT, "k3");
    expect([store.homeVerdict("k1"), store.homeVerdict("k3")]).toEqual([true, undefined]);
    store.saveHome("a", DAY, false, AT);
    expect(store.homeVerdict("k1")).toBeUndefined();
  });
  test("what every organiser's page said is forgotten, a change only when there was any", () => {
    store.saveDay("kultunaut", DAY, [row({ id: "a" })], AT);
    store.saveHome("a", DAY, true, AT, "k1");
    const v = store.version;
    store.forgetHomes();
    expect([store.rows(DAY)[0]!.homeCancelled, store.rowsFrom(DAY)[0]!.homeReadAt, store.homeVerdict("k1")]).toEqual([undefined, null, undefined]);
    expect(store.version).toBe(v + 1);
    store.forgetHomes();
    expect(store.version).toBe(v + 1);
  });
  test("a store whose table is from before the model opens, and keeps what it said", () => {
    const path = join(dir, "old.sqlite");
    const old = new Database(path);
    old.run("CREATE TABLE homes (id TEXT NOT NULL, date TEXT NOT NULL, read_at TEXT NOT NULL, cancelled INTEGER NOT NULL, PRIMARY KEY (id, date)) WITHOUT ROWID");
    old.run("INSERT INTO homes VALUES ('a', '2026-12-05', '2026-12-01T03:00:00.000Z', 1)");
    old.close();
    const opened = new Store(path);
    opened.saveDay("kultunaut", DAY, [row({ id: "a" })], AT);
    expect(opened.rows(DAY)[0]!.homeCancelled).toBe(true);
    opened.saveHome("a", DAY, false, AT, "k1");
    expect(opened.homeVerdict("k1")).toBe(false);
    opened.close();
    new Store(path).close();
  });
});

test("prune drops past dates, and old pages no row is of any more", () => {
  store.saveDay("kultunaut", "2026-12-04", [row({ id: "a" })], AT);
  store.saveDay("kultunaut", DAY, [row({ id: "b" })], AT);
  for (const [id, at] of [["a", AT], ["b", "2026-10-01T03:00:00.000Z"], ["c", "2026-10-01T03:00:00.000Z"]] as const) store.savePage(id, { page: {}, point: null }, at);
  store.prune(DAY);
  expect(store.states("2026-01-01", "2027-01-01").map((s) => s.date)).toEqual([DAY]);
  store.saveDay("kultunaut", DAY, ["a", "b", "c"].map((id) => row({ id })), AT);
  expect(store.unread("kultunaut", DAY, "2026-01-01").map((r) => r.id)).toEqual(["c"]);
});

test("prune changes the version only when it removes something: it runs every minute", () => {
  store.saveDay("kultunaut", "2026-12-04", [row({ id: "a" })], AT);
  const v = store.version;
  store.prune(DAY);
  expect(store.version).toBe(v + 1);
  store.prune(DAY);
  expect(store.version).toBe(v + 1);
});

describe("what changed, first seen and load (#299)", () => {
  const LATER = "2026-12-01T06:00:00.000Z";
  const changedAt = () => store.states(DAY, DAY).find((s) => s.source === "kultunaut")!.changedAt;
  test("the same rows in another order are no change; other rows are", () => {
    const [a, b] = [row({ id: "a" }), row({ id: "b" })];
    store.saveDay("kultunaut", DAY, [a, b], AT);
    expect(changedAt()).toBe(AT);
    store.saveDay("kultunaut", DAY, [b, a], LATER);
    expect(changedAt()).toBe(AT);
    store.saveDay("kultunaut", DAY, [a, { ...b, time: "21:00" }], LATER);
    expect(changedAt()).toBe(LATER);
  });
  test("a failure leaves it as it was", () => {
    store.saveDay("kultunaut", DAY, [row({ id: "a" })], AT);
    store.failDay("kultunaut", DAY, "network", LATER);
    expect(changedAt()).toBe(AT);
  });
  test("an event is first seen once, at its first fetch", () => {
    store.saveDay("kultunaut", DAY, [row({ id: "a" })], AT);
    store.saveDay("kultunaut", DAY, [row({ id: "a" }), row({ id: "b" })], LATER);
    expect(store.firstSeen("2026-11-01").map((x) => [x.day, x.events])).toEqual([["2026-12-01", 2]]);
    const db = new Database(join(dir, "events.sqlite"));
    expect(db.query("SELECT id, first_at FROM seen ORDER BY id").all()).toEqual([{ id: "a", first_at: AT }, { id: "b", first_at: LATER }]);
    db.close();
  });
  test("load adds up a source's runs and requests by day", () => {
    store.countLoad("pylonen", "2026-12-01", 2);
    store.countLoad("pylonen", "2026-12-01", 3);
    store.countLoad("pylonen", "2026-12-02", 1);
    expect(store.loads("2026-12-01")).toEqual([{ source: "pylonen", day: "2026-12-01", runs: 2, requests: 5 }, { source: "pylonen", day: "2026-12-02", runs: 1, requests: 1 }]);
  });
});
