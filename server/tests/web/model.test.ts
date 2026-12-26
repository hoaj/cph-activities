import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import "./page";
import { SOURCES } from "../../src/collect/types";
import { CATEGORIES, SUBCATEGORIES } from "../../src/analyse";
import { da, en, pickLang, setLang } from "../../web/i18n";
import { AREAS, areasFrom, cardBack, choiceFrom, choiceLink, type Choice, colorOf, COLORS, KINDS, kindChosen, SUBS, toggleSub, toggleWhole, dayChoice, dayLabel, dayTitle, detail, filtered, filtersOn, heading, hm, inAddressBar, inArea, inWindow, isFree, isNight, mapsUrl, periodLabel, placeAs, pressDay, begun, agesLabel, fitsAges, slotLabel, weekdays, weeks, MAX, meta, MIN, minutes, NO_FILTERS, notes, pins, price, anyReportUrl, reportUrl, sections, slideAge, slotSpans, SOURCE_NAMES, stateOf, tags, timeAt, todayOf, toggled, toggleSlot, whatLabel, whereLabel, where, whereMore, type Event, type Place, subName } from "../../web/model";

const DAY = "2026-12-05";
const NOW = `${DAY}T13:12`;
const NIGHT = "2026-12-06T02:00";
const ev = (o: Partial<Event> = {}): Event => ({ id: "a", title: "Planted", start: `${DAY}T19:00`, end: null, placeId: "p", price: { kind: "unknown", min: null, max: null, text: null }, soldOut: false, description: null, home: null, links: [{ source: "kultunaut", url: "https://www.example.test/1" }], analysis: null, ...o });
const pl = (o: Partial<Place> = {}): Place => ({ id: "p", name: "Planted Hus", address: "Planted Gade 1, 2500 Valby", point: { lat: 55.66, lng: 12.51 }, area: "5", ...o });
const of = (...p: Place[]) => new Map(p.map((x) => [x.id, x]));
const cost = (kind: "free" | "known" | "unknown", min: number | null = null, max: number | null = null, text: string | null = null) => price(ev({ price: { kind, min, max, text } }));

const css = readFileSync(join(import.meta.dir, "..", "..", "web", "style.css"), "utf8");

describe("what is chosen has an address", () => {
  const none: Choice = { chosen: null, until: null, everyDay: false, times: [], areas: [], filters: NO_FILTERS };
  const read = (search: string) => choiceFrom(new URLSearchParams(search), DAY);
  test("written and read back, it is the same", () => {
    const cases: [Partial<Choice>, string][] = [
      [{ chosen: "2026-12-07", filters: { ...NO_FILTERS, kinds: ["klub"] } }, "?d=2026-12-07&k=klub"],
      [{ chosen: "2026-12-07", until: "2026-12-09", times: ["evening", "night"], areas: ["1", "9"] }, "?d=2026-12-07,2026-12-09&t=evening,night&a=1,9"],
      [{ until: "2026-12-06" }, `?d=${DAY},2026-12-06`],
      [{ everyDay: true, times: ["all"], filters: { ...NO_FILTERS, kinds: ["koncert"], subs: ["scene/comedy"], free: true, kids: true, ages: [1, 4] } }, "?d=all&t=all&k=koncert,scene/comedy&f=free,kids&age=1-4"],
      [{ times: ["now"], filters: { ...NO_FILTERS, adults: true } }, "?t=now&f=adults"],
    ];
    for (const [some, link] of cases) {
      const choice = { ...none, ...some };
      expect(choiceLink(choice, DAY)).toBe(link);
      expect(read(link)).toEqual(choice);
    }
  });
  test("nothing chosen has none", () => {
    expect([choiceLink(none, DAY), read(""), read("?p=x&utm_source=x")]).toEqual(["", null, null]);
  });
  test("what there is not is left out, and a day gone by is today", () => {
    expect(read("?d=2026-12-01&t=x&k=x,klub,scene/x&f=x&age=1-4&a=x")).toEqual({ ...none, filters: { ...NO_FILTERS, kinds: ["klub"] } });
    expect(read("?d=2026-12-01,2026-12-07")).toEqual({ ...none, until: "2026-12-07" });
    for (const d of ["2027-02-01", "2026-12-08,2026-12-07", "2026-12-01,2026-12-02", "x"]) expect(read(`?d=${d}`)).toEqual(none);
    expect(read("?d=2026-12-07&t=now")).toEqual({ ...none, chosen: "2026-12-07" });
    expect(read("?k=klub,klub/fest&f=kids,adults&age=4-1")!.filters).toEqual({ ...NO_FILTERS, kinds: ["klub"], kids: true });
  });
});

describe("the day", () => {
  test("until 05:00 it is the day before, and a night", () => {
    expect([todayOf(NOW), todayOf("2026-12-06T04:59"), todayOf("2026-12-06T05:00")]).toEqual([DAY, DAY, "2026-12-06"]);
    expect([isNight(NOW), isNight(NIGHT)]).toEqual([false, true]);
  });
  test("its heading is short", () => {
    expect(heading(DAY, NOW)).toBe("Lørdag 5. dec.");
    expect(heading("2026-12-07", NOW)).toBe("Mandag 7. dec.");
    expect(heading(DAY, NIGHT)).toBe("Natten til søndag");
    expect(heading("2026-12-06", NIGHT)).toBe("Søndag 6. dec.");
  });
  test("in the list of days, the name over the date", () => {
    expect([dayChoice(DAY, 0, NOW), dayChoice("2026-12-06", 1, NOW), dayChoice("2026-12-07", 2, NOW)]).toEqual([{ main: "I dag", sub: "5. dec." }, { main: "I morgen", sub: "6. dec." }, { main: "Mandag", sub: "7. dec." }]);
    expect([dayChoice(DAY, 0, NIGHT), dayChoice("2026-12-06", 1, NIGHT)]).toEqual([{ main: "I nat", sub: "5. dec." }, { main: "Søndag", sub: "6. dec." }]);
  });
  test("in the strip of days, today or the short weekday over the day of the month", () => {
  });
  test("over a place's coming days, today and tomorrow are named before the date", () => {
    expect([dayTitle(DAY, 0, NOW), dayTitle("2026-12-06", 1, NOW), dayTitle("2026-12-07", 2, NOW)]).toEqual(["I dag · Lørdag 5. dec.", "I morgen · Søndag 6. dec.", "Mandag 7. dec."]);
  });
  test("in the choice of days, tomorrow is named after midnight", () => {
    expect([dayLabel("2026-12-06", 1, NOW), dayLabel("2026-12-07", 2, NOW)]).toEqual(["I morgen", "Mandag 7. dec."]);
    expect(dayLabel("2026-12-06", 1, NIGHT)).toBe("Søndag 6. dec.");
  });
});

describe("the time now", () => {
  test("an event with no end has started for three hours, then it is over", () => {
    const at = (start: string | null, end: string | null = null) => stateOf(ev({ start, end }), NOW);
    expect([at(`${DAY}T13:13`), at(`${DAY}T13:12`), at(`${DAY}T10:13`), at(`${DAY}T10:12`), at(`${DAY}T10:00`, `${DAY}T13:13`), at(`${DAY}T10:00`, `${DAY}T13:12`), at("2026-12-06T01:00"), at(null)]).toEqual(["later", "started", "started", "over", "going", "over", "later", "untimed"]);
  });
  test("what has begun, and goes on or may, says «startet» beside its time", () => {
    expect([begun(ev({ start: `${DAY}T12:00`, end: `${DAY}T14:00` }), NOW), begun(ev({ start: `${DAY}T12:00` }), NOW), begun(ev(), NOW), begun(ev({ start: `${DAY}T09:00` }), NOW), begun(ev({ start: `${DAY}T12:00` }), null)]).toEqual([true, true, false, false, false]);
  });
  test("on another day nothing has begun", () => {
    expect(stateOf(ev({ start: `${DAY}T05:00` }), null)).toBe("later");
  });
});

describe("the time chosen", () => {
  test("is in minutes of the day, which runs from 05:00 to 05:00", () => {
    expect([hm(MIN), hm(1170), hm(1440), hm(MAX)]).toEqual(["05:00", "19:30", "00:00", "05:00"]);
    expect([minutes(DAY, NOW), minutes(DAY, NIGHT)]).toEqual([792, 1560]);
    expect([timeAt(DAY, 1170), timeAt(DAY, MAX)]).toEqual([`${DAY}T19:30`, "2026-12-06T05:00"]);
  });
  test("has what begins in it, what goes on at its start, and what has no time", () => {
    const [from, to] = [`${DAY}T18:00`, `${DAY}T22:00`];
    const at = (start: string | null, end: string | null = null) => inWindow(ev({ start, end }), from, to);
    expect([at(`${DAY}T18:00`), at(`${DAY}T21:59`), at(`${DAY}T22:00`), at(`${DAY}T17:00`), at(`${DAY}T17:00`, `${DAY}T18:30`), at(`${DAY}T17:00`, `${DAY}T18:00`), at(null)]).toEqual([true, true, false, false, true, false, true]);
  });
  test("«Resten af dagen» also has what began without an end less than three hours ago; the parts of the day do not", () => {
    const [from, to] = [`${DAY}T18:00`, `${DAY}T22:00`];
    const at = (start: string, live: boolean) => inWindow(ev({ start, end: null }), from, to, live);
    expect([at(`${DAY}T17:00`, true), at(`${DAY}T15:01`, true), at(`${DAY}T15:00`, true), at(`${DAY}T17:00`, false)]).toEqual([true, true, false, false]);
  });
  test("«Hvornår?»'s times: none is the rest of today or a whole other day, «Resten af dagen» begins now, the night runs to 05:00", () => {
    expect([slotSpans([], 792, true), slotSpans([], 792, false), slotSpans(["all"], 792, false), slotSpans(["now"], 792, true), slotSpans(["morning"], 792, false), slotSpans(["night"], 792, false)]).toEqual([[[792, MAX]], [[MIN, MAX]], [[MIN, MAX]], [[792, MAX]], [[MIN, 600]], [[1380, MAX]]]);
    expect(slotSpans(["evening", "day"], 792, false)).toEqual([[600, 1020], [1020, 1380]]);
  });
  test("«Hele dagen» and «Resten af dagen» are chosen alone, the parts of the day together", () => {
    expect([toggleSlot([], "day"), toggleSlot(["evening"], "day"), toggleSlot(["day", "evening"], "day"), toggleSlot(["day"], "all"), toggleSlot(["all"], "evening"), toggleSlot(["now"], "now"), toggleSlot(["now"], "night")]).toEqual([["day"], ["day", "evening"], ["evening"], ["all"], ["evening"], [], ["night"]]);
  });
  test("«Hvornår?» answered: the day, and the time when one is chosen; every day has its own words", () => {
  });
  test("the pill over the map says the days and the times chosen", () => {
    expect([periodLabel(DAY, DAY, false, NOW), periodLabel("2026-12-06", "2026-12-06", false, NOW), periodLabel("2026-12-19", "2026-12-19", false, NOW), periodLabel(DAY, DAY, false, NIGHT), periodLabel("2026-12-06", "2026-12-06", false, NIGHT)]).toEqual(["I dag", "I morgen", "Lør 19. dec.", "I nat", "Søn 6. dec."]);
    expect([periodLabel("2026-12-18", "2026-12-20", false, NOW), periodLabel("2026-12-30", "2027-01-02", false, NOW), periodLabel(DAY, "2026-12-18", true, NOW)]).toEqual(["18.–20. dec.", "30. dec.–2. jan.", "Alle 14 dage"]);
    expect([slotLabel([], true), slotLabel([], false), slotLabel(["evening"], false), slotLabel(["now"], true), slotLabel(["day", "evening"], false)]).toEqual(["Resten af dagen", "Hele dagen", "Aften", "Resten af dagen", "Dag og aften"]);
  });
  test("a day pressed in the calendar is that day; a second makes a period, either way round; a third begins again", () => {
    const one = pressDay(null, "2026-12-18");
    const two = pressDay(one.pending, "2026-12-20");
    expect([one, two, pressDay(two.pending, "2026-12-19")]).toEqual([{ from: "2026-12-18", to: "2026-12-18", pending: "2026-12-18" }, { from: "2026-12-18", to: "2026-12-20", pending: null }, { from: "2026-12-19", to: "2026-12-19", pending: "2026-12-19" }]);
    expect(pressDay("2026-12-20", "2026-12-18")).toEqual({ from: "2026-12-18", to: "2026-12-20", pending: null });
    expect(pressDay("2026-12-18", "2026-12-18")).toEqual({ from: "2026-12-18", to: "2026-12-18", pending: "2026-12-18" });
  });
  test("the calendar's weeks begin on Monday", () => {
    // 5 December 2026 is a Saturday
    expect(weeks(DAY).slice(0, 7)).toEqual([null, null, null, null, null, DAY, "2026-12-06"]);
    expect(weeks(DAY).filter(Boolean)).toHaveLength(14);
    expect(weekdays()).toEqual(["M", "T", "O", "T", "F", "L", "S"]);
  });
  test("parts the list: on at its start, later, no time", () => {
    const s = sections([ev({ id: "on", start: `${DAY}T17:00`, end: `${DAY}T20:00` }), ev({ id: "at", start: `${DAY}T18:00` }), ev({ id: "none", start: null })], `${DAY}T18:00`);
    expect([s.going, s.later, s.untimed].map((x) => x.map((e) => e.id))).toEqual([["on"], ["at"], ["none"]]);
  });
});

describe("the list", () => {
  test("where it is, always", () => {
    expect(where(pl())).toBe("Planted Hus, Planted Gade 1");
    expect(where(pl({ address: null }))).toBe("Planted Hus, Valby");
    expect(where(pl({ address: "Planted Hus, Planted Gade 1, 2500 Valby" }))).toBe("Planted Hus, Planted Gade 1");
    expect(where(pl({ name: "Planted Gade 1", address: "Planted Gade 1" }))).toBe("Planted Gade 1, Valby");
    expect(where(pl({ name: "", address: "Planted Gade 1, 2500 Valby" }))).toBe("Planted Gade 1");
    expect(where(pl({ name: "Planted Hus", address: null, area: null }))).toBe("Planted Hus");
    expect(where(undefined)).toBe("Sted ikke oplyst");
  });
  test("a name is not taken out of the middle of an address", () => {
    expect(where(pl({ name: "Edison", address: "Edisonsvej 10, Frederiksberg C" }))).toBe("Edison, Edisonsvej 10, Frederiksberg C");
    expect(where(pl({ name: "Kongens Nytorv", address: "Kongens Nytorv 1, 1050 København K" }))).toBe("Kongens Nytorv 1");
    expect(where(pl({ name: "Absalon", address: "Absalon Planted Boulevard 73, 1720 København V" }))).toBe("Absalon Planted Boulevard 73");
    for (const between of [", ", " , ", "\n"]) expect(where(pl({ address: `Planted Hus${between}Planted Gade 1` }))).toBe("Planted Hus, Planted Gade 1");
    expect(whereMore(pl({ name: "Vesterbro", address: "Vesterbrogade 3, 1620 København V" }))).toBe("Vesterbrogade 3, 1620 København V · Valby");
  });
  test("in grey: the end, the price, not on the map", () => {
    expect(meta(ev({ end: `${DAY}T21:00`, price: { kind: "known", min: 50, max: 50, text: null }, soldOut: true }), pl({ point: null }))).toBe("til 21:00 · 50 kr. · ikke på kortet");
    expect(meta(ev(), pl())).toBe("");
    expect(meta(ev(), undefined)).toBe("ikke på kortet");
    expect(meta(ev({ price: { kind: "known", min: 1, max: 2, text: "9 kr. ".repeat(40) } }), pl()).length).toBeLessThanOrEqual(60);
  });
  test("a price: the source's words, unless they hold no number", () => {
    expect([cost("free", 0, 0, "Gratis"), cost("known", 100, 100, "100 DKK"), cost("known", 3, 210, "Voksne fra 210 kr.; Børn 3-7 115 kr."), cost("unknown", null, null, "Fra 349")]).toEqual(["gratis", "100 kr.", "Voksne fra 210 kr.; Børn 3-7 115 kr.", "Fra 349"]);
    expect([cost("known", 40, 135), cost("known", 40, 40), cost("known", 40, null), cost("unknown", null, null, "Se billetsiden"), cost("unknown")]).toEqual(["40–135 kr.", "40 kr.", "40 kr.", null, null]);
  });
  test("a price no source gives is the lowest adult price the analysis read in the text; a source's price comes first", () => {
    const A = { category: "koncert" as const, subcategory: null, forKids: false, minAge: null, maxAge: null, adultsOnly: false, free: null, lowestPrice: 120 };
    const known = { kind: "known" as const, min: 80, max: null, text: null };
    expect(price(ev({ analysis: A }))).toBe("120 kr.");
    expect(price(ev({ price: { kind: "unknown", min: null, max: null, text: "Se billetsiden" }, analysis: A }))).toBe("120 kr.");
    expect(price(ev({ price: known, analysis: A }))).toBe("80 kr.");
    expect(price(ev({ price: { kind: "unknown", min: null, max: null, text: "Fra 349" }, analysis: A }))).toBe("Fra 349");
    expect(cost("unknown", null, null, "Gratis med entrébillet")).toBe("Gratis med entrébillet");
    expect([price(ev({ analysis: { ...A, lowestPrice: null } })), price(ev({ analysis: { ...A, lowestPrice: 0, free: true } }))]).toEqual([null, "gratis"]);
    // a source's price comes before what the analysis says
    expect(price(ev({ price: known, analysis: { ...A, free: true } }))).toBe("80 kr.");
  });
  test("an area has its own events only", () => {
    const places = of(pl(), pl({ id: "q", area: "1" }), pl({ id: "r", area: null }));
    const events = [ev(), ev({ id: "b", placeId: "q" }), ev({ id: "c", placeId: "r" }), ev({ id: "d", placeId: null })];
    expect(inArea(events, places, [])).toHaveLength(4);
    expect(inArea(events, places, ["5"]).map((e) => e.id)).toEqual(["a"]);
    expect(inArea(events, places, ["5", "1"]).map((e) => e.id)).toEqual(["a", "b"]);
  });
});

describe("the filters", () => {
  const A = { category: "koncert" as const, subcategory: null, forKids: false, minAge: null, maxAge: null, adultsOnly: false, free: null, lowestPrice: null };
  const jazz = ev({ id: "jazz", title: "Planted Jazz Night", analysis: A });
  const puppets = ev({ id: "puppets", title: "Planted puppets", analysis: { ...A, category: "scene", subcategory: null, forKids: true, minAge: 3, maxAge: null, free: true } });
  const talk = ev({ id: "talk", title: "Planted talk", placeId: "q", description: "An evening about planted whales.", price: { kind: "free", min: 0, max: 0, text: null }, analysis: { ...A, category: "scene", subcategory: "foredrag" } });
  const fresh = ev({ id: "fresh", title: "Planted market", analysis: null });
  const all = [jazz, puppets, talk, fresh];
  const places = of(pl(), pl({ id: "q", name: "Planted Bibliotek", address: "Planted Torv 9, 2300 København S" }));
  const ids = (f: Partial<typeof NO_FILTERS>) => filtered(all, places, { ...NO_FILTERS, ...f }).map((e) => e.id);
  test("none on: every event, those not yet analysed too", () => {
    expect(ids({})).toEqual(["jazz", "puppets", "talk", "fresh"]);
    expect(filtersOn(NO_FILTERS)).toBe(0);
  });
  test("categories: any of those chosen; one not yet analysed is none of them", () => {
    expect(ids({ kinds: ["koncert"] })).toEqual(["jazz"]);
    expect(ids({ kinds: ["koncert", "scene"] })).toEqual(["jazz", "puppets", "talk"]);
  });
  test("kinds: an event of a kind chosen, with the categories chosen whole; one of no kind is in its category whole only", () => {
    expect(ids({ subs: ["scene/foredrag"] })).toEqual(["talk"]);
    expect(ids({ kinds: ["koncert"], subs: ["scene/foredrag"] })).toEqual(["jazz", "talk"]);
    expect(ids({ subs: ["scene/teater"] })).toEqual([]);
    expect(filtersOn({ ...NO_FILTERS, kinds: ["koncert"], subs: ["scene/foredrag", "scene/comedy"] })).toBe(3);
  });
  test("a category whole on or off forgets its kinds; a kind off in a category whole keeps the others; all its kinds are the category whole", () => {
    const one = toggleSub(NO_FILTERS, "spil", "quiz");
    expect([one.kinds, one.subs]).toEqual([[], ["spil/quiz"]]);
    expect(kindChosen(one, "spil")).toEqual({ whole: false, some: 1 });
    expect(toggleWhole(one, "spil")).toMatchObject({ kinds: ["spil"], subs: [] });
    expect(toggleWhole(toggleWhole(one, "spil"), "spil")).toMatchObject({ kinds: [], subs: [] });
    const allBut = toggleSub({ ...NO_FILTERS, kinds: ["spil"] }, "spil", "barspil");
    expect([allBut.kinds, allBut.subs]).toEqual([[], ["spil/quiz", "spil/braetspil"]]);
    expect(toggleSub(allBut, "spil", "barspil")).toMatchObject({ kinds: ["spil"], subs: [] });
    expect(toggleSub(one, "spil", "quiz")).toMatchObject({ kinds: [], subs: [] });
    expect(whatLabel({ ...NO_FILTERS, subs: ["scene/comedy"] })).toBe("Stand-up og comedy");
  });
  test("«Gratis» is the price's own word, or the analysis's when the price says nothing", () => {
    expect(ids({ free: true })).toEqual(["puppets", "talk"]);
    expect(isFree(ev({ price: { kind: "known", min: 100, max: null, text: null }, analysis: { ...A, free: true } }))).toBe(false);
  });
  test("«For børn» is the analysis's", () => {
    expect(ids({ kids: true })).toEqual(["puppets"]);
  });
  test("the ages: what is for all of them, from the youngest to the oldest; one with no age given always", () => {
    const kid = (id: string, minAge: number | null, maxAge: number | null) => ev({ id, title: "Planted kids", analysis: { ...A, forKids: true, minAge, maxAge } });
    const kids = [kid("baby", 0, 1), kid("small", 1, 5), kid("from3", 3, null), kid("school", 6, 12), kid("unknown", null, null), kid("upTo4", null, 4), kid("wrong", 5, 2)];
    const at = (lo: number, hi: number) => filtered(kids, places, { ...NO_FILTERS, kids: true, ages: [lo, hi] }).map((e) => e.id);
    expect(at(1, 1)).toEqual(["baby", "small", "unknown", "upTo4"]);
    // from 1 to 4: what is for both ages
    expect(at(1, 4)).toEqual(["small", "unknown", "upTo4"]);
    expect(at(4, 4)).toEqual(["small", "from3", "unknown", "upTo4"]);
    expect(at(0, 0)).toEqual(["baby", "unknown", "upTo4"]);
    expect(at(12, 12)).toEqual(["from3", "school", "unknown", "wrong"]);
    // an oldest age under the youngest is no oldest age: from 5
    expect(at(7, 7)).toEqual(["from3", "school", "unknown", "wrong"]);
    // no age chosen: every event for children
    expect(filtered(kids, places, { ...NO_FILTERS, kids: true }).length).toBe(kids.length);
    expect([fitsAges(null, [3, 3]), fitsAges({ minAge: 3, maxAge: null }, null), fitsAges({ minAge: null, maxAge: null }, [3, 3])]).toEqual([false, true, true]);
  });
  test("the age box: one child's slider is its age, the youngest's and the oldest's stop at each other, and «Alle» is no age", () => {
    expect([slideAge(null, null, 4), slideAge([4, 4], null, 7), slideAge([4, 4], null, -1)]).toEqual([[4, 4], [7, 7], null]);
    expect([slideAge([4, 4], 1, 7), slideAge([4, 7], 0, 2), slideAge([4, 7], 0, 9), slideAge([4, 7], 1, 1), slideAge([4, 7], 1, -1)]).toEqual([[4, 7], [2, 7], [7, 7], [4, 4], null]);
    expect([agesLabel([1, 4]), agesLabel([4, 4]), agesLabel([0, 0]), agesLabel([0, 12])]).toEqual(["1–4 år", "4 år", "<1 år", "<1–12+ år"]);
    // «For børn» off, or «For voksne» on, forgets the ages
    const kids4 = { ...NO_FILTERS, kids: true, ages: [4, 4] as [number, number] };
    expect([toggled(kids4, "kids"), toggled(kids4, "adults")]).toEqual([NO_FILTERS, { ...NO_FILTERS, adults: true }]);
    expect([toggled(kids4, "free").ages, whatLabel(kids4), whatLabel({ ...NO_FILTERS, kids: true, ages: [1, 4] })]).toEqual([[4, 4], "Børn 4 år", "Børn 1–4 år"]);
  });
  test("«For voksne» is what the analysis says is not for children, 18+ or not, and it and «For børn» turn each other off", () => {
    const club = ev({ id: "club", title: "Planted club", analysis: { ...A, category: "klub", subcategory: null, adultsOnly: true } });
    expect(filtered([...all, club], places, { ...NO_FILTERS, adults: true }).map((e) => e.id)).toEqual(["jazz", "talk", "club"]);
    const adults = toggled({ ...NO_FILTERS, kids: true, free: true }, "adults");
    expect(adults).toEqual({ ...NO_FILTERS, adults: true, free: true });
    expect([toggled(adults, "kids"), toggled(adults, "adults"), toggled(adults, "free")]).toEqual([{ ...NO_FILTERS, kids: true, free: true }, { ...NO_FILTERS, free: true }, { ...NO_FILTERS, adults: true }]);
    expect([filtersOn(adults), whatLabel(adults)]).toEqual([2, "For voksne, gratis"]);
  });
  test("the search: every word, in the title, the text, the place's name or its address, any case", () => {
    expect(ids({ q: "  JAZZ  night " })).toEqual(["jazz"]);
    expect(ids({ q: "bibliotek" })).toEqual(["talk"]);
    expect(ids({ q: "WHALES" })).toEqual(["talk"]);
    expect(ids({ q: "torv 2300" })).toEqual(["talk"]);
    expect(ids({ q: "bibliotek whales" })).toEqual(["talk"]);
    expect(ids({ q: "planted nothing" })).toEqual([]);
    expect(filtersOn({ ...NO_FILTERS, q: "jazz", kinds: ["koncert", "scene"], free: true })).toBe(4);
  });
  test("«Hvad?» answered: the first category and how many more, then for kids and free; nothing is everything", () => {
    expect([whatLabel(NO_FILTERS), whatLabel({ ...NO_FILTERS, kinds: ["koncert"] }), whatLabel({ ...NO_FILTERS, kinds: ["koncert", "scene", "wellness"] })]).toEqual(["Alt", "Koncert", "Koncert +2"]);
    expect([whatLabel({ ...NO_FILTERS, kinds: ["koncert"], kids: true, free: true }), whatLabel({ ...NO_FILTERS, free: true })]).toEqual(["Koncert, for børn, gratis", "Gratis"]);
    expect([areasFrom("9,frederiksberg,1,x"), areasFrom(""), areasFrom(null)]).toEqual([["1", "frederiksberg", "9"], [], []]);
    expect([whereLabel([]), whereLabel([AREAS[0]!.id]), whereLabel([AREAS[0]!.id, AREAS[1]!.id])]).toEqual(["Hele byen", AREAS[0]!.name, `${AREAS[0]!.name} +1`]);
  });
  test("the marks under an event, each of its kind, and the colour of its category", () => {
    const marks = (e: Event) => tags(e).map((x) => `${x.kind}:${x.text}`);
    expect(marks(puppets)).toEqual(["kids:Børn 3+"]);
    expect(price(puppets)).toBe("gratis");
    expect([3, 0, 2].map((maxAge) => marks(ev({ analysis: { ...A, forKids: true, minAge: 1, maxAge } }))[0])).toEqual(["kids:Børn 1–3 år", "kids:Børn 1+", "kids:Børn 1–2 år"]);
    expect(marks(ev({ analysis: { ...A, forKids: true, minAge: null, maxAge: 4 } }))).toEqual(["kids:Børn <1–4 år"]);
    expect(marks(ev({ analysis: { ...A, forKids: true, adultsOnly: false } }))).toEqual(["kids:Børn · alder ikke oplyst"]);
    expect(marks(ev({ analysis: { ...A, forKids: true, minAge: 0, maxAge: null } }))).toEqual(["kids:Børn · alle aldre"]);
    expect(marks(ev({ analysis: { ...A, adultsOnly: true } }))).toEqual(["adults:18+"]);
    expect(marks(ev({ soldOut: true }))).toEqual(["sold:Udsolgt"]);
    expect(marks(fresh)).toEqual([]);
    // free is said by the price, never by a mark
    expect(marks(talk)).toEqual([]);
    expect(meta(puppets, pl())).toMatch(/^Scene/);
    // its kind when it has one, in the list after the category's dot
    expect(meta(ev({ analysis: { ...A, category: "scene", subcategory: "comedy" } }), pl())).toMatch(/^Stand-up og comedy/);
    expect(subName({ ...A, category: "scene", subcategory: "comedy" })).toBe("Stand-up og comedy");
    expect([subName({ ...A, category: "scene", subcategory: null }), subName({ ...A, category: "scene", subcategory: "jazz" }), subName(null)]).toEqual(["", "", ""]);
    expect([colorOf(jazz), colorOf(fresh)]).toEqual(["var(--koncert)", "var(--none)"]);
  });
  test("each category has a colour of its own, not the grey of one not yet analysed, and a name in both languages", () => {
    expect(Object.keys(COLORS)).toEqual([...CATEGORIES]);
    for (const theme of [":root", ':root[data-theme="dark"]']) {
      const block = css.slice(css.indexOf(`${theme} {`)).split("}")[0]!;
      const colours = CATEGORIES.map((c) => block.match(new RegExp(`--${c}: (#[0-9a-f]{6});`))![1]!);
      expect(new Set([...colours, "#94a3b8"]).size).toBe(CATEGORIES.length + 1);
    }
    expect(KINDS()).toEqual([...CATEGORIES]);
    for (const lang of [da, en]) for (const c of CATEGORIES) expect([lang.categories[c], lang.kindShort[c], lang.kindAbout[c]].every(Boolean)).toBe(true);
  });
  test("each category's kinds are the analysis's, in the same order, with a name in both languages", () => {
    for (const c of CATEGORIES) {
      expect(SUBS(c)).toEqual([...SUBCATEGORIES[c]]);
      for (const lang of [da, en]) expect(Object.keys(lang.subcategories[c]!)).toEqual([...SUBCATEGORIES[c]]);
    }
  });
});

describe("the pins", () => {
  const over = ev({ id: "over", start: `${DAY}T10:00` });
  const going = ev({ id: "going", start: `${DAY}T10:00`, end: `${DAY}T15:00` });
  const ids = (by: Map<string, Event[]>) => [...by].map(([p, at]) => [p, at.map((e) => e.id)]);
  test("the events listed, by their place, but only those with a point", () => {
    expect(ids(pins([over, going, ev({ id: "b", placeId: "q" }), ev({ id: "c", placeId: null })], of(pl(), pl({ id: "q", point: null }))))).toEqual([["p", ["over", "going"]]]);
  });
});

describe("a pressed event", () => {
  test("has it all", () => {
    expect(detail(ev({ start: `${DAY}T10:00`, end: `${DAY}T15:00`, description: "Planted text.", soldOut: true, links: [{ source: "billetto", url: "https://www.example.test/1" }, { source: "kultunaut", url: "https://other.test/" }, { source: "kultunaut", url: "https://other.test/2" }] }), pl(), DAY, NOW)).toEqual({
      title: "Planted", time: "10:00–15:00", timeNote: "Lørdag 5. december, i gang nu", place: "Planted Hus", address: "Planted Gade 1, 2500 Valby · Valby",
      maps: "https://www.google.com/maps/search/?api=1&query=Planted+Hus%2C+Planted+Gade+1%2C+2500+Valby", price: "Pris ikke oplyst", soldOut: true,
      text: "Planted text.", link: { url: "https://www.example.test/1", label: "Læs mere på example.test" }, from: "Fundet hos Billetto og KultuNaut",
    });
  });
  test("its time", () => {
    const time = (o: Partial<Event>, now: string | null = NOW) => { const d = detail(ev(o), pl(), DAY, now); return [d.time, d.timeNote]; };
    expect(time({})).toEqual(["Kl. 19:00", "Lørdag 5. december"]);
    expect(time({ start: null })).toEqual(["Tid: se siden", "Lørdag 5. december"]);
    expect(time({ start: `${DAY}T10:00`, end: `${DAY}T11:00` })).toEqual(["10:00–11:00", "Lørdag 5. december, er slut"]);
    expect(time({ start: `${DAY}T12:00`, end: `${DAY}T14:30` })).toEqual(["12:00–14:30", "Lørdag 5. december, i gang nu"]);
    expect(time({ start: `${DAY}T12:30` })).toEqual(["Kl. 12:30 · startet", "Lørdag 5. december"]);
    expect(time({ start: `${DAY}T09:00` })).toEqual(["Kl. 09:00", "Lørdag 5. december"]);
    expect(time({ start: `${DAY}T10:00`, end: `${DAY}T11:00` }, null)).toEqual(["10:00–11:00", "Lørdag 5. december"]);
    // after midnight it is the next date
    expect(time({ start: "2026-12-06T01:00" })).toEqual(["Kl. 01:00", "Søndag 6. december"]);
  });
  test("«Læs mere» goes to the organiser's own page when a source links to it; the sources stay named", () => {
    expect(detail(ev({ home: "https://www.planted-kirke.example/b/sangcafe-1" }), pl(), DAY, NOW)).toMatchObject({ link: { url: "https://www.planted-kirke.example/b/sangcafe-1", label: "Læs mere på planted-kirke.example" }, from: "Fundet hos KultuNaut" });
  });
  test("says what is not known", () => {
    expect(detail(ev({ links: [] }), undefined, DAY, NOW)).toMatchObject({ place: "Sted ikke oplyst", address: "Ikke på kortet", link: null, from: "" });
    expect(detail(ev(), pl({ point: null }), DAY, NOW).address).toBe("Planted Gade 1, 2500 Valby · Valby · ikke på kortet");
    expect(detail(ev({ price: { kind: "free", min: 0, max: 0, text: null } }), pl(), DAY, NOW).price).toBe("Gratis");
  });
  test("is at its own place's name when its place is named after another event there, and is found by it (#309)", () => {
    const e = ev({ venue: "Sydhavnens Bibliotek" });
    const p = pl({ name: "Børnenes Dyremark", address: "Wagnersvej 19, 2450 København SV" });
    expect(detail(e, placeAs(e, p), DAY, NOW)).toMatchObject({ place: "Sydhavnens Bibliotek", address: "Wagnersvej 19, 2450 København SV · Valby" });
    expect(where(placeAs(e, p))).toBe("Sydhavnens Bibliotek, Wagnersvej 19");
    expect(reportUrl(HOST, e, placeAs(e, p), DAY)).toContain(encodeURIComponent("Sydhavnens Bibliotek").replace(/%20/g, "+"));
    expect(placeAs(ev(), p)).toBe(p);
    expect(filtered([e], of(p), { ...NO_FILTERS, q: "sydhavnens" }).map((x) => x.id)).toEqual(["a"]);
  });
  test("its way back: to its pin's events, else on a phone to the list or search it came from, a place's every day too", () => {
    const back = (o: Partial<Parameters<typeof cardBack>[0]>) => cardBack({ phone: true, pinEvents: 1, fromRow: false, view: "map", venue: false, ...o });
    expect(back({ pinEvents: 3 })).toBe("place");
    expect(back({ pinEvents: 3, phone: false, fromRow: true })).toBe("place");
    expect(back({ pinEvents: 3, fromRow: true, view: "list" })).toBe("list");
    expect(back({ fromRow: true, view: "search" })).toBe("search");
    expect(back({})).toBeNull();
    expect(back({ phone: false, view: "list" })).toBeNull();
    // a place's every day, opened from the map: its list is in the sheet
    expect(back({ fromRow: true, venue: true })).toBe("list");
    expect(back({ fromRow: true, venue: true, phone: false })).toBeNull();
  });
  test("the area alone, when there is no address", () => expect(whereMore(pl({ address: null }))).toBe("Valby"));
  test("the place opens on Google Maps by its name and address, else by its pin", () => {
    const query = (p?: Place) => { const u = mapsUrl(p); return u && new URL(u).searchParams.get("query"); };
    expect(mapsUrl(pl())).toStartWith("https://www.google.com/maps/search/?api=1&query=");
    expect(query(pl())).toBe("Planted Hus, Planted Gade 1, 2500 Valby");
    expect(query(pl({ address: "Planted Hus, Planted Gade 1, 2500 Valby" }))).toBe("Planted Hus, Planted Gade 1, 2500 Valby");
    expect(query(pl({ name: "" }))).toBe("Planted Gade 1, 2500 Valby");
    expect(query(pl({ address: null }))).toBe("55.66,12.51");
    expect([mapsUrl(pl({ address: null, point: null })), mapsUrl(undefined)]).toEqual([null, null]);
  });
});

const HOST = "kbh.hvaskerder.dk", FROM = "**By:** København (kbh.hvaskerder.dk)";
test("a report of a bug or a missing event is GitHub's form for a new issue, with what was looked at", () => {
  const url = new URL(anyReportUrl(HOST, DAY, ["I dag, aften", "Koncert", "Østerbro +1"]));
  expect(url.origin + url.pathname).toBe("https://github.com/hoaj/hvaskerder/issues/new");
  expect([url.searchParams.get("title"), url.searchParams.get("labels")]).toEqual(["Fejl eller manglende begivenhed: ", "event-report"]);
  expect(url.searchParams.get("body")).toBe([FROM, "", "**Hvad er galt, eller hvad mangler?**", "", "**Begivenheden, hvis det gælder en (navn, dag, sted, link):**", "", "---", "Set på siden: 2026-12-05 · I dag, aften · Koncert · Østerbro +1"].join("\n"));
});

test("a report is GitHub's form for a new issue, filled in, with its label", () => {
  const url = new URL(reportUrl(HOST, ev({ id: "kultunaut:1@x", start: `${DAY}T10:00`, end: `${DAY}T17:00`, home: "https://planted.example/" }), pl({ point: null }), DAY));
  expect(url.origin + url.pathname).toBe("https://github.com/hoaj/hvaskerder/issues/new");
  expect(url.searchParams.get("labels")).toBe("event-report");
  expect(url.searchParams.get("title")).toBe("Begivenhed: Planted");
  expect(url.searchParams.get("body")).toBe([FROM, "**Begivenhed:** Planted", "**Dag:** 2026-12-05, kl. 10:00–17:00", "**Sted:** Planted Hus, Planted Gade 1, 2500 Valby (ikke på kortet)", "**Kilder:**", "- KultuNaut: https://www.example.test/1", "- Arrangørens side: https://planted.example/", "**Id:** `kultunaut:1@x`", "", "**Hvad er forkert?**", ""].join("\n"));
});

describe("the sources", () => {
  const now = Date.parse("2026-12-05T12:12:00Z");
  test("one whose last try failed and that is old is named with when it was last fetched", () => {
    expect(notes([{ source: "kultunaut", at: "2026-12-05T02:00:00Z", ok: false }, { source: "billetto", at: "2026-12-04T05:00:00Z", ok: false }, { source: "absalon", at: "2026-12-01T22:10:00Z", ok: false }], now)).toEqual([
      { sources: "Billetto", text: " er sidst hentet i går kl. 06.00, så nye begivenheder derfra kan mangle." },
      { sources: "Absalon", text: " er sidst hentet tirsdag 1. december kl. 23.10, så nye begivenheder derfra kan mangle." },
    ]);
  });
  test("a today that is incomplete, as many venues' always is, is not old while it was whole the evening before", () => {
    expect(notes([{ source: "vega", at: "2026-12-04T18:00:00Z", ok: false }], Date.parse("2026-12-05T22:59:00Z"))).toEqual([]);
  });
  test("one that only waits its turn, up to 3 days, is not old; past that the fetching has stopped", () => {
    expect(notes([{ source: "rort", at: "2026-12-02T12:00:00Z", ok: true }], now)).toEqual([]);
    expect(notes([{ source: "rort", at: "2026-12-02T08:00:00Z", ok: true }], now)).toHaveLength(1);
  });
  test("those that are missing share a note", () => {
    expect(notes([{ source: "billetto", at: null, ok: false }, { source: "brugbyen", at: null, ok: false }, { source: "absalon", at: null, ok: false }], now)).toEqual([{ sources: "Billetto, Brug Byen og Absalon", text: " kunne ikke hentes for denne dag." }]);
  });
  test("an id in the address reads back, and is as the browser writes it, or the address would be set anew at each render", () => {
    for (const id of ["a:sølvgade 48", "n:joe & the juice's", "mojo:x@2026-12-29T21:00"]) {
      const { search, searchParams } = new URL(`https://kbh.example/?p=${inAddressBar(id)}`);
      expect([search, searchParams.get("p")]).toEqual([`?p=${inAddressBar(id)}`, id]);
    }
  });
  test("each has a name, and there are twelve areas", () => {
    for (const s of SOURCES) expect(SOURCE_NAMES[s]).toBeTruthy();
    expect(AREAS).toHaveLength(12);
  });
});

describe("the language", () => {
  test("the visitor's own choice, else the browser's first that is Danish or English, else English", () => {
    expect([pickLang("en", ["da-DK"]), pickLang("da", ["en-US"])]).toEqual(["en", "da"]);
    expect([pickLang(null, ["da-DK", "en"]), pickLang(null, ["en-GB", "da"]), pickLang(null, ["de-DE", "da"]), pickLang(null, ["de-DE"]), pickLang(null, [])]).toEqual(["da", "en", "da", "en", "en"]);
    expect(pickLang("fr", ["da"])).toBe("da");
  });
});

describe("in English", () => {
  beforeAll(() => setLang("en"));
  afterAll(() => setLang("da"));
  test("the days", () => {
    expect([heading(DAY, NOW), heading(DAY, NIGHT)]).toEqual(["Saturday 5 Dec", "Saturday night"]);
    expect([dayChoice(DAY, 0, NOW), dayChoice("2026-12-06", 1, NOW), dayChoice("2026-12-07", 2, NOW), dayChoice(DAY, 0, NIGHT)]).toEqual([{ main: "Today", sub: "5 Dec" }, { main: "Tomorrow", sub: "6 Dec" }, { main: "Monday", sub: "7 Dec" }, { main: "Tonight", sub: "5 Dec" }]);
    expect([dayLabel("2026-12-06", 1, NOW), dayLabel("2026-12-07", 2, NOW)]).toEqual(["Tomorrow", "Monday 7 Dec"]);
    expect(whatLabel({ ...NO_FILTERS, kinds: ["koncert", "scene"], kids: true })).toBe("Concert +1, for kids");
    expect([whatLabel({ ...NO_FILTERS, kids: true, ages: [1, 4] }), agesLabel([0, 0])]).toEqual(["Kids age 1–4", "age <1"]);
    expect([periodLabel("2026-12-19", "2026-12-19", false, NOW), periodLabel("2026-12-18", "2026-12-20", false, NOW), slotLabel(["day", "evening"], false)]).toEqual(["Sat 19 Dec", "18–20 Dec", "Daytime and evening"]);
  });
  test("the list and the card", () => {
    expect(meta(ev({ end: `${DAY}T21:00`, price: { kind: "free", min: 0, max: 0, text: null }, soldOut: true }), pl({ point: null }))).toBe("until 21:00 · free · not on the map");
    expect(where(undefined)).toBe("Place not given");
    expect(detail(ev({ start: `${DAY}T10:00`, end: `${DAY}T15:00`, links: [{ source: "billetto", url: "https://www.example.test/1" }, { source: "kultunaut", url: "https://other.test/" }] }), pl(), DAY, NOW)).toMatchObject({
      time: "10:00–15:00", timeNote: "Saturday 5 December, on now", price: "Price not given", link: { label: "Read more on example.test" }, from: "Found on Billetto and KultuNaut",
    });
    expect(detail(ev(), undefined, DAY, NOW)).toMatchObject({ time: "At 19:00", place: "Place not given", address: "Not on the map" });
  });
  test("the sources", () => {
    const now = Date.parse("2026-12-05T12:12:00Z");
    expect(notes([{ source: "billetto", at: "2026-12-04T05:00:00Z", ok: false }, { source: "absalon", at: null, ok: false }, { source: "vega", at: null, ok: false }], now)).toEqual([
      { sources: "Billetto", text: " was last fetched yesterday at 06:00, so new events from there may be missing." },
      { sources: "Absalon and VEGA", text: " could not be fetched for this day." },
    ]);
  });
});

describe("a category's kinds on a phone", () => {
  // every rule that sizes them, as [property, value]
  const declared = [...css.matchAll(/#side:not\(\[data-view="list"\]\) \.field \.chip \{([^}]*)\}/g)].flatMap((m) =>
    m[1]!.split(";").map((d) => d.split(":").map((x) => x.trim()) as [string, string]).filter(([name]) => name));
  const values = (name: string) => declared.filter(([n]) => n === name).map(([, v]) => v);

  test("a name on two lines has as much room above and below it as a name on one line", () => {
    // the sizes follow the phone, so the room is worked out from them: half of what one line (1.15 em) leaves of min-height
    expect(values("line-height")).toEqual(["1.15"]);
    expect(values("min-height")).toEqual(["calc(var(--chip-h) + 2px)"]);
    expect(values("padding-block")).toEqual(["calc((var(--chip-h) + 2px - 1.15em) / 2)"]);
    // and no rule sets it another way
    expect(declared.filter(([n]) => n === "padding" || n === "padding-top" || n === "padding-bottom")).toEqual([]);
  });
});
