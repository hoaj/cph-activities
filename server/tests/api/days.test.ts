import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createDays, type Day } from "../../src/api";
import KBH from "../../cities/kbh";
import { sourcesOf } from "../../src/collect/types";
import type { Row } from "../../src/events";
import { Store } from "../../src/store";
import { DAY, row } from "../events/helpers";

const AT = "2026-12-05T09:00:00.000Z";
const NOON = Date.parse("2026-12-05T11:00:00Z");
const VALBY = { lat: 55.6642, lng: 12.5118 };
let store: Store;
let now = NOON;
let days: ReturnType<typeof createDays>;
beforeEach(() => {
  store = new Store(":memory:");
  now = NOON;
  days = createDays(store, () => now);
});
afterEach(() => store.close());
const save = (...rows: Row[]) => rows.forEach((r) => store.saveDay(r.source, DAY, rows.filter((o) => o.source === r.source), AT));
const get = (day = DAY): Day => JSON.parse(new TextDecoder().decode(days(day)!.body));

describe("a day", () => {
  test("has its events with their places, and how old each source is", () => {
    save(row({ id: "kultunaut:1", title: "Planted concert", venue: "Planted Hus", address: "Planted Gade 1, 2500 Valby", point: VALBY, time: "19:00", endTime: "21:00", priceMin: 50, priceMax: 100, url: "https://example.test/1", extra: { description: "Planted text." } }));
    const day = get();
    expect(day.day).toBe(DAY);
    expect(day.places).toEqual([{ id: "a:planted gade 1", name: "Planted Hus", address: expect.stringContaining("Planted Gade 1"), point: VALBY, area: "5" }]);
    expect(day.events).toEqual([
      { id: "kultunaut:1@2026-12-05T19:00", title: "Planted concert", start: "2026-12-05T19:00", end: "2026-12-05T21:00", placeId: "a:planted gade 1", price: { kind: "known", min: 50, max: 100, text: null }, soldOut: false, description: "Planted text.", home: null, links: [{ source: "kultunaut", url: "https://example.test/1" }], analysis: null },
    ]);
    expect(day.collectedAt.map((c) => c.source)).toEqual(sourcesOf(KBH));
    expect(day.collectedAt.filter((c) => c.at)).toEqual([{ source: "kultunaut", at: AT, ok: true }]);
  });
  test("an event at an address another place's name is shown for has its own place's name; one of that name has none (#309)", () => {
    save(
      row({ id: "dyremark:1", source: "dyremark", title: "Planted tree sale", venue: "Børnenes Dyremark", address: "Wagnersvej 19, 2450 København SV", time: "10:00" }),
      row({ id: "kultunaut:2", title: "Planted Christmas cinema", venue: "Sydhavnens Bibliotek", address: "Wagnersvej 19, 2450 København SV", time: "10:30" }),
    );
    const day = get();
    expect(day.places.map((p) => [p.id, p.name])).toEqual([["a:wagnersvej 19", "Børnenes Dyremark"]]);
    expect(day.events.map((e) => [e.title, e.placeId, e.venue])).toEqual([
      ["Planted tree sale", "a:wagnersvej 19", undefined],
      ["Planted Christmas cinema", "a:wagnersvej 19", "Sydhavnens Bibliotek"],
    ]);
  });
  test("nothing of a row that is kept but not served", () => {
    save(row({ title: "Planted concert", categories: ["PLANTED-CATEGORY"], audience: ["PLANTED-AUDIENCE"], ageFrom: 4711, extra: { description: "Shown.", text: "PLANTED-TEXT" } }), row({ title: "Planted yoga", categories: ["Yoga"] }));
    const text = JSON.stringify(get());
    for (const secret of ["PLANTED-", "4711", "yoga", "rows"]) expect(text).not.toContain(secret);
  });
  test("an event's id is the same from one collection to the next, and no other's", () => {
    const rows = [row({ id: "billetto:1", source: "billetto", time: "10:00", venue: "Planted Hus", title: "Planted A", times: ["10:00", "14:00"] }), row({ id: "kultunaut:9", title: "Planted B", venue: "Planted Sal" })];
    save(...rows);
    const ids = get().events.map((e) => e.id);
    expect(new Set(ids).size).toBe(3);
    save(...[...rows, row({ id: "kultunaut:8", title: "Planted C", time: "08:00" })]);
    now += 3600_000;
    expect(get().events.map((e) => e.id)).toEqual(expect.arrayContaining(ids));
  });
  test("two events of one row and start have an id each", () => {
    save(row({ id: "kultunaut:1", title: "Planted A", venue: "Planted Hus" }), row({ id: "kultunaut:1", title: "Other words", venue: "Planted Sal" }));
    expect(get().events.map((e) => e.id).sort()).toEqual(["kultunaut:1@2026-12-05T19:00", "kultunaut:1@2026-12-05T19:00#2"]);
  });
  test("the organiser's own page, from a source's page or its row", () => {
    save(row({ id: "kultunaut:1", title: "Planted A", venue: "Planted Hus" }), row({ id: "visitorservice:2", source: "visitorservice", title: "Planted B", venue: "Planted Torv", extra: { home: "https://planted-marked.example/" } }));
    store.savePage("kultunaut:1", { page: { home: "https://www.planted-kirke.example/b/1" }, point: null }, AT);
    expect(Object.fromEntries(get().events.map((e) => [e.title, e.home]))).toEqual({ "Planted A": "https://www.planted-kirke.example/b/1", "Planted B": "https://planted-marked.example/" });
    store.savePage("kultunaut:1", { page: { home: "javascript:alert(1)" }, point: null }, AT);
    now += 60_000;
    expect(get().events.find((e) => e.title === "Planted A")!.home).toBeNull();
  });
  test("a link is a web address or none", () => {
    for (const url of ["javascript:alert(1)", "https://", "http://planted side.dk/", "https://x:port/", "https:example.test/a", "/a"]) {
      save(row({ title: "Planted A", url }));
      now += 60_000;
      expect([url, get().events[0]!.links]).toEqual([url, []]);
    }
  });
});

describe("the analysis", () => {
  test("of each event, once it has been asked; null before", async () => {
    const { analyseDays } = await import("../../src/analyse");
    save(row({ id: "kultunaut:1", title: "Planted jazz" }), row({ id: "kultunaut:2", title: "Planted puppets" }));
    expect(get().events.map((e) => e.analysis)).toEqual([null, null]);
    const answer = (input: string) => ({ category: input.includes("jazz") ? ("koncert" as const) : ("scene" as const), subcategory: null, forKids: !input.includes("jazz"), minAge: input.includes("jazz") ? null : 3, maxAge: null, adultsOnly: false, free: true, lowestPrice: null, language: "da" as const, outdoor: false, belongs: true, reason: "", startTime: null });
    await analyseDays(store, DAY, { llm: { baseUrl: "", apiKey: "", model: "m" }, log: () => {}, now: () => now, stopped: () => false, ask: async (_, _city, input) => ({ analysis: answer(input), tokens: 1 }) });
    now += 61_000;
    expect(get().events.map((e) => [e.title, e.analysis])).toEqual([
      ["Planted jazz", { category: "koncert", subcategory: null, forKids: false, minAge: null, maxAge: null, adultsOnly: false, free: true, lowestPrice: null }],
      ["Planted puppets", { category: "scene", subcategory: null, forKids: true, minAge: 3, maxAge: null, adultsOnly: false, free: true, lowestPrice: null }],
    ]);
  });
});

test("after PROMPT_VERSION is raised, the answer of the prompt before is served until the event is asked again", async () => {
  const { keysOf, PROMPT_VERSION } = await import("../../src/analyse");
  const { placedDay } = await import("../../src/places");
  save(row({ id: "kultunaut:1", title: "Planted puppets" }), row({ id: "kultunaut:2", title: "Planted jazz" }));
  const keys = keysOf(placedDay(store, DAY));
  const [puppets, jazz] = ["puppets", "jazz"].map((w) => keys.find((k) => k.input.includes(w)));
  const BEFORE = { category: "scene" as const, forKids: true, minAge: 3, adultsOnly: false, free: true, lowestPrice: null, language: "da" as const, outdoor: false, belongs: true, reason: "", startTime: null };
  // saved before maxAge was asked for: it has none
  store.saveAnalysis(puppets!.before, BEFORE as any, "m", AT);
  store.saveAnalysis(jazz!.before, { ...BEFORE, category: "film" } as any, "m", AT);
  store.saveAnalysis(jazz!.key, { ...BEFORE, category: "koncert", subcategory: null, forKids: false, minAge: null, maxAge: null }, "m", AT);
  expect(puppets!.before).not.toBe(puppets!.key);
  expect(PROMPT_VERSION).toBeGreaterThan(1);
  expect(get().events.map((e) => [e.title, e.analysis?.category, e.analysis?.minAge, e.analysis?.maxAge])).toEqual([
    ["Planted jazz", "koncert", null, null],
    ["Planted puppets", "scene", 3, null],
  ]);
});

test("an answer of the prompt before is served in today's categories: stand-up as a kind of the stage, an exhibition as art", async () => {
  const { keysOf } = await import("../../src/analyse");
  const { placedDay } = await import("../../src/places");
  save(row({ id: "kultunaut:1", title: "Planted stand-up" }), row({ id: "kultunaut:2", title: "Planted exhibition" }));
  const keys = keysOf(placedDay(store, DAY));
  const [standup, exhibition] = ["stand-up", "exhibition"].map((w) => keys.find((k) => k.input.includes(w)));
  const OLD = { forKids: false, minAge: null, adultsOnly: false, free: null, lowestPrice: null, language: "da", outdoor: false, belongs: true, reason: "", startTime: null };
  store.saveAnalysis(standup!.before, { ...OLD, category: "comedy" } as any, "m", AT);
  store.saveAnalysis(exhibition!.before, { ...OLD, category: "udstilling" } as any, "m", AT);
  expect(get().events.map((e) => [e.title, e.analysis?.category, e.analysis?.subcategory])).toEqual([
    ["Planted exhibition", "kunst", null],
    ["Planted stand-up", "scene", "comedy"],
  ]);
});

test("what the analysis says does not belong is not served, under the prompt before too, and the others keep their ids", async () => {
  const { keysOf } = await import("../../src/analyse");
  const { placedDay } = await import("../../src/places");
  save(row({ id: "kultunaut:1", title: "Planted jazz", venue: "Planted Hus" }), row({ id: "kultunaut:1", title: "Planted akvarel", venue: "Planted Sal" }), row({ id: "kultunaut:2", title: "Planted retshjælp" }));
  const all = get().events.map((e) => [e.title, e.id]);
  // the one that stays is the second of its row and start
  expect(all).toContainEqual(["Planted jazz", "kultunaut:1@2026-12-05T19:00#2"]);
  const keys = keysOf(placedDay(store, DAY));
  const [course, jazz, aid] = ["akvarel", "jazz", "retshjælp"].map((w) => keys.find((k) => k.input.includes(w))!);
  const ANSWER = { category: "sport" as const, subcategory: null, forKids: false, minAge: null, maxAge: null, adultsOnly: false, free: null, lowestPrice: null, language: "da" as const, outdoor: null, belongs: true, reason: "", startTime: null };
  store.saveAnalysis(course!.key, { ...ANSWER, belongs: false, reason: "Et forløb over flere uger." }, "m", AT);
  store.saveAnalysis(jazz!.key, { ...ANSWER, category: "koncert" }, "m", AT);
  store.saveAnalysis(aid!.before, { ...ANSWER, category: "andet", subcategory: null, belongs: false, reason: "Rådgivning." }, "m", AT);
  now += 61_000;
  expect(get().events.map((e) => [e.title, e.id])).toEqual(all.filter(([title]) => title === "Planted jazz"));
});

test("a market is for children only when its title says so: one at a children's farm is for everyone (#324)", async () => {
  const { keysOf } = await import("../../src/analyse");
  const { placedDay } = await import("../../src/places");
  const titles = ["Juletræssalg på Børnenes Dyremark", "Julemarked for hele familien", "Børneloppemarked", "Loppemarked for børn", "Kids' flea market", "Planted puppets"];
  save(...titles.map((title, i) => row({ id: `kultunaut:${i}`, title })));
  const ANSWER = { category: "marked" as const, subcategory: null, forKids: true, minAge: 0, maxAge: null, adultsOnly: false, free: null, lowestPrice: null, language: "da" as const, outdoor: null, belongs: true, reason: "", startTime: null };
  for (const k of keysOf(placedDay(store, DAY))) store.saveAnalysis(k.key, { ...ANSWER, category: k.input.includes("puppets") ? "scene" : "marked" }, "m", AT);
  const kids = new Map(get().events.map((e) => [e.title, e.analysis?.forKids]));
  expect(titles.map((title) => kids.get(title))).toEqual([false, false, true, true, true, true]);
});

test("free with a ticket to the entrance, or to members, is not free; free with a ticket one books is", async () => {
  const { keysOf } = await import("../../src/analyse");
  const { placedDay } = await import("../../src/places");
  const prices = { "Gratis med entrébillet eller SMK Årskort": false, "Gratis med gyldig entrébillet": false, "Gratis for medlemmer": false, "Gratis når entré er betalt": false, "Gratis med entré til Tivoli": false, "Medlemmer: Gratis, Sæsonmedlemskab: 60 kr.": false, "Gratis med forudbestilt billet": true, "Gratis for alle": true, "Fri entré": true };
  save(...Object.keys(prices).map((priceText, i) => row({ id: `smk:${i}`, title: `Planted ${i}`, time: `1${i}:00`, priceText, free: null })));
  const ANSWER = { category: "kunst" as const, subcategory: null, forKids: false, minAge: null, maxAge: null, adultsOnly: false, free: true, lowestPrice: null, language: "da" as const, outdoor: null, belongs: true, reason: "", startTime: null };
  for (const k of keysOf(placedDay(store, DAY))) store.saveAnalysis(k.key, ANSWER, "m", AT);
  expect(Object.fromEntries(get().events.map((e) => [e.price.text, e.analysis?.free]))).toEqual(prices);
});

test("an event no source gives a time has the time its text says, and keeps its id (#187)", async () => {
  const { analyseDays } = await import("../../src/analyse");
  save(row({ id: "kultunaut:1", title: "Planted bingo", time: null }), row({ id: "kultunaut:2", title: "Planted night", time: null }), row({ id: "kultunaut:3", title: "Planted jazz", time: "19:00" }));
  const startTime = (input: string) => (input.includes("bingo") ? "19:30" : input.includes("night") ? "01:00" : "21:00");
  await analyseDays(store, DAY, { llm: { baseUrl: "", apiKey: "", model: "m" }, log: () => {}, now: () => now, stopped: () => false, ask: async (_, _city, input) => ({ analysis: { category: "andet", subcategory: null, forKids: false, minAge: null, maxAge: null, adultsOnly: false, free: null, lowestPrice: null, language: "da", outdoor: null, belongs: true, reason: "", startTime: startTime(input) }, tokens: 1 }) });
  now += 61_000;
  expect(get().events.map((e) => [e.title, e.id, e.start])).toEqual(expect.arrayContaining([
    ["Planted bingo", "kultunaut:1@", "2026-12-05T19:30"],
    ["Planted night", "kultunaut:2@", "2026-12-06T01:00"],
    ["Planted jazz", "kultunaut:3@2026-12-05T19:00", "2026-12-05T19:00"],
  ]));
});

describe("which days", () => {
  test("today and the 13 after it, nothing else", () => {
    for (const ok of [DAY, "2026-12-18"]) expect(days(ok)).not.toBeNull();
    for (const no of ["2026-12-04", "2026-12-19", "2026-12-5", "", "today", "2026-12-05T19:00", "__proto__"]) expect(days(no)).toBeNull();
  });
  test("until 05:00 the day before is today's", () => {
    now = Date.parse("2026-12-06T03:59:00Z"); // 04:59 in Copenhagen
    expect(days(DAY)).not.toBeNull();
    now += 60_000;
    expect(days(DAY)).toBeNull();
  });
});

describe("kept", () => {
  test("a day is made once for as long as the store is the same", () => {
    const first = days(DAY);
    now += 3600_000;
    expect(days(DAY)).toBe(first);
  });
  test("when the store has changed, at most once a minute", () => {
    const first = days(DAY);
    save(row({ title: "Planted A" }));
    expect(days(DAY)).toBe(first);
    now += 60_000;
    expect(get().events).toHaveLength(1);
    store.savePlace("n:x", "x", VALBY, "own", AT);
    const second = days(DAY);
    now += 60_000;
    expect(days(DAY)).not.toBe(second);
    // what says the same has the same tag, so that the browser is not sent it again
    expect(days(DAY)!.etag).toBe(second!.etag);
  });
  test("every way of writing to the store is a change; a prune that removes nothing is none", () => {
    store.saveDay("kultunaut", "2026-11-30", [row({ id: "kultunaut:old@2026-11-30", date: "2026-11-30" })], AT);
    const writes: (() => void)[] = [() => save(row()), () => store.failDay("billetto", DAY, "drift", AT), () => store.savePlace("n:x", "x", null, "none", AT), () => store.savePage("a", { page: null, point: null }, AT), () => store.prune("2026-12-01")];
    for (const write of writes) {
      const before = store.version;
      write();
      expect(store.version).toBeGreaterThan(before);
    }
  });
});
