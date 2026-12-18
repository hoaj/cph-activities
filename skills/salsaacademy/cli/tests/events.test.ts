import { describe, expect, test } from "bun:test";
import { ADDRESS, addressOf, amountsIn, placeOf, cardsOf, dateOf, idOf, isCancelled, linesOf, PAGE_CAP, priceOf, selectEvents, soldOutOf, ticketUrlOf, timeOf, toRow, type Card, type Entry } from "../src/lib/events";

const card = (over: Partial<Card> = {}): Card => ({
  heading: "december 2030",
  day: "12",
  month: "dec",
  title: "🎄 CHRISTMAS CSA Latin Social: Workshop & Salsa Intro + Party 🎄",
  when: "Lørdag · kl. 19:15–00:30",
  lines: [
    "ℹ︎ ENTRANCE",
    "★ PARTY ENTRANCE (including intro class) from 20:30: 70,- kr",
    "195,- kr ONLINE before Saturday December 12th",
    "225,- kr DROP IN at the entrance",
    "ℹ︎ Address: Kastanie Alle 20 (1. floor), 2720 Vanløse.",
  ],
  notes: [],
  ticketHref: "https://copenhagensalsaacademy.dk/product/csa-latin-social-christmas-party-dec-12/",
  ...over,
});
const sel = { today: "2030-11-30", from: "2030-12-01", to: "2030-12-31", includeCancelled: false, limit: 40 };

describe("when", () => {
  test("the card's day and month, the year from the heading above it", () => {
    expect(dateOf("december 2030", "12", "dec")).toBe("2030-12-12");
    expect(dateOf("januar 2031", "2", "jan")).toBe("2031-01-02");
    expect(dateOf("marts 2031", "13", "mar")).toBe("2031-03-13");
  });
  test("no real date, no heading, or a month that is not the heading's is null", () => {
    expect(dateOf("februar 2031", "31", "feb")).toBeNull();
    expect(dateOf("december 2030", "12", "jan")).toBeNull();
    expect(dateOf(null, "12", "dec")).toBeNull();
    expect(dateOf("decembre 2030", "12", "dec")).toBeNull();
  });
  test("the start is the first clock", () => {
    expect(timeOf("Lørdag · kl. 19:30–00:30")).toBe("19:30");
    expect(timeOf("Søndag · kl. 9.30")).toBe("09:30");
    expect(timeOf("Lørdag")).toBeNull();
  });
});

describe("entries", () => {
  const entry = (over: Partial<Entry>): Entry => ({ kind: "cA-r", text: null, day: null, month: null, title: null, when: null, lines: null, notes: [], ticketHref: null, ...over });
  test("each card gets the month heading it sits under", () => {
    const cards = cardsOf([
      entry({ kind: "cA-m", text: "december 2030" }),
      entry({ day: "30", month: "dec" }),
      entry({ kind: "cA-m", text: "januar 2031" }),
      entry({ kind: "cA-r cA-kids", day: "2", month: "jan" }),
    ]);
    expect(cards.map((c) => [c.heading, c.day])).toEqual([["december 2030", "30"], ["januar 2031", "2"]]);
  });
  test("a card before any heading has none", () => {
    expect(cardsOf([entry({ day: "1", month: "dec" })])[0]!.heading).toBeNull();
  });
  test("a programme note is set off from the line it runs into", () => {
    expect(linesOf(["Intro", "19:30", "Workshop with a teacherBeginner level", "Party", "DJsSalsa"], ["Beginner level", "Salsa"])).toEqual([
      "Intro",
      "19:30",
      "Workshop with a teacher (Beginner level)",
      "Party",
      "DJs (Salsa)",
    ]);
  });
});

describe("price", () => {
  test("the online, door and party tiers become a min and a max", () => {
    expect(priceOf(card().lines!)).toEqual({
      priceMinDKK: 70,
      priceMaxDKK: 225,
      free: false,
      priceText: "PARTY ENTRANCE (including intro class) from 20:30: 70,- kr; 195,- kr ONLINE before Saturday December 12th; 225,- kr DROP IN at the entrance",
    });
  });
  test("a clock is no amount, and an extra child's fee is no entry price", () => {
    expect(amountsIn("from 20:30: 70,- kr")).toEqual([70]);
    expect(amountsIn("Online: 60,- kr. for the first child + 20,- kr. per extra child")).toEqual([60]);
    expect(amountsIn("Doors open 12:00")).toEqual([]);
  });
  test("no stated amount leaves the price unknown; a free entry says so", () => {
    expect(priceOf(["Bring your friends"])).toEqual({ priceMinDKK: null, priceMaxDKK: null, free: null, priceText: null });
    expect(priceOf(["★ Free entry"])).toMatchObject({ priceMinDKK: 0, free: true });
    expect(priceOf(["Entré: gratis"])).toMatchObject({ priceMinDKK: 0, free: true });
    expect(priceOf(["Gratis!"])).toMatchObject({ priceMinDKK: 0, free: true });
  });
  test("a free part of the evening is no free entry", () => {
    const none = { priceMinDKK: null, priceMaxDKK: null, free: null, priceText: null };
    expect(priceOf(["20:30–21:00", "Introtime i salsa for begyndere – gratis"])).toEqual(none);
    expect(priceOf(["Start aftenen med vores gratis introtime for begyndere"])).toEqual(none);
  });
});

describe("address", () => {
  test("the card's own line, floor note left out", () => {
    expect(addressOf(card().lines!)).toBe("Kastanie Alle 20, 2720 Vanløse");
    expect(addressOf(["ℹ︎Address: Kastanie Alle 20, 1st 2720 Vanløse, Copenhagen"])).toBe("Kastanie Alle 20, 1st 2720 Vanløse, Copenhagen");
  });
  test("without one, the school's", () => {
    expect(addressOf(["Music: 100% Salsa"])).toBe(ADDRESS);
  });
  test("an evening the title puts after @ is at that place, with no address unless the card gives one", () => {
    expect(placeOf("Palladium Salsa Night @ Folketeatret")).toBe("Folketeatret");
    expect(placeOf("Salsa Night @ Folketeatret 🎄")).toBe("Folketeatret");
    expect(placeOf("Salsa Matinée Saturdays")).toBeNull();
    expect(toRow(card({ title: "Palladium Salsa Night @ Folketeatret", lines: ["Party"] }))).toMatchObject({ venue: "Folketeatret", address: null });
    expect(toRow(card({ title: "Palladium Salsa Night @ Folketeatret" }))).toMatchObject({ venue: "Folketeatret", address: "Kastanie Alle 20, 2720 Vanløse" });
  });
});

describe("row", () => {
  test("a card becomes a row", () => {
    expect(toRow(card())).toMatchObject({
      id: "2030-12-12-1915-christmas-csa-latin-social-workshop-salsa-intro-party",
      date: "2030-12-12",
      time: "19:15",
      venue: "Copenhagen Salsa Academy",
      address: "Kastanie Alle 20, 2720 Vanløse",
      area: "cph",
      cancelled: false,
      soldOut: null,
      url: "https://copenhagensalsaacademy.dk/events-kalender/",
      ticketUrl: "https://copenhagensalsaacademy.dk/product/csa-latin-social-christmas-party-dec-12/",
    });
  });
  test("a card without a title or a date is unreadable; one without a clock has no time", () => {
    expect(toRow(card({ heading: null }))).toBeNull();
    expect(toRow(card({ title: " " }))).toBeNull();
    expect(toRow(card({ day: "snart" }))).toBeNull();
    expect(toRow(card({ when: "Lørdag" }))).toMatchObject({ time: null, id: "2030-12-12-christmas-csa-latin-social-workshop-salsa-intro-party" });
  });
  test("status words after the emoji count, an act's name does not", () => {
    expect(isCancelled("🎄 AFLYST: Christmas Social")).toBe(true);
    expect(isCancelled("Salsa Matinée Saturdays")).toBe(false);
    expect(soldOutOf("Workshop – SOLD OUT", [])).toBe(true);
    expect(soldOutOf("Workshop", ["UDSOLGT!"])).toBe(true);
    expect(soldOutOf("Workshop", ["Even if the workshop is sold out, the party is open"])).toBeNull();
  });
  test("ids and links", () => {
    expect(idOf("2030-12-12", "13:15", "Salsa Matinée Saturdays")).toBe("2030-12-12-1315-salsa-matinee-saturdays");
    expect(ticketUrlOf("/product/salsa-matinee/")).toBe("https://copenhagensalsaacademy.dk/product/salsa-matinee/");
    expect(ticketUrlOf(null)).toBeNull();
  });
});

describe("select", () => {
  const cards = (n: number) => Array.from({ length: n }, (_, i) => card({ day: String(i + 1), when: "Lørdag · kl. 12:15" }));

  test("a period after today within a page that is not full is complete", () => {
    const out = selectEvents(cards(3), sel);
    expect(out).toMatchObject({ total: 3, complete: true, unreadable: 0 });
    expect(out.events.map((e) => e.date)).toEqual(["2030-12-01", "2030-12-02", "2030-12-03"]);
  });
  test("a period that takes in today is not complete: the page may drop an event once it starts", () => {
    expect(selectEvents(cards(3), { ...sel, today: "2030-12-01" }).complete).toBe(false);
  });
  test("a full page is complete only up to its last date", () => {
    const full = cards(PAGE_CAP);
    expect(selectEvents(full, { ...sel, to: `2030-12-${PAGE_CAP}` }).complete).toBe(true);
    expect(selectEvents(full, sel).complete).toBe(false);
  });
  test("more rows than --limit, or an unreadable card, is not complete", () => {
    expect(selectEvents(cards(3), { ...sel, limit: 2 })).toMatchObject({ complete: false, total: 3 });
    expect(selectEvents([...cards(2), card({ heading: null })], sel)).toMatchObject({ complete: false, unreadable: 1, total: 2 });
  });
  test("cancelled events only on request; one id is one row", () => {
    const list = [card(), card(), card({ title: "Aflyst: Matinée" })];
    expect(selectEvents(list, sel).total).toBe(1);
    expect(selectEvents(list, { ...sel, includeCancelled: true }).events.map((e) => e.cancelled)).toEqual([false, true]);
  });
  test("no event in the period is an empty list", () => {
    expect(selectEvents(cards(2), { ...sel, from: "2031-01-01", to: "2031-01-02" })).toMatchObject({ total: 0, events: [] });
  });
});
