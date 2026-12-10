import { describe, expect, test } from "bun:test";
import { copenhagen, lastAmount, pairRows, selectEvents, toRow, type Card, type LdEvent } from "../src/lib/events";

// Planted values only.
const ev = (over: Partial<LdEvent> = {}): LdEvent => ({ name: "Planted Ritual", startDate: "2030-12-06T19:00:00+01:00", endDate: "2030-12-06T21:00:00+01:00", ...over });
const card = (over: Partial<Card> = {}): Card => ({ ev: "1", title: "Planted Ritual", day: "6", meta: null, tags: [], price: null, book: null, ...over });
const sel = { today: "2030-12-01", from: "2030-12-01", to: "2030-12-31", includeCancelled: false, limit: 40 };

describe("time", () => {
  test("a stamp becomes Copenhagen's date and clock, summer time too", () => {
    expect(copenhagen("2030-12-06T19:00:00+01:00")).toEqual({ date: "2030-12-06", time: "19:00" });
    expect(copenhagen("2030-06-06T17:00:00Z")).toEqual({ date: "2030-06-06", time: "19:00" });
    expect(copenhagen("2030-12-06T23:30:00Z")).toEqual({ date: "2030-12-07", time: "00:30" });
  });
  test("a bare date has no time; nonsense is null", () => {
    expect(copenhagen("2031-01-16")).toEqual({ date: "2031-01-16", time: null });
    expect(copenhagen("2031-02-30")).toBeNull();
    expect(copenhagen("16 Jan")).toBeNull();
    expect(copenhagen(null)).toBeNull();
  });
});

describe("price", () => {
  test("the amount a price line ends on, the non-member price", () => {
    expect(lastAmount("Members free / 175 DKK")).toBe(175);
    expect(lastAmount("4,076 / 4,795 DKK")).toBe(4795);
    expect(lastAmount("2,750 DKK")).toBe(2750);
    expect(lastAmount("Sign up")).toBeNull();
    expect(lastAmount(null)).toBeNull();
  });
  test("the JSON-LD offer beats the card's line", () => {
    expect(toRow(ev({ offers: [{ price: 4499 }] }), card({ price: "Early bird 3,999 / 4,499 DKK" }))?.priceDKK).toBe(4499);
  });
  test("free only when open to all; members-only is not free", () => {
    expect(toRow(ev(), card({ price: "Free" }))).toMatchObject({ free: true, priceDKK: null });
    expect(toRow(ev(), card({ price: "Free · members only" }))).toMatchObject({ free: null, priceDKK: null });
    expect(toRow(ev(), card({ price: "Pay at the café" }))).toMatchObject({ free: null, priceDKK: null });
  });
});

describe("status", () => {
  test("sold out from the offer, cancelled or postponed from the event status", () => {
    expect(toRow(ev({ offers: { availability: "https://schema.org/SoldOut" } }), card())?.soldOut).toBe(true);
    expect(toRow(ev({ eventStatus: "https://schema.org/EventPostponed" }), card())?.cancelled).toBe(true);
    expect(toRow(ev(), card())).toMatchObject({ soldOut: false, cancelled: false });
  });
  test("a link that is no web address is no ticket link", () => {
    expect(toRow(ev({ offers: [{ url: "javascript:void(0)" }] }), card({ book: "#rwo-e-1" }))?.ticketUrl).toBeNull();
  });
});

describe("pairing", () => {
  test("by title and day, in page order, tolerating curled dashes and quotes", () => {
    const { rows, unreadable } = pairRows(
      [ev({ name: "Massage – Day" }), ev({ name: "Massage – Day", startDate: "2030-12-13T10:00:00+01:00" })],
      [card({ ev: "7", title: "Massage - Day", day: "13" }), card({ ev: "6", title: "Massage - Day", day: "6" })],
    );
    expect(unreadable).toBe(0);
    expect(rows.map((r) => [r.id, r.date])).toEqual([["6", "2030-12-06"], ["7", "2030-12-13"]]);
  });
  test("a card on another day is no partner", () => {
    expect(pairRows([ev()], [card({ day: "7" })])).toMatchObject({ rows: [], unreadable: 2 });
  });
  test("a card without its id makes no row", () => {
    expect(pairRows([ev()], [card({ ev: null })])).toMatchObject({ rows: [], unreadable: 2 });
  });
});

describe("selection", () => {
  test("by start date, soonest first, the same id once", () => {
    const events = [ev({ name: "B", startDate: "2030-12-09T10:00:00+01:00" }), ev({ name: "A" }), ev({ name: "C", startDate: "2031-01-02T10:00:00+01:00" })];
    const cards = [card({ ev: "2", title: "B", day: "9" }), card({ ev: "1", title: "A" }), card({ ev: "3", title: "C", day: "2" })];
    const out = selectEvents(events, cards, sel);
    expect(out.events.map((e) => e.title)).toEqual(["A", "B"]);
    expect(out.complete).toBe(true);
    expect(selectEvents([ev(), ev()], [card(), card()], sel).total).toBe(1);
  });
  test("the limit cuts the list and says so", () => {
    const out = selectEvents([ev(), ev({ name: "B" })], [card(), card({ ev: "2", title: "B" })], { ...sel, limit: 1 });
    expect(out).toMatchObject({ total: 2, complete: false });
    expect(out.events).toHaveLength(1);
  });
  test("a past search reaching before the page's oldest event is not complete; one from today is", () => {
    expect(selectEvents([ev()], [card()], { ...sel, today: "2030-12-10", from: "2030-12-01" }).complete).toBe(false);
    expect(selectEvents([ev()], [card()], { ...sel, today: "2030-12-01", from: "2030-12-01" }).complete).toBe(true);
    // the page keeps events that have started, so a period from today after one is complete
    expect(selectEvents([ev()], [card()], { ...sel, today: "2030-12-10", from: "2030-12-10" }).complete).toBe(true);
  });
});
