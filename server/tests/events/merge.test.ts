import { describe, expect, test } from "bun:test";
import { toEvents, type Row } from "../../src/events";
import { metres, sameTitle } from "../../src/events/merge";
import { DAY, row } from "./helpers";

const sources = (rows: Row[]) => toEvents(rows, DAY).map((e) => e.rows.map((r) => r.source));
const pair = (a: Partial<Row>, b: Partial<Row>) => sources([row({ title: "Planted Concert Night", venue: "Huset", source: "billetto", ...a }), row({ title: "Planted Concert Night", venue: "Huset", ...b })]).length;

describe("titles", () => {
  test.each([
    ["Pokémon-dag", "Pokémon-dag på biblioteket", true],
    ["“Togrejser for begyndere – på skinner”", "Togrejser for begyndere - på skinner", true],
    ["Det er derfor jeg SKÆLVER", "Det der derfor jeg SKÆLVER", true],
    ["UDSOLGT: Evita", "Evita", true],
    ["Julekoncert med Harmonize", "Julekoncert med CopenHarmony", false],
    ["Morgensang", "Morgenyoga", false],
    ["Rose Garden", "Primrose Garden", false],
    ["Rose", "Primrose", false],
    ["🎄", "🎅", false],
  ])("%s / %s", (a, b, same) => {
    expect(sameTitle(a, b)).toBe(same);
    expect(sameTitle(b, a)).toBe(same);
  });
});

describe("start", () => {
  test("at most 30 minutes apart", () => {
    expect(pair({ time: "19:00" }, { time: "19:30" })).toBe(1);
    expect(pair({ time: "19:00" }, { time: "19:31" })).toBe(2);
  });

  test("across midnight", () => {
    expect(pair({ time: "23:50" }, { date: "2026-12-06", time: "00:10" })).toBe(1);
  });

  test("a row joins the showing with the nearest start, whatever order they come in", () => {
    const b = (time: string) => row({ source: "billetto", title: "Planted Show", venue: "Huset", time });
    const k = (time: string) => row({ source: "kultunaut", title: "Planted Show", venue: "Huset", time });
    for (const rows of [[b("15:00"), k("14:40"), k("15:00")], [k("15:00"), k("14:40"), b("15:00")]]) {
      expect(toEvents(rows, DAY).map((e) => [e.start!.slice(11), e.rows.length])).toEqual([["14:40", 1], ["15:00", 2]]);
    }
  });

  test("a row without a time joins a single showing, and the event gets its time", () => {
    const events = toEvents([row({ source: "kulturkbh", title: "Planted Show", venue: "Huset", time: null }), row({ title: "Planted Show", venue: "Huset", time: "20:00", endTime: "22:00" })], DAY);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ start: `${DAY}T20:00`, end: `${DAY}T22:00` });
  });

  test("a row without a time stays alone when it could be two showings, or only shares words", () => {
    const k = (time: string) => row({ title: "Planted Show", venue: "Huset", time });
    expect(toEvents([row({ source: "kulturkbh", title: "Planted Show", venue: "Huset", time: null }), k("18:00"), k("21:00")], DAY)).toHaveLength(3);
    expect(toEvents([row({ source: "kulturkbh", title: "Nordisk Lys filmfestival", venue: "Huset", time: null }), row({ title: "Drømme Nordisk lys", venue: "Huset" })], DAY)).toHaveLength(2);
  });
});

describe("place", () => {
  test.each([
    ["Huset", "Huset, 2. sal", 1],
    ["Gamle Scene", "Det Kongelige Teater - Gamle Scene", 1],
    ["Kulturhuset BRØK", "BRØK, Brønshøj Kulturhus", 1],
    ["Huset", "Pladsen", 2],
    ["Bar", "Barsel", 2],
  ])("%s / %s", (a, b, events) => {
    expect(pair({ venue: a }, { venue: b })).toBe(events);
  });

  test("points within 300 m agree when the names do not", () => {
    const at = (m: number) => ({ lat: 55.68 + m / 111_195, lng: 12.57 });
    expect(metres(at(0), at(300))).toBeCloseTo(300, 0);
    expect(pair({ venue: "Bartof Café", point: at(0) }, { venue: "Bartof Cafe", point: at(299) })).toBe(1);
    expect(pair({ venue: "Bartof Café", point: at(0) }, { venue: "Bartof Cafe", point: at(301) })).toBe(2);
    expect(pair({ venue: "Bartof Café", point: at(0) }, { venue: "Bartof Cafe" })).toBe(2);
  });

  test("without a place the titles must be identical", () => {
    expect(pair({}, { venue: null })).toBe(1);
    expect(pair({}, { venue: null, title: "Planted Concert Night at noon" })).toBe(2);
  });
});

describe("one source", () => {
  test("two rows are joined only when title, start and place are identical", () => {
    const k = (over: Partial<Row>) => row({ title: "Planted Workshop", venue: "Huset", ...over });
    expect(sources([k({}), k({})])).toEqual([["kultunaut", "kultunaut"]]);
    expect(sources([k({}), k({ title: "Planted Workshop in clay" })])).toHaveLength(2);
    expect(sources([k({}), k({ time: "19:15" })])).toHaveLength(2);
    expect(sources([k({}), k({ venue: "Huset, 2. sal" })])).toHaveLength(2);
  });

  test("a group takes one showing of a source; the other stays its own event", () => {
    expect(sources([row({ source: "billetto", title: "Planted Workshop", venue: "Huset" }), row({ title: "Planted Workshop", venue: "Huset" }), row({ title: "Planted Workshop", venue: "Huset", time: "19:20" })])).toEqual([["billetto", "kultunaut"], ["kultunaut"]]);
  });
});

test("every row must match the lead: no chaining from one row to the next", () => {
  const r = (source: Row["source"], time: string) => row({ source, title: "Planted Show", venue: "Huset", time });
  expect(sources([r("billetto", "19:00"), r("kulturkbh", "19:25"), r("kultunaut", "19:50")])).toEqual([["billetto", "kulturkbh"], ["kultunaut"]]);
});
