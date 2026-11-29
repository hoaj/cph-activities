import { describe, expect, test } from "bun:test";
import { dayOf, toEvents, type Row } from "../../src/events";
import { inScope } from "../../src/events/scope";
import { DAY, row } from "./helpers";
import snapshot from "../fixtures/snapshot.json";

const one = (over: Partial<Row>) => toEvents([row(over)], DAY)[0];
const same = (over: Partial<Row>): Row => row({ title: "Planted Show", venue: "Huset", ...over });

describe("scope", () => {
  test.each(["Fodboldtræning", "Andet motionstilbud", "Undervisning", "Danseundervisning", "Gudstjeneste", "Dokumentar", "Andre Film"])("KultuNaut's %s is out", (genre) => {
    expect(inScope(row({ categories: [genre, "Børn"] }))).toBe(false);
  });
  test.each(["Musik", "Fodboldkamp", "Sportsturnering", "Foredrag", "Workshop", "Gospel/Korkoncert", "Børneteater", "Dans"])("%s is in", (genre) => {
    expect(inScope(row({ categories: [genre, "Børn"] }))).toBe(true);
  });
  test.each([["Babysalmesang hold 2", false], ["Basketball for børn (U7)", false], ["Keramik forløb", false], ["Hold dig skarp - tips til hjernen", true], ["Holdbar mode", true]])("the title %s", (title, scope) => {
    expect(inScope(row({ title }))).toBe(scope);
  });
  test("no such rule for the other sources", () => {
    expect(inScope(row({ source: "billetto", title: "Keramik forløb", categories: ["Film"] }))).toBe(true);
  });
  test("an event stays if any of its rows is in scope", () => {
    const out = same({ categories: ["Dokumentar"] });
    expect(toEvents([out], DAY)).toEqual([]);
    expect(toEvents([out, same({ source: "brugbyen" })], DAY)[0]!.rows).toHaveLength(2);
  });
});

describe("the day runs from 05:00 to 05:00", () => {
  test.each([["23:00", DAY], ["05:00", DAY], ["04:59", "2026-12-04"], ["00:00", "2026-12-04"], [null, DAY]])("%s", (time, day) => {
    expect(dayOf(DAY, time)).toBe(day);
  });
  test("a row after midnight is an event of the evening before", () => {
    const late = row({ date: "2026-12-06", time: "01:30", endTime: "03:00" });
    expect(toEvents([late], DAY)[0]).toMatchObject({ day: DAY, start: "2026-12-06T01:30", end: "2026-12-06T03:00" });
    expect(toEvents([late], "2026-12-06")).toEqual([]);
  });
  test("an end at or before the start is the next morning's", () => {
    expect(one({ time: "23:00", endTime: "06:00" })).toMatchObject({ start: `${DAY}T23:00`, end: "2026-12-06T06:00" });
    expect(one({ time: "19:00", endTime: "21:00" })!.end).toBe(`${DAY}T21:00`);
  });
  test("over the new year", () => {
    expect(toEvents([row({ date: "2027-01-01", time: "00:30" })], "2026-12-31")).toHaveLength(1);
  });
});

describe("showings", () => {
  test("a row with several times is several events; its end is the last one's", () => {
    const events = toEvents([row({ source: "billetto", time: "13:00", endTime: "17:10", times: ["13:00", "16:00"] })], DAY);
    expect(events.map((e) => [e.start, e.end])).toEqual([[`${DAY}T13:00`, null], [`${DAY}T16:00`, `${DAY}T17:10`]]);
  });
  test("a brugbyen row showing another date is dropped unless its page lists the date, with the page's time", () => {
    const b = (page?: Row["page"]) => row({ source: "brugbyen", time: "09:00", extra: { shownDate: "2026-12-02" }, ...(page ? { page } : {}) });
    expect(toEvents([b()], DAY)).toEqual([]);
    expect(toEvents([b({ days: [{ date: "2026-12-02", time: "09:00", endTime: null }] })], DAY)).toEqual([]);
    expect(toEvents([b({ days: [{ date: DAY, time: "14:00", endTime: "15:00" }] })], DAY)[0]).toMatchObject({ start: `${DAY}T14:00`, end: `${DAY}T15:00` });
    expect(one({ source: "brugbyen", extra: { shownDate: DAY, recurring: true } })).toBeDefined();
  });
  test("events are sorted by start, those without one last", () => {
    expect(toEvents([row({ time: null }), row({ time: "21:00" }), row({ date: "2026-12-06", time: "01:00" }), row({ time: "09:00" })], DAY).map((e) => e.start?.slice(11))).toEqual(["09:00", "21:00", "01:00", undefined]);
  });
});

describe("fields", () => {
  test("the lead gives the fields and the first link; the next row fills what it lacks", () => {
    const e = toEvents([
      same({ source: "kultunaut", title: "Planted Show på Huset", address: "Planted Gade 1", extra: { description: "Planted text." }, url: "https://k.test/", priceMin: 10 }),
      same({ source: "billetto", title: "PLANTED SHOW", priceMin: 50, priceMax: 80, priceText: "50-80 kr.", url: "https://b.test/" }),
    ], DAY)[0]!;
    expect(e).toMatchObject({
      title: "PLANTED SHOW", venue: "Huset", address: "Planted Gade 1", description: "Planted text.", price: { kind: "known", min: 50, max: 80, text: "50-80 kr." },
      links: [{ source: "billetto", url: "https://b.test/" }, { source: "kultunaut", url: "https://k.test/" }],
    });
    expect(e.rows.map((r) => r.source)).toEqual(["billetto", "kultunaut"]);
  });
  test("the venue's own programme leads Billetto", () => {
    expect(toEvents([same({ source: "billetto" }), same({ source: "kglteater" })], DAY)[0]!.rows[0]!.source).toBe("kglteater");
  });
  test("price", () => {
    expect(one({ free: true })!.price).toMatchObject({ kind: "free", min: 0, max: 0 });
    expect(one({ priceMin: 0, priceMax: 0 })!.price.kind).toBe("free");
    expect(one({ priceMin: 0, priceMax: 80 })!.price).toMatchObject({ kind: "known", min: 0, max: 80 });
    expect(one({})!.price).toEqual({ kind: "unknown", min: null, max: null, text: null });
    expect(one({ priceText: "Se billetsiden" })!.price).toEqual({ kind: "unknown", min: null, max: null, text: "Se billetsiden" });
    expect(one({ page: { priceMin: 60, priceText: "60 kr." } })!.price).toEqual({ kind: "known", min: 60, max: null, text: "60 kr." });
    expect(one({ priceMin: 50, page: { priceMin: 60 } })!.price.min).toBe(50);
  });
  test("sold out when any row says so; cancelled is gone when any row says so", () => {
    expect(one({ extra: { onSale: false } })!.soldOut).toBe(true);
    expect(one({ extra: { onSale: null } })!.soldOut).toBe(false);
    expect(one({ title: "UDSOLGT: Planted" })).toMatchObject({ title: "Planted", soldOut: true });
    expect(toEvents([same({ source: "kglteater", extra: { onSale: false, cancelled: true } }), same({})], DAY)).toEqual([]);
    expect(toEvents([same({}), same({ source: "brugbyen", title: "AFLYST - Planted Show" })], DAY)).toEqual([]);
  });
  test.each([
    ["A whole sentence that is long enough to have been cut off by the source it came from.", "A whole sentence that is long enough to have been cut off by the source it came from."],
    ["A text that Billetto cut in the middle of a word with no mark of it, uheldi", "A text that Billetto cut in the middle of a word with no mark of it..."],
    ["Cut by us at a word, and marked…", "Cut by us at a word, and marked..."],
    ["DJ One, DJ Two", "DJ One, DJ Two"],
  ])("the description %s", (text, shown) => {
    expect(one({ extra: { description: text } })!.description).toBe(shown);
  });
  test("the page's point, address and description count", () => {
    const point = { lat: 55.68, lng: 12.57 };
    expect(one({ point, page: { address: "Planted Vej 2", description: "From the page." } })).toMatchObject({ point, address: "Planted Vej 2", description: "From the page." });
  });
});

describe("the recorded snapshot (18, 21 and 22 November)", () => {
  const rows = (snapshot.items as unknown as Row[]).filter((r) => (r.source as string) !== "wannasport");
  const days = ["2026-11-18", "2026-11-21", "2026-11-22"];
  const events = days.map((d) => toEvents(rows, d));

  test("its rows become about 210 events a day", () => {
    expect(rows.filter(inScope)).toHaveLength(742);
    expect(events.map((e) => e.length)).toEqual([226, 232, 164]);
  });
  test("every row in scope is in exactly one event", () => {
    const ids = events.flat().flatMap((e) => e.rows.filter(inScope).map((r) => `${r.id}|${r.date}|${e.start}`));
    expect(new Set(ids).size).toBe(ids.length);
  });
  test("\"Morgensang\" at five places at the same time is five events", () => {
    for (const day of events) {
      const places = day.filter((e) => e.title === "Morgensang").map((e) => `${e.start} ${e.venue}`);
      expect(new Set(places).size).toBe(places.length);
    }
  });
  test("the order of the rows does not matter", () => {
    const key = (e: ReturnType<typeof toEvents>) => e.map((x) => x.rows.map((r) => r.id).sort().join()).sort();
    expect(days.flatMap((d) => key(toEvents([...rows].reverse(), d)))).toEqual(events.flatMap(key));
  });
});
