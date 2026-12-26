import { afterEach, beforeEach, expect, test } from "bun:test";
import KBH from "../../cities/kbh";
import { missingPins, pinsBody } from "../../src/collect/pins";
import type { Item, Source } from "../../src/collect/types";
import { placed } from "../../src/places";
import { Store } from "../../src/store";
import { row } from "../events/helpers";

const DAY = "2026-12-02", AT = "2026-12-01T12:00:00Z";
let store: Store;
beforeEach(() => void (store = new Store(":memory:")));
afterEach(() => store.close());
const save = (source: Source, ...rows: Partial<Item>[]) =>
  store.saveDay(source, DAY, rows.map((r, i) => row({ id: `${source}:${i}`, source, date: DAY, title: `Planted ${source} ${i}`, address: undefined, ...r } as any)), AT, true);
const nobody = (key: string) => store.savePlace(key, key, null, "none", AT);
const missing = () => missingPins(store, "2026-12-01", false);

test("a house nobody knew is missing, one still to be asked for is not", async () => {
  save("absalon", { venue: "Planted Venue" }, { venue: "Unasked Venue" });
  nobody("n:planted venue");
  expect(await missing()).toMatchObject([{ key: "n:planted venue", name: "Planted Venue" }]);
});
test("an event the analysis has not been asked about does not count when there is an analysis", async () => {
  save("absalon", { venue: "Planted Venue" });
  nobody("n:planted venue");
  expect(await missingPins(store, "2026-12-01", true)).toEqual([]);
});
test("an organiser's own text is not told, alone or at a house another source names too", async () => {
  save("billetto", { venue: "Planted Stue" });
  expect(await missing()).toEqual([]);
  save("absalon", { venue: "Zed House", address: "Plantedgade 1, 2200 København" });
  save("billetto", { venue: "Jens Hansens Stue", address: "Plantedgade 1, 2200 København" });
  nobody("a:plantedgade 1");
  const list = await missing();
  expect(list).toMatchObject([{ key: "a:plantedgade 1", name: "Zed House, Plantedgade 1, 2200 København" }]);
  expect(pinsBody(KBH, list)).not.toContain("Hansen");
});
test("a house named by one source and addressed by an untold one is missing under the name that was asked for", async () => {
  save("absalon", { venue: "Foo House", title: "Planted evening" });
  save("kultunaut", { venue: "Foo House", address: "Plantedgade 1, 2200 København", title: "Planted evening" });
  nobody("n:foo house");
  expect(await missing()).toMatchObject([{ key: "n:foo house", name: "Foo House" }]);
});
test("one the table says has no place is neither missing nor given the point the store has", async () => {
  save("mato", { venue: "Hanzō" });
  nobody("n:hanzō");
  expect(await missing()).toEqual([]);
  const point = { lat: 55.68, lng: 12.57 };
  expect(placed(KBH, store.rows(DAY), new Map([["n:hanzō", point]]))[0]!.point).toBeFalsy();
});
test("the text: nothing when none is missing, and a name can neither mention nor link", () => {
  expect(pinsBody(KBH, [])).toBeNull();
  const body = pinsBody(KBH, [{ key: "n:x", name: "x` @hoaj [a](b)\n# y", events: [{ day: DAY, url: "https://example.org/1" }] }])!;
  expect(body).toContain("`n:x`: `x @hoaj [a](b) # y`: 2026-12-02 <https://example.org/1>");
  expect(body).toContain("`server/cities/kbh/places.json`");
});
