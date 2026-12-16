import { expect, test } from "bun:test";
import type { Day, Event } from "../../web/model";
import { datesOf, read, searchEvents, wrong } from "../../web/webmcp";

const DAY = "2026-12-09"; // a Wednesday
const NEXT = "2026-12-10";
const NOW = `${DAY}T13:12`;
const ORIGIN = "https://www.example.test";
const ev = (id: string, start: string | null, o: Partial<Event> = {}): Event => ({ id, title: `Planted ${id}`, start, end: null, placeId: "p", price: { kind: "unknown", min: null, max: null, text: null }, soldOut: false, description: null, home: null, links: [{ source: "kultunaut", url: "https://www.example.test/1" }], analysis: null, ...o });
const of = (day: string, ...events: Event[]): Day => ({ day, collectedAt: [], events, places: [{ id: "p", name: "Planted Hus", address: "Planted Gade 1, 2500 Valby", point: { lat: 55.66, lng: 12.51 }, area: "5" }, { id: "q", name: "Planted Plads", address: null, point: null, area: "1" }] });
const ids = (got: Day[], s: Parameters<typeof searchEvents>[1]) => searchEvents(got, s, NOW, ORIGIN).events.map((e) => e.id);

test("the days asked for, in words or as a date", () => {
  expect([datesOf("today", NOW), datesOf("tomorrow", NOW), datesOf("weekend", NOW), datesOf(NEXT, NOW)]).toEqual([[DAY], [NEXT], ["2026-12-12", "2026-12-13"], [NEXT]]);
  expect(datesOf("all", NOW)).toHaveLength(14);
  expect([datesOf("2026-12-08", NOW), datesOf("2026-12-23", NOW), datesOf("friday", NOW)]).toEqual([null, null, null]);
});

test("what is wrong with the input names what is right", () => {
  expect(wrong({}, NOW)).toBeNull();
  expect(wrong({ when: "weekend", categories: ["koncert"], areas: ["Valby"], timesOfDay: ["evening"] }, NOW)).toBeNull();
  expect(wrong({ when: "friday" }, NOW)).toContain("2026-12-09 to 2026-12-22");
  expect(wrong({ categories: ["concert"] }, NOW)).toContain("koncert");
  expect(wrong({ areas: ["Malmö"] }, NOW)).toContain("Indre By");
  expect(wrong({ timesOfDay: ["noon"] }, NOW)).toContain("evening");
});

test("one word is taken for a list of one", () => {
  expect(read({ categories: "koncert", query: 5, limit: 3 })).toEqual({ categories: ["koncert"], subcategories: [], areas: [], timesOfDay: [], query: "5", limit: 3 });
});

test("today's are from now on, unless a time of day is asked for; another day's are all", () => {
  const today = of(DAY, ev("early", `${DAY}T08:00`), ev("late", `${DAY}T19:00`));
  expect(ids([today], {})).toEqual(["late"]);
  expect(ids([today], { timesOfDay: ["morning"] })).toEqual(["early"]);
  expect(ids([of(NEXT, ev("a", `${NEXT}T08:00`), ev("b", `${NEXT}T19:00`))], {})).toEqual(["a", "b"]);
});

test("by when they start, both times with it, the night after the day too", () => {
  const day = of(NEXT, ev("17", `${NEXT}T17:00`, { end: `${NEXT}T22:00` }), ev("20", `${NEXT}T20:00`), ev("21", `${NEXT}T21:00`), ev("01", "2026-12-11T01:00"), ev("none", null));
  expect([ids([day], { startFrom: "20:00", startTo: "20:00" }), ids([day], { startFrom: "21:00" }), ids([day], { startTo: "20:00" }), ids([day], { startFrom: "22:00", startTo: "02:00" })]).toEqual([["20"], ["21", "01"], ["17", "20"], ["01"]]);
  // today's that have begun too, when a time to start from is asked for
  const today = of(DAY, ev("early", `${DAY}T08:00`), ev("late", `${DAY}T19:00`));
  expect([ids([today], { startFrom: "08:00", startTo: "09:00" }), ids([today], { startTo: "20:00" })]).toEqual([["early"], ["late"]]);
  expect([wrong({ startFrom: "20:00", startTo: "20:00" }, NOW), wrong({ startFrom: "22:00", startTo: "02:00" }, NOW)]).toEqual([null, null]);
  expect([wrong({ startFrom: "8pm" }, NOW), wrong({ startFrom: "20:00", startTo: "18:00" }, NOW)]).toEqual([expect.stringContaining("HH:MM"), expect.stringContaining("before")]);
});

test("by words, category, area, price and for children", () => {
  const analysis = { category: "koncert", forKids: true, minAge: null, maxAge: null, adultsOnly: false, free: false, lowestPrice: null, language: "da" } as Event["analysis"];
  const day = of(NEXT, ev("jazz", null, { description: "Planted jazz", analysis }), ev("free", null, { placeId: "q", price: { kind: "free", min: 0, max: 0, text: null } }));
  expect([ids([day], { query: "JAZZ" }), ids([day], { categories: ["koncert"] }), ids([day], { areas: ["Valby"] }), ids([day], { forKids: true })]).toEqual([["jazz"], ["jazz"], ["jazz"], ["jazz"]]);
  expect([ids([day], { free: true }), ids([day], { areas: ["Indre By"] })]).toEqual([["free"], ["free"]]);
});

test("by a kind inside a category, which each event found tells", () => {
  const A = { forKids: false, minAge: null, maxAge: null, adultsOnly: false, free: false, lowestPrice: null, language: "da" };
  const day = of(NEXT, ev("standup", null, { analysis: { ...A, category: "scene", subcategory: "comedy" } as Event["analysis"] }), ev("play", null, { analysis: { ...A, category: "scene", subcategory: "teater" } as Event["analysis"] }));
  expect([ids([day], { subcategories: ["scene/comedy"] }), ids([day], { categories: ["scene"] })]).toEqual([["standup"], ["standup", "play"]]);
  expect(searchEvents([day], { subcategories: ["scene/comedy"] }, NOW, "https://planted.test").events[0]).toMatchObject({ category: "scene", subcategory: "comedy" });
  expect(wrong({ subcategories: ["comedy"] }, NOW)).toContain("scene/comedy");
});

test("an event on several days is told once; all are counted, and no more than the limit are told", () => {
  const got = [of(DAY, ev("a", null)), of(NEXT, ev("a", null), ev("b", null), ev("c", null))];
  const { total, events } = searchEvents(got, { limit: 2 }, NOW, ORIGIN);
  expect([total, events.map((e) => [e.id, e.day])]).toEqual([3, [["a", DAY], ["b", NEXT]]]);
});

test("an event as it is told, with its own address on the page", () => {
  const e = ev("kultunaut:1@x", `${NEXT}T19:00`, { price: { kind: "known", min: 50, max: null, text: null } });
  expect(searchEvents([of(NEXT, e)], {}, NOW, ORIGIN).events[0]).toEqual({
    id: "kultunaut:1@x", day: NEXT, title: "Planted kultunaut:1@x", start: `${NEXT}T19:00`, end: null, place: "Planted Hus", address: "Planted Gade 1, 2500 Valby", area: "Valby",
    category: null, subcategory: null, price: "50 kr.", soldOut: false, forKids: null, description: null, organiserUrl: "https://www.example.test/1", url: `${ORIGIN}/?d=${NEXT}&e=kultunaut%3A1%40x`,
  });
});
