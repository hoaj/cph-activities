import { describe, expect, test } from "bun:test";
import { ADDRESS, addressOf, amountsIn, idOf, isCancelled, PAGE_CAP, priceOf, selectEvents, soldOutOf, ticketUrlOf, toRow, whenOf, type Card } from "../src/lib/events";

const card = (over: Partial<Card> = {}): Card => ({
  toggleId: "csaev2326",
  title: "🎄 CHRISTMAS CSA Latin Social: Workshop & Salsa Intro + Party 🎄",
  when: "12. december 2030 · kl. 19:15",
  lines: [
    "ℹ︎ ENTRANCE",
    "★ PARTY ENTRANCE (including intro class) from 20:30: 70,- kr",
    "195,- kr ONLINE before Saturday December 12th",
    "225,- kr DROP IN at the entrance",
    "ℹ︎ Address: Kastanie Alle 20 (1. floor), 2720 Vanløse.",
  ],
  ticketHref: "https://copenhagensalsaacademy.dk/product/csa-latin-social-christmas-party-dec-12/",
  ...over,
});
const sel = { today: "2030-11-30", from: "2030-12-01", to: "2030-12-31", includeCancelled: false, limit: 40 };

describe("when", () => {
  test("a Danish date and clock as shown", () => {
    expect(whenOf("12. december 2030 · kl. 19:15")).toEqual({ date: "2030-12-12", time: "19:15" });
    expect(whenOf("2. januar 2031 · kl. 9.30")).toEqual({ date: "2031-01-02", time: "09:30" });
    expect(whenOf("13. marts 2031")).toEqual({ date: "2031-03-13", time: null });
  });
  test("no real date is null", () => {
    expect(whenOf("31. februar 2031 · kl. 12:00")).toBeNull();
    expect(whenOf("12. decembre 2030")).toBeNull();
    expect(whenOf(null)).toBeNull();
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
});

describe("row", () => {
  test("a card becomes a row", () => {
    expect(toRow(card())).toMatchObject({
      id: "2326",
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
  test("a card without id, title or date is unreadable", () => {
    expect(toRow(card({ toggleId: null }))).toBeNull();
    expect(toRow(card({ title: " " }))).toBeNull();
    expect(toRow(card({ when: "snart" }))).toBeNull();
  });
  test("status words after the emoji count, an act's name does not", () => {
    expect(isCancelled("🎄 AFLYST: Christmas Social")).toBe(true);
    expect(isCancelled("Salsa Matinée Saturdays")).toBe(false);
    expect(soldOutOf("Workshop – SOLD OUT", [])).toBe(true);
    expect(soldOutOf("Workshop", ["UDSOLGT!"])).toBe(true);
    expect(soldOutOf("Workshop", ["Even if the workshop is sold out, the party is open"])).toBeNull();
  });
  test("ids and links", () => {
    expect(idOf("csaev3574")).toBe("3574");
    expect(idOf("other")).toBeNull();
    expect(ticketUrlOf("/product/salsa-matinee/")).toBe("https://copenhagensalsaacademy.dk/product/salsa-matinee/");
    expect(ticketUrlOf(null)).toBeNull();
  });
});

describe("select", () => {
  const cards = (n: number) => Array.from({ length: n }, (_, i) => card({ toggleId: `csaev${i + 1}`, when: `${i + 1}. december 2030 · kl. 12:15` }));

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
    expect(selectEvents([...cards(2), card({ toggleId: null })], sel)).toMatchObject({ complete: false, unreadable: 1, total: 2 });
  });
  test("cancelled events only on request; one id is one row", () => {
    const list = [card(), card(), card({ toggleId: "csaev9", title: "Aflyst: Matinée" })];
    expect(selectEvents(list, sel).total).toBe(1);
    expect(selectEvents(list, { ...sel, includeCancelled: true }).events.map((e) => e.cancelled)).toEqual([false, true]);
  });
  test("no event in the period is an empty list", () => {
    expect(selectEvents(cards(2), { ...sel, from: "2031-01-01", to: "2031-01-02" })).toMatchObject({ total: 0, events: [] });
  });
});
