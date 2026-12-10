import { describe, expect, test } from "bun:test";
import { clockOf, isCancelled, pageOf, priceOf, scheduleOf, selectEvents, soldOutOf, ticketUrlOf, toRow, type Card } from "../src/lib/events";

const card = (over: Partial<Card> = {}): Card => ({
  href: "/upcoming-events/test-club-dec-6th",
  title: "Test Club",
  calendarLink: "http://www.google.com/calendar/event?action=TEMPLATE&text=x&dates=20301206T160000Z/20301206T180000Z",
  dates: ["2030-12-06"],
  clocks: ["5:00 PM", "7:00 PM"],
  lines: ["Every second Friday we meet at the test place.", "Free entry, no sign-up needed."],
  links: [],
  ...over,
});
const sel = { today: "2030-12-01", from: "2030-12-01", to: "2030-12-31", includeCancelled: false, limit: 40 };

describe("time", () => {
  test("the calendar link's UTC start and end, in Copenhagen time", () => {
    expect(scheduleOf(card())).toEqual({ date: "2030-12-06", time: "17:00", endDate: "2030-12-06", endTime: "19:00" });
  });

  test("summer time comes from the date", () => {
    expect(scheduleOf(card({ calendarLink: "x&dates=20300705T150000Z/20300705T170000Z" }))).toEqual({ date: "2030-07-05", time: "17:00", endDate: "2030-07-05", endTime: "19:00" });
  });

  test("an event past midnight ends the next day", () => {
    expect(scheduleOf(card({ calendarLink: "x&dates=20301206T200000Z/20301207T010000Z" }))).toEqual({ date: "2030-12-06", time: "21:00", endDate: "2030-12-07", endTime: "02:00" });
    expect(scheduleOf(card({ calendarLink: null, clocks: ["9:00 PM", "2:00 AM"] }))).toMatchObject({ endDate: "2030-12-07", endTime: "02:00" });
  });

  test("without the calendar link it reads the shown date and clocks (with the page's narrow space)", () => {
    expect(scheduleOf(card({ calendarLink: null }))).toEqual({ date: "2030-12-06", time: "17:00", endDate: "2030-12-06", endTime: "19:00" });
    expect(scheduleOf(card({ calendarLink: null, clocks: [] }))).toEqual({ date: "2030-12-06", time: null, endDate: null, endTime: null });
  });

  test("no date at all is no schedule", () => {
    expect(scheduleOf(card({ calendarLink: "broken", dates: [null], clocks: [] }))).toBeNull();
    expect(scheduleOf(card({ calendarLink: null, dates: ["2030-13-40"] }))).toBeNull();
  });

  test("clocks", () => {
    expect(["12:00 AM", "12:30 PM", "5:30 PM", "17.15", "25:00", "1:75", "soon"].map(clockOf)).toEqual(["00:00", "12:30", "17:30", "17:15", null, null, null]);
  });
});

describe("price", () => {
  test("an amount in kroner is a price, and its line the text", () => {
    expect(priceOf(["Bring a book.", "Entry: 50 kr, members 30,-"])).toEqual({ priceMinDKK: 30, priceMaxDKK: 50, free: false, priceText: "Entry: 50 kr, members 30,-" });
  });

  test("free only when the excerpt says the event is free, not a free part of it", () => {
    expect(priceOf(["Free entry, no sign-up needed."])).toEqual({ priceMinDKK: 0, priceMaxDKK: 0, free: true, priceText: "Free entry, no sign-up needed." });
    expect(priceOf(["Free entry before 18:00"])).toMatchObject({ free: null, priceMinDKK: null, priceText: "Free entry before 18:00" });
  });

  test("no stated price leaves every value null; a clock or a bare number is no amount", () => {
    expect(priceOf(["Every second Friday at 17.00, up to 20 people."])).toEqual({ priceMinDKK: null, priceMaxDKK: null, free: null, priceText: null });
    expect(priceOf([])).toEqual({ priceMinDKK: null, priceMaxDKK: null, free: null, priceText: null });
  });
});

describe("status and links", () => {
  test("cancelled from the title", () => {
    expect(isCancelled("Cancelled: Test Club")).toBe(true);
    expect(isCancelled("AFLYST Test Club")).toBe(true);
    expect(isCancelled("Test Club")).toBe(false);
  });

  test("sold out only from the title or a line of its own", () => {
    expect(soldOutOf("Test Club - Fully booked", [])).toBe(true);
    expect(soldOutOf("Test Club", ["Sold out!"])).toBe(true);
    expect(soldOutOf("Test Club", ["Last time it sold out fast."])).toBeNull();
  });

  test("the ticket link is a ticket seller's, kept as a string", () => {
    expect(ticketUrlOf(["/info", "https://www.instagram.com/x", "https://billetto.dk/e/x"])).toBe("https://billetto.dk/e/x");
    expect(ticketUrlOf(["/info", null, "not a url"])).toBeNull();
  });

  test("the event's page and id", () => {
    expect(pageOf("/upcoming-events/test-club-dec-6th")).toEqual({ id: "test-club-dec-6th", url: "https://www.thepondcph.com/upcoming-events/test-club-dec-6th" });
    expect(pageOf("/upcoming-events/test-club?format=ical")).toEqual({ id: "test-club", url: "https://www.thepondcph.com/upcoming-events/test-club" });
    expect(pageOf("https://example.test/upcoming-events/x")).toBeNull();
    expect(pageOf("/about")).toBeNull();
    expect(pageOf(null)).toBeNull();
  });
});

describe("rows and selection", () => {
  test("a whole row", () => {
    expect(toRow(card())).toEqual({
      id: "test-club-dec-6th",
      title: "Test Club",
      date: "2030-12-06",
      time: "17:00",
      endDate: "2030-12-06",
      endTime: "19:00",
      venue: "The Pond",
      address: "Poppelgade 6, 2200 København N",
      area: "cph",
      priceMinDKK: 0,
      priceMaxDKK: 0,
      free: true,
      priceText: "Free entry, no sign-up needed.",
      soldOut: null,
      cancelled: false,
      url: "https://www.thepondcph.com/upcoming-events/test-club-dec-6th",
      ticketUrl: null,
      description: "Every second Friday we meet at the test place. Free entry, no sign-up needed.",
    });
  });

  test("a card with no excerpt is still a row, with nulls", () => {
    expect(toRow(card({ lines: null }))).toMatchObject({ description: null, priceMinDKK: null, free: null, priceText: null, soldOut: null });
  });

  test("a card with no title, link or date is unreadable, and the rest still come back", () => {
    const out = selectEvents([card(), card({ title: null }), card({ href: null }), card({ calendarLink: null, dates: [], clocks: [] })], sel);
    expect(out.total).toBe(1);
    expect(out.unreadable).toBe(3);
    expect(out.complete).toBe(false);
  });

  test("filters on date and cancelled, soonest first", () => {
    const a = card({ href: "/upcoming-events/a" });
    const b = card({ href: "/upcoming-events/b", calendarLink: "x&dates=20301213T120000Z/20301213T140000Z" });
    const c = card({ href: "/upcoming-events/c", title: "Cancelled: Test Club" });
    const early = card({ href: "/upcoming-events/e", calendarLink: "x&dates=20301206T120000Z/20301206T140000Z" });
    const ids = (over: Partial<typeof sel>) => selectEvents([b, a, c, early], { ...sel, ...over }).events.map((e) => e.id);
    expect(ids({})).toEqual(["e", "a", "b"]);
    expect(ids({ includeCancelled: true })).toContain("c");
    expect(ids({ from: "2030-12-10" })).toEqual(["b"]);
    expect(ids({ to: "2030-12-06" })).toEqual(["e", "a"]);
  });

  test("the limit cuts the list and says so", () => {
    const many = [1, 2, 3].map((n) => card({ href: `/upcoming-events/n${n}` }));
    const out = selectEvents(many, { ...sel, limit: 2 });
    expect(out.total).toBe(3);
    expect(out.events).toHaveLength(2);
    expect(out.complete).toBe(false);
  });

  test("a past search reaching before the page's oldest card is not complete; a coming one is", () => {
    expect(selectEvents([card()], { ...sel, from: "2030-11-01" }).complete).toBe(false);
    expect(selectEvents([card()], sel).complete).toBe(true);
  });

  test("an event that has started stays a row: the page keeps it among its past events", () => {
    const out = selectEvents([card()], { ...sel, today: "2030-12-06", from: "2030-12-06", to: "2030-12-06" });
    expect(out.total).toBe(1);
    expect(out.complete).toBe(true);
  });

  test("the same card twice is one row", () => {
    expect(selectEvents([card(), card()], sel).total).toBe(1);
  });
});
