import { describe, expect, test } from "bun:test";
import { clockOf, isCancelled, pageOf, priceOf, scheduleOf, soldOutOf, toRow, type Card } from "../src/lib/events";

const card = (over: Partial<Card> = {}): Card => ({
  href: "/kalender/planted-aften",
  title: "Live Music - Planted Band",
  calendarLink: "http://www.google.com/calendar/event?action=TEMPLATE&text=x&dates=20301206T180000Z/20301206T210000Z",
  dates: ["2030-12-06"],
  clocks: ["19.00", "22.00"],
  lines: ["Planted Band spiller swing."],
  ...over,
});

describe("time", () => {
  test("the calendar link's UTC times in Copenhagen time, winter and summer", () => {
    expect(scheduleOf(card())).toEqual({ date: "2030-12-06", time: "19:00", endDate: "2030-12-06", endTime: "22:00" });
    expect(scheduleOf(card({ calendarLink: "x&dates=20300705T170000Z/20300705T200000Z" }))).toEqual({ date: "2030-07-05", time: "19:00", endDate: "2030-07-05", endTime: "22:00" });
  });

  test("without the calendar link it reads the shown date and clocks", () => {
    expect(scheduleOf(card({ calendarLink: null }))).toEqual({ date: "2030-12-06", time: "19:00", endDate: "2030-12-06", endTime: "22:00" });
    expect(scheduleOf(card({ calendarLink: null, clocks: ["22.00", "01.00"] }))).toMatchObject({ endDate: "2030-12-07", endTime: "01:00" });
    expect(scheduleOf(card({ calendarLink: null, clocks: [] }))).toEqual({ date: "2030-12-06", time: null, endDate: null, endTime: null });
  });

  test("no date at all is no schedule", () => {
    expect(scheduleOf(card({ calendarLink: "broken", dates: [null], clocks: [] }))).toBeNull();
    expect(scheduleOf(card({ calendarLink: null, dates: ["2030-13-40"] }))).toBeNull();
  });

  test("clocks", () => {
    expect(["19.00", "7:00 PM", "12:00 AM", "25.00", "1.75", "snart"].map(clockOf)).toEqual(["19:00", "19:00", "00:00", null, null, null]);
  });
});

describe("price", () => {
  test("an amount in kroner in the text is the price, with its line", () => {
    expect(priceOf(["Vi starter kl. 20.", "Det koster 30 kr. at være med."])).toEqual({ priceMinDKK: 30, priceMaxDKK: 30, free: false, priceText: "Det koster 30 kr. at være med." });
    expect(priceOf(["Entré 50,- / 75 kr. i døren"])).toMatchObject({ priceMinDKK: 50, priceMaxDKK: 75 });
  });

  test("a clock, a year or a prize with no amount is no price", () => {
    expect(priceOf(["Kom og oplev dem hos os 19-22 hver anden tirsdag.", "Siden 2019 har hun spillet her.", "En pengepræmie til vinderen."])).toEqual({
      priceMinDKK: null,
      priceMaxDKK: null,
      free: null,
      priceText: null,
    });
  });

  test("free only when the text says the entry is free", () => {
    expect(priceOf(["Gratis entré"])).toEqual({ priceMinDKK: 0, priceMaxDKK: 0, free: true, priceText: "Gratis entré" });
    expect(priceOf(["Gratis shots til vinderne"]).free).toBeNull();
  });
});

describe("status", () => {
  test("cancelled and sold out from the title", () => {
    expect(isCancelled("AFLYST: Live Music")).toBe(true);
    expect(isCancelled("Live Music - Aflyst Band")).toBe(false);
    expect(soldOutOf("Pub-Quiz - UDSOLGT")).toBe(true);
    expect(soldOutOf("Live Music")).toBeNull();
  });
});

describe("rows", () => {
  test("the page link is the id and a clean URL; another site's link is none", () => {
    expect(pageOf("/kalender/abc-123?format=ical")).toEqual({ id: "abc-123", url: "https://www.jernbanecafeen.dk/kalender/abc-123" });
    expect(pageOf("https://example.com/kalender/abc")).toBeNull();
    expect(pageOf("/menu")).toBeNull();
  });

  test("a title's stray spaces go; a card with no title, link or date is no row", () => {
    expect(toRow(card({ title: "  Tirsdags   Pub-Quiz " }))?.title).toBe("Tirsdags Pub-Quiz");
    expect(toRow(card({ title: " " }))).toBeNull();
    expect(toRow(card({ href: null }))).toBeNull();
    expect(toRow(card({ calendarLink: null, dates: [] }))).toBeNull();
  });
});
