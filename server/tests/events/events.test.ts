import { describe, expect, test } from "bun:test";
import { dayOf, toEvents, type Row } from "../../src/events";
import { inScope } from "../../src/events/scope";
import { showings } from "../../src/events/showings";
import { plainTitle, saysCancelled, saysSoldOut } from "../../src/events/text";
import { DAY, row } from "./helpers";
import { itemsOf } from "../../src/collect/sources";
import snapshot from "../fixtures/snapshot.json";

const one = (over: Partial<Row>) => toEvents([row(over)], DAY)[0];
const same = (over: Partial<Row>): Row => row({ title: "Planted Show", venue: "Huset", ...over });

describe("scope", () => {
  test.each(["Fodboldtræning", "Andet motionstilbud", "Undervisning", "Danseundervisning", "Gudstjeneste", "Online gudstjeneste", "Dokumentar", "Andre Film"])("KultuNaut's %s is out", (genre) => {
    expect(inScope(row({ categories: [genre, "Børn"] }))).toBe(false);
  });
  test.each(["Musik", "Fodboldkamp", "Sportsturnering", "Foredrag", "Workshop", "Gospel/Korkoncert", "Børneteater", "Dans"])("%s is in", (genre) => {
    expect(inScope(row({ categories: [genre, "Børn"] }))).toBe(true);
  });
  test.each([["Babysalmesang hold 2", false], ["Basketball for børn (U7)", false], ["Keramik forløb", false], ["Årgang 2016", false], ["Keramik, hold A", false], ["Dans: hold for begyndere", false], ["Holdet", false], ["Hold da op!", true], ["Hold kæft - en forestilling", true], ["Hold dig skarp - tips til hjernen", true], ["Holdbar mode", true]])("the title %s", (title, scope) => {
    expect(inScope(row({ title }))).toBe(scope);
  });
  test("a training that says so is out, whatever the source; a word that has it inside is not", () => {
    for (const [o, scope] of [
      [{ title: "Judo for børn (5-7 år)", extra: { description: "Træningen foregår i vores sal." } }, false],
      [{ source: "absalon", title: "Planted Fitness", extra: { description: "Med vores træner." } }, false],
      [{ source: "brugbyen", title: "Planted Hold", page: { description: "TILMELD GRATIS PRØVETRÆNING" } }, false],
      [{ source: "kulturkbh", title: "Gratis prøvetime i Planted Qigong" }, false],
      [{ source: "kulturkbh", title: "Hjernetræning: et foredrag", extra: { description: "Med landstræneren." } }, true],
      [{ source: "billetto", title: "Planted Koncert", extra: { description: "Hver onsdag." } }, true],
    ] as [Partial<Row>, boolean][])
      expect([o.title, inScope(row(o))]).toEqual([o.title, scope]);
  });
  test("a run club that names itself so stays though it says træning; the analysis judges who may come", () => {
    for (const [o, scope] of [
      [{ source: "kulturkbh", title: "Absalon Løbeklub", extra: { description: "Intervaltræning med styrkeøvelser, ledet af klubbens 4-5 trænere." } }, true],
      [{ title: "Planted Run Club", extra: { description: "Fælles træning hver torsdag." } }, true],
      [{ title: "Fællesløb med Planted Social Runners", extra: { description: "Vores trænere sætter tempoet." } }, true],
      [{ title: "Planted Løbetræning", extra: { description: "Træningen foregår på banen." } }, false],
      [{ title: "Børneløbeklub", extra: { description: "Med vores træner." } }, false],
      [{ source: "kultunaut", title: "Planted Løbeklub", categories: ["Løbetræning/Jogging"] }, false],
    ] as [Partial<Row>, boolean][])
      expect([o.title, inScope(row(o))]).toEqual([o.title, scope]);
  });
  test.each([["Sunday service", false], ["Service", false], ["Christmas Eve service", false], ["Gudstjeneste", false], ["Mass", false], ["Kids and families", true], ["Concert", true], ["Community", true], ["Other", true]])("FFI's event type %s", (type, scope) => {
    expect(inScope(row({ source: "ffi", title: "Planted FFI Event", categories: [type] }))).toBe(scope);
  });
  test("FFI's service rule is FFI's only: a service type elsewhere and an FFI title naming a service stay", () => {
    expect(inScope(row({ source: "billetto", title: "Planted Koncert", categories: ["Service"] }))).toBe(true);
    expect(inScope(row({ source: "ffi", title: "Family Christmas Service", categories: ["Kids and families"] }))).toBe(true);
  });
  test("no other such rule for the other sources", () => {
    expect(inScope(row({ source: "billetto", title: "Keramik forløb", categories: ["Film"] }))).toBe(true);
  });
  test("outside the two municipalities is out, whatever the source", () => {
    expect(inScope(row({ source: "kulturkbh", area: "outside" }))).toBe(false);
    expect(inScope(row({ source: "kulturkbh", area: "unknown" }))).toBe(true);
  });
  test("an event stays if any of its rows is in scope", () => {
    const out = same({ categories: ["Dokumentar"] });
    expect(toEvents([out], DAY)).toEqual([]);
    expect(toEvents([out, same({ source: "brugbyen" })], DAY)[0]!.rows).toHaveLength(2);
  });
});

// #444: MATO made New Year's Eve's open mic out of «every Thursday»; the venue has nothing then
describe("an every-week event with no start of its own on a holiday", () => {
  const mic = (date: string, description: string, over: Partial<Row> = {}) =>
    toEvents([row({ source: "mato", title: "Planted OpenMic", venue: "Planted Teater", date, time: null, extra: { description }, ...over })], date);
  test.each([
    ["2026-12-31", "A weekly Thursday comedy open mic."],
    ["2026-12-24", "A recurring weekly Thursday comedy open mic."],
    ["2027-12-25", "Every Saturday at the bar."],
    ["2027-01-01", "Hver fredag i baren."],
    ["2026-12-24", "The recurring Thursday event in December's programme."],
    ["2026-12-24", "A long-table dinner every Tuesday, Wednesday and Thursday."],
    ["2026-12-31", "Weekly on Thursdays."],
    ["2026-12-31", "Each Thursday at the bar."],
    ["2026-12-31", "Hver eneste torsdag."],
  ])("%s is left out: %s", (date, description) => {
    expect(mic(date, description)).toEqual([]);
  });
  test.each([
    ["an ordinary day", "2026-12-17", "A weekly Thursday comedy open mic.", {}],
    ["a start of its own", "2026-12-31", "A weekly Thursday comedy open mic.", { time: "20:00" }],
    ["no weekly pattern", "2026-12-31", "A New Year's open mic on Thursday.", {}],
    ["a venue's own listing", "2026-12-31", "Free entry every Thursday.", { source: "kultunaut" as const }],
    ["a word that only ends like one", "2026-12-31", "Whichever Thursday you like.", {}],
    ["another weekday's pattern", "2026-12-31", "Unlike our every Friday quiz, this is a New Year's party.", {}],
  ])("%s stays", (_, date, description, over) => {
    expect(mic(date, description, over)).toHaveLength(1);
  });
  test("the title or the uncut text can say it", () => {
    expect(mic("2026-12-31", "An open mic.", { title: "Every Thursday OpenMic" })).toEqual([]);
    expect(mic("2026-12-31", "", { extra: { description: "An open mic...", text: "An open mic, with a long story, every Thursday." } })).toEqual([]);
  });
  test("it stays when another source gives the date a start", () => {
    const listed = row({ source: "billetto", title: "Planted OpenMic", venue: "Planted Teater", date: "2026-12-31", time: "20:00" });
    const assumed = row({ source: "mato", title: "Planted OpenMic", venue: "Planted Teater", date: "2026-12-31", time: null, extra: { description: "Every Thursday." } });
    expect(toEvents([assumed, listed], "2026-12-31")).toHaveLength(1);
  });
});

// #462: MATO made 26 December's flea market out of an October post's «every Saturday through to December»; its season had ended
describe("a season's every-week event on a holiday, with the season's hours", () => {
  const market = (date: string, description: string, over: Partial<Row> = {}) =>
    toEvents([row({ source: "mato", title: "Planted Loppetorv", venue: "Planted Plads", date, time: "11:00", endTime: "16:00", extra: { description }, ...over })], date);
  test.each([
    ["2026-12-26", "It runs every Saturday through to December, weather permitting."],
    ["2026-12-26", "Every Saturday until the end of December."],
    ["2026-12-26", "Hver lørdag frem til december."],
    ["2026-12-31", "Each Thursday till December."],
  ])("%s is left out: %s", (date, description) => {
    expect(market(date, description)).toEqual([]);
  });
  test.each([
    ["an ordinary day of the season", "2026-12-12", "Every Saturday through to December.", {}],
    ["no season", "2026-12-26", "Every Saturday at the square.", {}],
    ["no weekly pattern", "2026-12-26", "A Christmas market, open until December ends.", {}],
    ["a venue's own listing", "2026-12-26", "Every Saturday through to December.", { source: "kultunaut" as const }],
    ["another thing's season", "2026-12-31", "Every Thursday at the bar. The exhibition runs until January.", {}],
    ["a Boxing Day session the text announces", "2026-12-26", "A theme each Saturday in December. This session is the 80's.", { time: null, endTime: null }],
  ])("%s stays", (_, date, description, over) => {
    expect(market(date, description, over)).toHaveLength(1);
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
    expect(one({ time: "19:00", endTime: "19:00" })!.end).toBeNull();
  });
  test.each(["2026-10-25", "2027-03-28"])("the day the clock changes, %s, is like any other", (date) => {
    const after = new Date(Date.parse(date + "T12:00:00Z") + 86400_000).toISOString().slice(0, 10);
    const events = toEvents([row({ date, time: "23:30", endTime: "03:00" }), row({ date: after, time: "02:30" }), row({ date: after, time: "05:00" })], date);
    expect(events.map((e) => [e.start, e.end])).toEqual([[`${date}T23:30`, `${after}T03:00`], [`${after}T02:30`, null]]);
  });
  test("over the new year", () => {
    expect(toEvents([row({ date: "2027-01-01", time: "00:30" })], "2026-12-31")).toHaveLength(1);
  });
});

describe("showings", () => {
  test("a time listed twice is one event", () => {
    expect(toEvents([row({ source: "billetto", time: "13:00", times: ["13:00", "13:00"] })], DAY)).toHaveLength(1);
  });
  test("a row with several times is several events; its end is the last one's", () => {
    const events = toEvents([row({ source: "billetto", time: "13:00", endTime: "17:10", times: ["13:00", "16:00"] })], DAY);
    expect(events.map((e) => [e.start, e.end])).toEqual([[`${DAY}T13:00`, null], [`${DAY}T16:00`, `${DAY}T17:10`]]);
  });
  test("brugbyen's page gives the day's other times, unless the list has a newer one", () => {
    const days = [{ date: DAY, time: "10:30", endTime: "11:00" }, { date: DAY, time: "11:30", endTime: "12:00" }];
    const starts = (time: string) => toEvents([row({ source: "brugbyen", time, page: { days }, extra: { shownDate: DAY } })], DAY).map((e) => e.start!.slice(11));
    expect(starts("10:30")).toEqual(["10:30", "11:30"]);
    expect(starts("12:00")).toEqual(["12:00"]);
  });
  test("several showings with an end each keep it", () => {
    const events = toEvents([row({ time: "15:30", endTime: "22:30", times: ["15:30", "19:30"], endTimes: ["18:30", "22:30"] })], DAY);
    expect(events.map((e) => [e.start, e.end])).toEqual([[`${DAY}T15:30`, `${DAY}T18:30`], [`${DAY}T19:30`, `${DAY}T22:30`]]);
  });
  test("a showing after midnight, listed after an evening one, is the same night's", () => {
    const events = toEvents([row({ time: "22:00", times: ["22:00", "00:30", "01:30"], endTimes: [null, "02:00", null] })], DAY);
    expect(events.map((e) => [e.day, e.start, e.end])).toEqual([[DAY, `${DAY}T22:00`, null], [DAY, "2026-12-06T00:30", "2026-12-06T02:00"], [DAY, "2026-12-06T01:30", null]]);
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
  test("an address has a number: the institution's name gives way to the next row's", () => {
    expect(toEvents([same({ source: "kglteater", address: "Planted Theatre" }), same({ page: { address: "Planted Vej 10" } })], DAY)[0]!.address).toBe("Planted Vej 10");
    expect(one({ address: "Planted Theatre" })!.address).toBe("Planted Theatre");
    for (const floor of ["Planted Bibliotek, 3 sal, København", "Værkstedet 3. sal, København", "Planted Plads, 1720 København V"]) expect(toEvents([same({ source: "billetto", address: floor }), same({ page: { address: "Jagtvej 227, 2100 København Ø" } })], DAY)[0]!.address).toBe("Jagtvej 227, 2100 København Ø");
  });
  test("a link two rows share is one link", () => {
    expect(toEvents([same({ source: "billetto", url: "https://a.test/" }), same({ url: "https://a.test/" })], DAY)[0]!.links).toEqual([{ source: "billetto", url: "https://a.test/" }]);
  });
  test("a point comes from any row", () => {
    const point = { lat: 55.68, lng: 12.57 };
    expect(toEvents([same({ source: "billetto" }), same({ point })], DAY)[0]!.point).toEqual(point);
  });
  test("sold out counts from any row, and a source that also lists it as going ahead has not cancelled it", () => {
    expect(toEvents([same({ source: "billetto" }), same({ extra: { onSale: false } })], DAY)[0]!.soldOut).toBe(true);
    const k = (id: string, cancelled: boolean) => same({ id, source: "kglteater", extra: { cancelled, onSale: !cancelled }, url: `https://k.test/${id}` });
    expect(toEvents([k("1", true), k("2", false)], DAY)).toMatchObject([{ soldOut: false, links: [{ url: "https://k.test/2" }] }]);
    expect(toEvents([same({ source: "billetto" }), same({ title: "AFLYST: Planted Show" }), same({})], DAY)).toHaveLength(1);
    expect(toEvents([k("1", true), k("2", true)], DAY)).toEqual([]);
  });
  test("a teaterbilletter show its ticket system says is sold out is sold out, though KultuNaut lists it too (#230)", () => {
    const show = { eventNo: 146001, title: "Omgivet af idioter", date: DAY, time: "17:00", venue: "Folketeatret", area: "cph", bookingUrl: "https://billet.folketeatret.dk/da/buyingflow/tickets/30513/" };
    const tixly = [{ productionId: "30513", showId: "85640", date: DAY, time: "17:00", soldOut: true, cancelled: false }];
    const [teater] = itemsOf("teaterbilletter", { shows: [show] }, DAY, undefined, tixly);
    const kultunaut = row({ source: "kultunaut", title: "Omgivet af idioter", venue: "Folketeatret", time: "17:00" });
    const events = toEvents([kultunaut, teater as Row], DAY);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ soldOut: true });
    expect(events[0]!.links.map((l) => l.source).sort()).toEqual(["kultunaut", "teaterbilletter"]);
  });
  test.each([
    ["UDSOLGT: Ørkenens Sønner", "Ørkenens Sønner", false, true],
    ["UDSOLGT – Åbent hus", "Åbent hus", false, true],
    ["Koncert på Blå (udsolgt)", "Koncert på Blå", false, true],
    ["Jazz på Café Bartofé - udsolgt", "Jazz på Café Bartofé", false, true],
    ["Hamlet (2026) UDSOLGT", "Hamlet (2026)", false, true],
    ["Hvad nu? - udsolgt", "Hvad nu?", false, true],
    ["“Hamlet” – UDSOLGT", "“Hamlet”", false, true],
    ["SOLD OUT: Hamlet", "Hamlet", false, true],
    ["[AFLYST] Hamlet", "Hamlet", true, false],
    ["Aflyst: Hamlet", "Hamlet", true, false],
    ["*** AFLYST *** Hamlet", "Hamlet", true, false],
    ["Evita - AFLYST pga. sygdom", "Evita", true, false],
    ["Evita (AFLYST pga. sygdom)", "Evita", true, false],
    ["AFLYST: UDSOLGT: Evita", "Evita", true, true],
    ["CANCELLED: Evita", "Evita", true, false],
    ["Evita - næsten udsolgt", "Evita - næsten udsolgt", false, false],
    ["Evita - ikke aflyst", "Evita - ikke aflyst", false, false],
    ["Cancelled – standup med X", "Cancelled – standup med X", false, false],
    ["Why I got Cancelled", "Why I got Cancelled", false, false],
    ["Aflystningens kunst", "Aflystningens kunst", false, false],
    ["AFLYST Hamlet", "Hamlet", true, false],
    ["UDSOLGT Hamlet", "Hamlet", false, true],
    ["AFLYST pga. sygdom: Hamlet", "Hamlet", true, false],
    ["Aflyst (sygdom): Hamlet", "Hamlet", true, false],
    ["AFLYST, Hamlet", "Hamlet", true, false],
    ["Aflyses: Hamlet", "Hamlet", true, false],
    ["❌ AFLYST: Hamlet", "Hamlet", true, false],
    ["- AFLYST - Hamlet", "Hamlet", true, false],
    ["“AFLYST” Hamlet", "Hamlet", true, false],
    ["OBS! AFLYST: Hamlet", "Hamlet", true, false],
    ["UDSOLGT: “Hamlet”", "“Hamlet”", false, true],
    ["UDSOLGT \"Hamlet\"", "\"Hamlet\"", false, true],
    ["Cancelled: Hamlet", "Hamlet", true, false],
    ["CANCELED Hamlet", "Hamlet", true, false],
    ["Hamlet (sold out)", "Hamlet", false, true],
    ["Hamlet, udsolgt", "Hamlet", false, true],
    ["Hamlet // UDSOLGT", "Hamlet", false, true],
    ["Hamlet - NÆSTEN UDSOLGT", "Hamlet - NÆSTEN UDSOLGT", false, false],
    ["Hamlet IKKE AFLYST", "Hamlet IKKE AFLYST", false, false],
    ["JULEN ER AFLYST!", "JULEN ER AFLYST!", false, false],
    ["Udsolgt", "Udsolgt", false, true],
  ])("the title %s", (title, plain, cancelled, soldOut) => {
    expect([plainTitle(title), saysCancelled(title), saysSoldOut(title)]).toEqual([plain, cancelled, soldOut]);
  });
  test("sold out when any row says so; cancelled is gone when any row says so", () => {
    expect(one({ extra: { onSale: false } })!.soldOut).toBe(true);
    expect(one({ extra: { onSale: null } })!.soldOut).toBe(false);
    expect(one({ title: "UDSOLGT: Planted" })).toMatchObject({ title: "Planted", soldOut: true });
    expect(toEvents([same({ source: "kglteater", extra: { onSale: false, cancelled: true } }), same({})], DAY)).toEqual([]);
    expect(toEvents([same({}), same({ source: "brugbyen", title: "AFLYST - Planted Show" })], DAY)).toEqual([]);
  });
  test("#154: an event whose organiser's page says it is cancelled is gone, though its source lists it as going ahead", () => {
    const trine = row({ title: "Trine Therkelsen: Juleminder", venue: "DR Koncerthuset", times: ["14:00", "19:00"], endTimes: ["15:30", "20:30"], page: { home: "https://www.drkoncerthuset.dk/kalender/2026/trine-therkelsen/trine-therkelsen-juleminder/" } });
    expect(toEvents([trine], DAY)).toHaveLength(2);
    expect(toEvents([{ ...trine, homeCancelled: true }], DAY)).toEqual([]);
  });
  test.each([
    ["absalon", "A whole sentence that is long enough to have been cut off by the source it came from.", "A whole sentence that is long enough to have been cut off by the source it came from."],
    ["absalon", "A text that Absalon cut in the middle of a word with no mark of it, uheldi", "A text that Absalon cut in the middle of a word with no mark of it..."],
    ["absalon", "A text that Absalon cut in the middle of a word and marked itself, so you feel at ea...", "A text that Absalon cut in the middle of a word and marked itself, so you feel at..."],
    ["absalon", "Short and whole, a line-up: DJ One, DJ Two, DJ Three and friends", "Short and whole, a line-up: DJ One, DJ Two, DJ Three and friends"],
    ["absalon", "A text with an emoji last that is long enough to have been cut off by the source 🎄", "A text with an emoji last that is long enough to have been cut off by the source 🎄"],
    ["kglteater", "A whole text of another source that ends with no full stop i Operaens foyer", "A whole text of another source that ends with no full stop i Operaens foyer"],
    ["absalon", "Kort tekst...", "Kort tekst..."],
    ["absalon", "Vi elsker <3 at synge, og I kan komme -> syng med.", "Vi elsker <3 at synge, og I kan komme -> syng med."],
    ["kultunaut", "Cut by us at a word, and marked…", "Cut by us at a word, and marked..."],
  ] as const)("the description of %s: %s", (source, text, shown) => {
    expect(one({ source, extra: { description: text } })!.description).toBe(shown);
  });
  test("whether a text was cut is its own source's matter, not the lead's", () => {
    const text = "A whole text of KultuNaut's that is long and ends with no full stop i Operaens foyer";
    expect(toEvents([same({ source: "absalon" }), same({ extra: { description: text } })], DAY)[0]!.description).toBe(text);
  });
  test("a description is at most 300 characters", () => {
    const d = one({ page: { description: "ord ".repeat(500) } })!.description!;
    expect(d.length).toBeLessThanOrEqual(300);
    expect(d.endsWith("ord...")).toBe(true);
    expect(one({ extra: { description: "x".repeat(400) } })!.description!.length).toBeLessThanOrEqual(300);
    const marked = "ord ".repeat(74) + "or…";
    expect(one({ extra: { description: marked } })!.description!.length).toBeLessThanOrEqual(300);
    const whole = "x".repeat(150) + " " + "y".repeat(148) + ".";
    expect(one({ extra: { description: whole } })!.description).toBe(whole);
    expect(one({ page: { description: "<p>From the page.</p>" } })!.description).toBe("From the page.");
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

  test("its rows become about 190 events a day", () => {
    expect(rows.filter(inScope)).toHaveLength(731);
    expect(events.map((e) => e.length)).toEqual([203, 210, 151]);
  });
  test("every row in scope is in an event of its day, and in one only", () => {
    days.forEach((day, i) => {
      const there = events[i]!.flatMap((e) => e.rows.filter(inScope).map((r) => `${r.id} ${e.start}`));
      expect(new Set(there).size).toBe(there.length);
      const expected = rows.filter(inScope).flatMap(showings).filter((s) => s.day === day);
      expect(there.length).toBe(expected.length);
    });
  });
  test("\"Morgensang\" at five places at the same time is five events", () => {
    for (const day of events) {
      const places = day.filter((e) => e.title === "Morgensang").map((e) => `${e.start} ${e.venue}`);
      expect(new Set(places).size).toBe(places.length);
    }
  });
  test("neither the order of the rows nor their ids decide what is joined", () => {
    const key = (e: ReturnType<typeof toEvents>) => e.map((x) => x.rows.map((r) => `${r.source} ${r.title} ${r.time} ${r.venue}`).sort().join(" + ")).sort();
    const shuffled = rows.map((r, i) => ({ ...r, id: `${r.source}:${(i * 7919) % 10007}` })).reverse();
    expect(days.flatMap((d) => key(toEvents(shuffled, d)))).toEqual(events.flatMap(key));
  });
});
