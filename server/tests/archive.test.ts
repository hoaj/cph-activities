import { afterEach, beforeEach, expect, test } from "bun:test";
import { keysOf, type Analysis } from "../src/analyse";
import { archivePast, judgedDay } from "../src/archive";
import { placedDay } from "../src/places";
import { Store } from "../src/store";
import { DAY, row } from "./events/helpers";

const NEXT = "2026-12-06";
const AT = "2026-12-05T09:00:00.000Z";
const ANSWER: Analysis = { category: "koncert", subcategory: null, forKids: false, minAge: null, maxAge: null, adultsOnly: false, free: null, lowestPrice: 150, language: "none", outdoor: false, belongs: true, reason: "", startTime: null };
let store: Store;
beforeEach(() => {
  store = new Store(":memory:");
});
afterEach(() => store.close());

test("a past day's events are kept as the website showed them, with their place and analysis, after their rows are pruned", () => {
  store.saveDay("kultunaut", DAY, [row({ id: "a", title: "Planted jazz", venue: "Planted Hus" }), row({ id: "b", title: "Planted talk" })], AT);
  store.saveDay("kultunaut", NEXT, [row({ id: "c", date: NEXT, time: "01:00", title: "Planted night" }), row({ id: "d", date: NEXT })], AT);
  const shown = placedDay(store, DAY);
  store.saveAnalysis(keysOf(shown)[0]!.key, ANSWER, "planted-model", AT);
  archivePast(store, NEXT, AT);
  store.prune(NEXT);
  expect(store.rows(DAY).map((r) => r.id)).toEqual(["c", "d"]);
  const kept = store.archived(DAY);
  expect(kept.map((k) => k.event)).toEqual(shown.events);
  expect(kept.map((k) => k.event.title)).toEqual(["Planted jazz", "Planted talk", "Planted night"]);
  expect(kept.map((k) => k.analysis)).toEqual([ANSWER, null, null]);
  expect(kept[0]!.place).toMatchObject({ name: "Planted Hus" });
  expect(store.archived(NEXT)).toEqual([]);
});

test("a day archived again replaces what it had: no event is kept twice", () => {
  store.saveDay("kultunaut", DAY, [row({ id: "a" }), row({ id: "b" })], AT);
  archivePast(store, NEXT, AT);
  store.saveDay("kultunaut", DAY, [row({ id: "a" })], AT);
  archivePast(store, NEXT, AT);
  expect(store.archived(DAY).map((k) => k.event.rows[0]!.id)).toEqual(["a"]);
});

test("archiving is no change to what the website shows", () => {
  store.saveDay("kultunaut", DAY, [row()], AT);
  const v = store.version;
  archivePast(store, NEXT, AT);
  expect(store.version).toBe(v);
});

test("the judge gets what the model read and answered, whether under today's prompt, and no rows", () => {
  store.saveDay("kultunaut", DAY, [row({ id: "a", title: "Planted jazz", venue: "Planted Hus", extra: { description: "Planted text." } }), row({ id: "b", title: "Planted talk" })], AT);
  const shown = placedDay(store, DAY);
  const keys = keysOf(shown);
  store.saveAnalysis(keys[0]!.key, ANSWER, "planted-model", AT);
  archivePast(store, NEXT, AT);
  const judged = judgedDay(store, DAY);
  expect(judged.map((j) => [j.title, j.sources, j.analysis, j.current])).toEqual([["Planted jazz", ["kultunaut"], ANSWER, true], ["Planted talk", ["kultunaut"], null, false]]);
  expect(judged[0]!.input).toBe(keys[0]!.input);
  expect(judged[0]).not.toHaveProperty("rows");
  expect(judgedDay(store, NEXT)).toEqual([]);
  // asked again under a new prompt, after it was archived: the archived answer is no longer today's
  store.saveAnalysis(keys[0]!.key, { ...ANSWER, category: "klub" }, "planted-model", AT);
  expect(judgedDay(store, DAY)[0]!.current).toBe(false);
});
