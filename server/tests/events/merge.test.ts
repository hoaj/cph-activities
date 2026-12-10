import { describe, expect, test } from "bun:test";
import { toEvents, type Row } from "../../src/events";
import { likeness, metres } from "../../src/events/merge";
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
    ["Kreativt fællesskab for familier med børn (1-6 år)", "Kreativt fællesskab for familier med børn (7-12 år)", false],
    ["Workshop for børn 3-6 år", "Teater for børn 3-6 år", false],
    ["Jazz på Huset", "Rock på Huset", false],
    ["Duo", "Duo & venner", false],
    ["18 Nov: Find Your Voice on LinkedIn", "Find Your Voice on LinkedIn: a course", true],
    ["🎄", "🎅", false],
    // a country code after a name is no part of it (#133)
    ["ROYA", "Roya (dk)", true],
    ["Guzo (DK)", "GUZO", true],
    ["Kontravoid (US) + Spike Hellis (US)", "Kontravoid + Spike Hellis", true],
    ["Roya (dk)", "Rosa (dk)", false],
    ["Omvisning (EN)", "Omvisning (DA)", false],
    ["Hamlet (EN)", "Hamlet (EN)", true],
    // a compound written apart (#187)
    ["Den Forrykte Julefreds Koncert 2026", "Den Forrykte Julefredskoncert - 2026 !", true],
  ])("%s / %s", (a, b, same) => {
    expect(likeness(a, b) > 0).toBe(same);
    expect(likeness(b, a) > 0).toBe(same);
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

  test("a row without a time joins the showing whose title writes a word apart (#187)", () => {
    const events = toEvents([
      row({ source: "facebook", title: "Den Forrykte Julefredskoncert - 2026 !", venue: "Musik Loppen", time: "19:00" }),
      row({ title: "Den Forrykte Julefreds Koncert 2026", venue: "Musikloppen", time: null }),
    ], DAY);
    expect(events.map((e) => [e.start, e.rows.length])).toEqual([[`${DAY}T19:00`, 2]]);
  });

  test("two rows without a time join only on the same title or one containing the other", () => {
    const n = (source: Row["source"], title: string) => row({ source, title, venue: "Huset", time: null });
    expect(sources([n("kulturkbh", "Planted Show"), n("absalon", "Planted Show: the concert")])).toHaveLength(1);
    expect(sources([n("kulturkbh", "Nordisk Lys filmfestival"), n("absalon", "Drømme Nordisk lys")])).toHaveLength(2);
  });

  test("which source lists the second showing does not matter to a row without a time", () => {
    const r = (source: Row["source"], time: string | null) => row({ source, title: "Planted Show", venue: "Huset", time });
    expect(sources([r("kulturkbh", null), r("kultunaut", "19:00"), r("brugbyen", "21:00")])).toHaveLength(3);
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
    ["Terminal13", "Terminal 13", 1],
    ["Bartof Café", "Bartof Cafe", 1],
    ["Charlie Scott's", "Charlie Scotts", 1],
    ["Kulturhuset Islands Brygge", "kulturhuset islands brygge", 1],
    ["Kulturhuset Islands Brygge", "Islands Brygge Bibliotek", 2],
    ["Spillestedet Stengade", "Stengade", 1],
    ["Osramhuset, Store Sal", "Pilegården, Store Sal", 2],
    ["Vor Frue Kirke, København", "Sankt Pauls Kirke, København", 2],
    ["Medborgerhuset, Nørrebro", "Nørrebro Bibliotek", 2],
    ["Huset, 1. sal", "Byens Palæ, Cafeen på 1. sal", 2],
    ["Biblioteket Rentemestervej", "Kulturstationen Vanløse, Biblioteket", 2],
    ["Vesterbro, Stampesgade 1", "Vesterbro Bibliotek og Kulturhus", 2],
    ["Kulturanstalten - Vesterbro Bibliotek", "Vesterbro Bibliotek og Kulturhus", 1],
    ["BIBLIOTEKET", "Biblioteket", 1],
    ["Værkstedet 3. sal", "Støberiet, værkstedet 3. sal", 2],
    ["Tivoli - Koncertsalen", "Tivoli - Glassalen", 2],
    ["Det Kongelige Teater - Gamle Scene", "Det Kongelige Teater - Skuespilhuset", 2],
    ["Republique, Store Scene", "Store Scene", 2],
    ["København", "Huset", 2],
  ])("%s / %s", (a, b, events) => {
    expect(pair({ venue: a }, { venue: b })).toBe(events);
  });

  test("the same street address agrees, when neither the names nor the points do", () => {
    const tivoli = { address: "Vesterbrogade 3, København V", venue: "Tivoli - Koncertsalen", point: { lat: 55.6731, lng: 12.5711 } };
    const other = { venue: "Koncerthuset", point: { lat: 55.6765, lng: 12.5711 } };
    expect(pair(tivoli, { ...other, address: "Vesterbrogade 3, 1630" })).toBe(1);
    expect(pair(tivoli, { ...other, page: { address: "Vesterbrogade 3, København V" } })).toBe(1);
    expect(pair(tivoli, { ...other, address: "Vesterbrogade 33, København V" })).toBe(2);
    expect(pair(tivoli, other)).toBe(2);
    // points that far apart are of two houses, whatever the text says
    expect(pair(tivoli, { ...other, point: { lat: 55.69, lng: 12.5711 }, address: "Vesterbrogade 3, 1630" })).toBe(2);
    // a room is no house
    const room = { address: "Værkstedet 3. sal, København" };
    expect(pair({ ...room, source: "kulturkbh", venue: "Alfa Bibliotek", point: { lat: 55.68, lng: 12.57 } }, { ...room, venue: "Beta Bibliotek", point: { lat: 55.69, lng: 12.5 } })).toBe(2);
  });
  test("points within 300 m agree when the names do not", () => {
    const at = (m: number) => ({ lat: 55.68 + m / 111_195, lng: 12.57 });
    expect(metres(at(0), at(300))).toBeCloseTo(300, 0);
    expect(pair({ venue: "Svenska Kyrkan", point: at(0) }, { venue: "Gustafskyrkan", point: at(299) })).toBe(1);
    expect(pair({ venue: "Svenska Kyrkan", point: at(0) }, { venue: "Gustafskyrkan", point: at(301) })).toBe(2);
    expect(pair({ venue: "Svenska Kyrkan", point: at(0) }, { venue: "Gustafskyrkan" })).toBe(2);
  });

  test("without a place the titles must be identical", () => {
    expect(pair({}, { venue: null })).toBe(1);
    expect(pair({}, { venue: null, title: "Planted Concert Night at noon" })).toBe(2);
  });
});

test("VEGA's own concert and KultuNaut's of the same name with a country code are one event (#133)", () => {
  const vega = row({ source: "vega", title: "ROYA", time: "20:00", venue: "Store VEGA", address: "Enghavevej 40, 1674 København V" });
  const kultunaut = row({ source: "kultunaut", title: "Roya (dk)", time: "20:00", venue: "VEGA" });
  expect(sources([kultunaut, vega])).toEqual([["vega", "kultunaut"]]);
});

test("a lead without a place takes its place from the first row that has one: it does not bridge two", () => {
  const m = (source: Row["source"], venue: string | null) => row({ source, title: "Morgensang", venue });
  expect(sources([m("kulturkbh", null), m("kultunaut", "Brønshøj Kirke"), m("brugbyen", "Sundby Kirke")])).toEqual([["kulturkbh", "kultunaut"], ["brugbyen"]]);
});

describe("rows that could go either way", () => {
  const A = "Kreativt fællesskab (1-6 år)";
  const B = "Kreativt fællesskab (7-12 år)";
  const both = (source: Row["source"], ids: [string, string]) => [row({ id: ids[0], source, title: A, venue: "Huset" }), row({ id: ids[1], source, title: B, venue: "Huset" })];
  test("the likest title decides, not the id", () => {
    for (const ids of [["1", "2"], ["2", "1"]] as [string, string][]) {
      const events = toEvents([...both("billetto", ["1", "2"]), ...both("kultunaut", ids)], DAY);
      expect(events.map((e) => e.rows.map((r) => r.title))).toEqual([[A, A], [B, B]]);
    }
  });
  test("the same title before one that contains it", () => {
    const r = (source: Row["source"], id: string, title: string) => row({ source, id, title, venue: "Huset" });
    for (const [x, y] of [["1", "2"], ["2", "1"]] as const) {
      const events = toEvents([r("billetto", "1", "Rundvisning"), r("billetto", "2", "Rundvisning på engelsk"), r("kultunaut", x, "Rundvisning"), r("kultunaut", y, "Rundvisning på engelsk")], DAY);
      expect(events.map((e) => e.rows.map((r) => r.title))).toEqual([["Rundvisning", "Rundvisning"], ["Rundvisning på engelsk", "Rundvisning på engelsk"]]);
    }
  });
  test("a lone row joins the title most like it", () => {
    for (const title of ["Rundvisning på engelsk", "Rundvisning på engelsk for voksne"]) {
      const events = toEvents([row({ source: "billetto", title: "Rundvisning", venue: "Huset" }), row({ source: "billetto", title: "Rundvisning på engelsk", venue: "Huset" }), row({ title, venue: "Huset" })], DAY);
      expect(events.map((e) => [e.title, e.rows.length])).toEqual([["Rundvisning", 1], ["Rundvisning på engelsk", 2]]);
    }
  });
  test("a cancelled row removes its own event, not its neighbour", () => {
    const events = toEvents([row({ source: "billetto", title: A, venue: "Huset" }), row({ title: `AFLYST: ${B}`, venue: "Huset" })], DAY);
    expect(events.map((e) => e.title)).toEqual([A]);
  });
});

describe("one source", () => {
  test("two rows are joined only when title, start and place are identical", () => {
    const k = (over: Partial<Row>) => row({ title: "Planted Workshop", venue: "Huset", ...over });
    expect(sources([k({}), k({})])).toEqual([["kultunaut", "kultunaut"]]);
    expect(sources([k({ title: "Skriveworkshop: Slægt" }), k({ title: "Skriveworkshop - Slægt" })])).toEqual([["kultunaut", "kultunaut"]]);
    expect(sources([k({}), k({ title: "Planted Workshop in clay" })])).toHaveLength(2);
    expect(sources([k({}), k({ time: "19:15" })])).toHaveLength(2);
    expect(sources([k({}), k({ venue: "Huset, 2. sal" })])).toHaveLength(2);
    expect(sources([k({ venue: null, address: "A-vej 1" }), k({ venue: null, address: "B-vej 9" })])).toHaveLength(2);
    expect(sources([k({ title: "🎄" }), k({ title: "🎅" })])).toHaveLength(2);
    expect(sources([k({ title: "Hamlet (EN)" }), k({ title: "Hamlet (DA)" })])).toHaveLength(2);
  });

  test("a group takes one showing of a source; the other stays its own event", () => {
    expect(sources([row({ source: "billetto", title: "Planted Workshop", venue: "Huset" }), row({ title: "Planted Workshop", venue: "Huset" }), row({ title: "Planted Workshop", venue: "Huset", time: "19:20" })])).toEqual([["billetto", "kultunaut"], ["kultunaut"]]);
  });
});

test("every row must match the lead: no chaining from one row to the next", () => {
  const r = (source: Row["source"], time: string) => row({ source, title: "Planted Show", venue: "Huset", time });
  expect(sources([r("billetto", "19:00"), r("kulturkbh", "19:25"), r("kultunaut", "19:50")])).toEqual([["billetto", "kulturkbh"], ["kultunaut"]]);
  const t = (source: Row["source"], title: string, venue = "Huset") => row({ source, title, venue });
  expect(sources([t("billetto", "Planted Show"), t("kulturkbh", "Planted Show Winter Edition"), t("kultunaut", "Winter Edition")])).toEqual([["billetto", "kulturkbh"], ["kultunaut"]]);
  expect(sources([t("billetto", "Planted Show", "Gamle Scene"), t("kulturkbh", "Planted Show", "Det Kongelige Teater - Gamle Scene"), t("kultunaut", "Planted Show", "Det Kongelige Teater")])).toEqual([["billetto", "kulturkbh"], ["kultunaut"]]);
});
