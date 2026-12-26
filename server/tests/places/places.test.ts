import { meetingPoint } from "../../../skills/cykom/cli/src/lib/activities";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import KBH from "../../cities/kbh";
import { toEvents } from "../../src/events";
import { findPlaces, placed, placedDay, placesOf } from "../../src/places";
import type { PlaceQuery } from "../../src/places/query";
import { Store } from "../../src/store";
import { DAY, row } from "../events/helpers";

const AT = "2026-12-01T03:00:00.000Z";
const VALBY = { lat: 55.6642, lng: 12.5118 };
const near = (p: typeof VALBY, metres: number) => ({ lat: p.lat + metres / 111_195, lng: p.lng });
let store: Store;
beforeEach(() => void (store = new Store(":memory:")));
afterEach(() => store.close());

describe("findPlaces", () => {
  const asked: string[] = [];
  const logs: [string, any][] = [];
  beforeEach(() => void ((asked.length = 0), (logs.length = 0)));
  const find = (answer: (q: PlaceQuery) => typeof VALBY | null = () => null, o: object = {}) =>
    findPlaces(store, DAY, (e, f) => void logs.push([e, f]), { pause: async () => {}, geocode: async (_: unknown, q: PlaceQuery) => (asked.push(q.key), answer(q) ? { point: answer(q)!, by: "nominatim" } : null), ...o });
  const save = (...rows: ReturnType<typeof row>[]) => {
    for (const source of new Set(rows.map((r) => r.source))) store.saveDay(source, DAY, rows.filter((r) => r.source === source), AT);
  };

  test("another row's own point at the same address comes before the geocoders", async () => {
    save(row({ source: "teaterbilletter", address: "Planted Gade 1, København K", point: VALBY }), row({ source: "kulturkbh", venue: "Huset", address: "Huset, Planted Gade 1, 1000 København K" }));
    await find();
    expect(asked).toEqual([]);
    expect(store.places()).toEqual(new Map([["a:planted gade 1", VALBY]]));
  });
  test("so does one at the same name, unless the name is of several houses", async () => {
    save(row({ source: "billetto", venue: "Planted Hus, salen", point: VALBY }), row({ source: "kulturkbh", venue: "Planted Hus" }));
    await find();
    expect([asked, store.places().get("n:planted hus")]).toEqual([[], VALBY]);
    save(row({ source: "billetto", venue: "Planted Opera", point: VALBY }), row({ source: "teaterbilletter", venue: "Planted Opera", point: near(VALBY, 900) }), row({ source: "kulturkbh", venue: "Planted Opera" }));
    await find();
    expect([asked, store.places().get("n:planted opera")]).toEqual([["n:planted opera"], null]);
  });
  test("the point the others are closest to, so one that is off does not decide", async () => {
    save(row({ source: "billetto", address: "Planted Gade 1", point: near(VALBY, 3000) }), ...[0, 10, 20].map((m) => row({ source: "teaterbilletter", address: "Planted Gade 1", point: near(VALBY, m) })), row({ source: "kulturkbh", address: "Planted Gade 1" }));
    await find();
    expect(store.places().get("a:planted gade 1")).toEqual(near(VALBY, 10));
  });
  test("each house is asked for once, for good, with a pause before each", async () => {
    let pauses = 0;
    save(row({ source: "kulturkbh", address: "Planted Gade 1" }), row({ source: "kulturkbh", address: "Planted Gade 1, 2. sal" }), row({ source: "kulturkbh", address: "Planted Gade 2" }));
    const o = { pause: async () => void pauses++ };
    await find((q) => (q.number === "1" ? VALBY : null), o);
    await find(() => VALBY, o);
    expect(asked).toEqual(["a:planted gade 1", "a:planted gade 2"]);
    expect(pauses).toBe(2);
    expect(store.places()).toEqual(new Map([["a:planted gade 1", VALBY], ["a:planted gade 2", null]]));
    expect(logs).toEqual([["place_found", { key: "a:planted gade 1", text: "Planted Gade 1", by: "nominatim" }], ["place_missed", { key: "a:planted gade 2", text: "Planted Gade 2" }]]);
  });
  test("one nobody knew takes a point that a source gives later", async () => {
    save(row({ source: "kulturkbh", address: "Planted Gade 1" }));
    await find();
    save(row({ source: "billetto", address: "Planted Gade 1", point: VALBY }));
    await find();
    expect([asked, store.places().get("a:planted gade 1")]).toEqual([["a:planted gade 1"], VALBY]);
  });
  test("not asked for: a row with a point, one out of scope, and one whose page is still to be read", async () => {
    save(row({ source: "billetto", address: "Planted Gade 1", point: VALBY }), row({ source: "kultunaut", address: "Planted Gade 2" }), row({ source: "kultunaut", id: "yoga", address: "Planted Gade 3", categories: ["Yoga"] }), row({ source: "brugbyen", id: "b", address: "Planted Gade 4" }));
    await find();
    expect(asked).toEqual([]);
    for (const id of ["yoga", "b"]) store.savePage(id, { page: null, point: null }, AT);
    await find();
    expect(asked).toEqual(["a:planted gade 4"]);
  });
  test("a house that cannot be asked for keeps nothing, and the others are asked for", async () => {
    save(...[1, 2, 3].map((n) => row({ source: "kulturkbh", address: `Planted Gade ${n}` })));
    await find((q) => { if (q.number === "1") throw new Error("429"); return VALBY; });
    expect([...store.places().keys()]).toEqual(["a:planted gade 2", "a:planted gade 3"]);
  });
  test("those that could not be asked for come last the next time", async () => {
    const failed = new Set<string>();
    save(...[1, 2, 3, 4, 5].map((n) => row({ source: "kulturkbh", address: `Planted Gade ${n}` })));
    const answer = (q: PlaceQuery) => { if (Number(q.number) <= 3) throw new Error("403"); return VALBY; };
    await expect(find(answer, { failed })).rejects.toThrow("403");
    expect(asked).toHaveLength(3);
    await expect(find(answer, { failed })).rejects.toThrow("403");
    expect([...store.places().keys()]).toEqual(["a:planted gade 4", "a:planted gade 5"]);
  });
  test("three in a row end it", async () => {
    save(...[1, 2, 3, 4].map((n) => row({ source: "kulturkbh", address: `Planted Gade ${n}` })));
    await expect(find(() => { throw new Error("429"); })).rejects.toThrow("429");
    expect(asked).toHaveLength(3);
    expect(store.places().size).toBe(0);
  });
  test("what organisers wrote is never sent, also when it has no point", async () => {
    save(row({ source: "billetto", id: "b", venue: "Planted Klub", address: "Planted Gade 1, København" }), row({ source: "kultunaut", id: "k", venue: "Planted Forening" }));
    store.savePage("k", { page: null, point: null }, AT);
    await find(() => VALBY);
    expect([asked, store.places().size, logs]).toEqual([[], 0, []]);
    save(row({ source: "kulturkbh", address: "Planted Gade 1, 1000 København K" }));
    await find(() => VALBY);
    expect(asked).toEqual(["a:planted gade 1"]);
  });
  test("of two rows of one house, the one that may be sent is", async () => {
    let text = "";
    save(row({ source: "kulturkbh", address: "Planted Gade 1, 2500 Valby" }), row({ source: "billetto", address: "PLANTED GADE 1, Copenhagen" }));
    await find((q) => (text = q.text, VALBY));
    expect(text).toBe("Planted Gade 1, 2500 Valby");
    store.saveDay("kulturkbh", DAY, [row({ source: "kulturkbh", address: "Anden Gade 2, 2500 Valby" })], AT);
    store.saveDay("billetto", "2026-12-06", [row({ source: "billetto", date: "2026-12-06", address: "ANDEN GADE 2, Copenhagen" })], AT);
    await find((q) => (text = q.text, VALBY));
    expect(text).toBe("Anden Gade 2, 2500 Valby");
  });
  test("an address whose points are of several houses takes none of them", async () => {
    save(row({ source: "billetto", address: "Planted Gade 1", point: VALBY }), row({ source: "teaterbilletter", address: "Planted Gade 1", point: near(VALBY, 4000) }), row({ source: "kulturkbh", address: "Planted Gade 1" }));
    await find();
    expect(asked).toEqual(["a:planted gade 1"]);
  });
  test("a text that is no street spreads no point", async () => {
    save(row({ source: "billetto", venue: "Shared 24 hours before event date", address: "Shared 24 hours before event date, Copenhagen", point: VALBY }), row({ source: "billetto", venue: "Shared 24-48 hours before event date", address: "Shared 24-48 hours before event date, Copenhagen" }));
    await find(() => VALBY);
    expect(store.places().size).toBe(0);
  });
  test("it ends when stopped", async () => {
    save(row({ source: "kulturkbh", address: "Planted Gade 1" }), row({ source: "kulturkbh", address: "Planted Gade 2" }));
    await find(() => VALBY, { stopped: () => asked.length === 1 });
    expect(asked).toHaveLength(1);
  });
});

describe("placed", () => {
  test("a source's point outside the two municipalities is none: the house's point, else no point", () => {
    const far = { lat: 56.15, lng: 10.2 };
    const [known, none] = placed(KBH, [row({ address: "Planted Gade 1", point: far }), row({ address: "Planted Gade 2", point: far })], new Map([["a:planted gade 1", VALBY]]));
    expect([known!.point, none!.point]).toEqual([VALBY, null]);
  });
  test("a row's own point, else its house's", () => {
    const known = new Map([["a:planted gade 1", VALBY], ["a:planted gade 2", null]]);
    const own = near(VALBY, 40);
    const points = placed(KBH, [row({ address: "Planted Gade 1", point: own }), row({ address: "Planted Gade 1" }), row({ address: "Planted Gade 2" }), row({ venue: null })], known).map((r) => r.point ?? null);
    expect(points).toEqual([own, VALBY, null, null]);
  });
  test("a table entry that is one source's is no other's", () => {
    const [own, other] = placed(KBH, [row({ source: "kglteater", venue: "Operaen" }), row({ source: "kulturkbh", venue: "Operaen, Christiania" })], new Map());
    expect([!!own!.point, !!other!.point]).toEqual([true, false]);
  });
  test("a run club that meets at a café no geocoder knows, and a Facebook page that names its club, have their table's point (#308)", () => {
    const [segalls, mcmc, other] = placed(KBH, [
      row({ source: "cykom", venue: meetingPoint("Join us every Thursday morning. We meet at Café Segalls and head out for a 6 km social run.")!.venue }),
      row({ source: "facebook", venue: "Meat City Music Club / MCMC" }),
      row({ source: "kulturkbh", venue: "Meat City Music Club / MCMC" }),
    ], new Map());
    expect(segalls!.point).toEqual({ lat: 55.678475, lng: 12.582957 });
    expect(placed(KBH, [row({ source: "cykom", venue: "Cafe Segalls" })], new Map())[0]!.point).toEqual({ lat: 55.678475, lng: 12.582957 });
    expect(mcmc!.point).toEqual({ lat: 55.669066, lng: 12.560602 });
    expect(other!.point ?? null).toBeNull();
  });
  test("the hand-made table comes before what was found", () => {
    expect(placed(KBH, [row({ address: "Sønder Boulevard 73, 1720 København V" })], new Map([["a:sønder boulevard 73", VALBY]]))[0]!.point).not.toEqual(VALBY);
  });
});

describe("placesOf", () => {
  const of = (...rows: ReturnType<typeof row>[]) => placesOf(KBH, toEvents(rows, DAY));
  const hall = (over: object) => row({ venue: "Planted Hus", address: "Planted Gade 1, 1000 København K", point: VALBY, ...over });

  test("one place for a house, whatever its rooms and floors", () => {
    const { places, placeIds } = of(hall({ venue: "Planted Hus, salen", time: "10:00" }), hall({ venue: "Planted Hus, 2. sal", address: "Planted Gade 1, 2. sal", time: "12:00" }), hall({ point: near(VALBY, 20), time: "14:00" }));
    expect(places).toEqual([{ id: "a:planted gade 1", name: "Planted Hus", address: "Planted Gade 1, 1000 København K", point: VALBY, area: "5" }]);
    expect(placeIds).toEqual(Array(3).fill("a:planted gade 1"));
  });
  test("a house with two addresses is one, two houses of one name are two", () => {
    expect(of(hall({}), hall({ address: "Anden Gade 9", point: near(VALBY, 120), time: "12:00" })).places).toHaveLength(1);
    expect(of(hall({}), hall({ address: "Anden Gade 9", point: near(VALBY, 2000), time: "12:00" })).places).toHaveLength(2);
  });
  test("an event that says only the name is at the one place of that name", () => {
    expect(of(hall({}), hall({ address: null, point: null, time: "12:00" })).placeIds).toEqual(["a:planted gade 1", "a:planted gade 1"]);
  });
  test("but not when there are two of them", () => {
    const { places, placeIds } = of(hall({}), hall({ address: "Anden Gade 9", point: near(VALBY, 2000), time: "12:00" }), hall({ address: null, point: null, time: "14:00" }));
    expect(places.map((p) => p.id).sort()).toEqual(["a:anden gade 9", "a:planted gade 1", "n:planted hus"]);
    expect(placeIds.filter((id) => id === "n:planted hus")).toHaveLength(1);
    expect(places.find((p) => p.id === "n:planted hus")!.point).toBeNull();
  });
  test("one with an address of its own is not at another house of its name, though it has no point", () => {
    expect(of(hall({}), hall({ address: "Anden Gade 9", point: null, time: "12:00" })).placeIds.toSorted()).toEqual(["a:anden gade 9", "a:planted gade 1"]);
    expect(of(hall({ point: null }), hall({ address: "Anden Gade 9", point: null, time: "12:00" })).places).toHaveLength(2);
  });
  test("the name is shown as it is written", () => expect(of(row({ venue: "Alle Tiders", point: VALBY })).places[0]!.name).toBe("Alle Tiders"));
  test("an address is read as its own source writes them, whoever leads", () => {
    const at = { title: "Planted Concert Night", time: "20:00", venue: "Lygten Station", point: VALBY };
    const { places } = of(row({ ...at, source: "billetto", address: "Lygten Station, Copenhagen" }), row({ ...at, page: { address: "Lygten 2, København NV" } }));
    expect(places).toMatchObject([{ id: "a:lygten 2", address: "Lygten 2, København NV" }]);
  });
  test("two that have no point are one place, also beside two that have", () => {
    const { places } = of(hall({}), hall({ point: near(VALBY, 4000), time: "12:00" }), hall({ point: null, time: "14:00" }), hall({ point: null, time: "16:00" }));
    expect(places).toHaveLength(3);
    expect(new Set(places.map((p) => p.id)).size).toBe(3);
  });
  test("no two places have one id", () => {
    const two = [hall({ address: null }), hall({ address: null, point: near(VALBY, 2000), time: "12:00" })];
    const { places, placeIds } = of(...two, row({ venue: null, point: near(VALBY, 500), time: "15:00" }), row({ venue: "Biblioteket", point: near(VALBY, 500), time: "16:00" }));
    expect(places.map((p) => p.id).sort()).toEqual(["n:planted hus@55.6642,12.5118", "n:planted hus@55.6822,12.5118", "p:55.6687,12.5118"]);
    expect(new Set(placeIds).size).toBe(3);
  });
  test("one address far apart is two places", () => {
    expect(new Set(of(hall({}), hall({ point: near(VALBY, 4000), time: "12:00" })).placeIds).size).toBe(2);
  });
  test("with an address and no point, a postcode that is one area's gives the area", () => {
    const area = (town: string) => of(hall({ point: null, address: `Planted Gade 1, ${town}` })).places[0]!.area;
    expect(["2500 Valby", "2720 Vanløse", "2700 Brønshøj", "2000 Frederiksberg", "1850 Frederiksberg C", "2400 København NV", "1799 København V", "København K"].map(area)).toEqual(["5", "6", "7", "frederiksberg", "frederiksberg", null, null, null]);
  });
  test("a place with no point is one, with no area; an event that says nothing has none", () => {
    const { places, placeIds } = of(row({ venue: "Planted Sted", time: "10:00" }), row({ venue: null, time: "12:00" }));
    expect(places).toEqual([{ id: "n:planted sted", name: "Planted Sted", address: null, point: null, area: null }]);
    expect(placeIds).toEqual(["n:planted sted", null]);
  });
  test("a point and no text is a place", () => {
    expect(of(row({ venue: null, point: VALBY })).places).toMatchObject([{ id: "p:55.6642,12.5118", point: VALBY, area: "5" }]);
  });
  test("it does not depend on the order of the events", () => {
    const events = toEvents([hall({ time: "10:00" }), hall({ venue: "Huset i gården", time: "12:00" }), hall({ address: "Anden Gade 9", point: near(VALBY, 100), time: "14:00" }), row({ venue: "Planted Sted", time: "16:00" })], DAY);
    const sorted = (e: typeof events) => placesOf(KBH, e).places.toSorted((a, b) => (a.id < b.id ? -1 : 1));
    expect(sorted(events.toReversed())).toEqual(sorted(events));
  });
});

test("placedDay: the points join what the venues' names do not", () => {
  const at = { title: "Planted Concert", time: "20:00" };
  store.saveDay("billetto", DAY, [row({ ...at, source: "billetto", venue: "Huset", point: VALBY })], AT);
  store.saveDay("kulturkbh", DAY, [row({ ...at, source: "kulturkbh", venue: "Den gamle smedje", address: "Planted Gade 1" })], AT);
  expect(placedDay(store, DAY).events).toHaveLength(2);
  store.savePlace("a:planted gade 1", "Planted Gade 1", near(VALBY, 30), "own", AT);
  const { events, places, placeIds } = placedDay(store, DAY);
  expect(events.map((e) => e.rows.length)).toEqual([2]);
  expect(placeIds).toEqual([places[0]!.id]);
});
