import { describe, expect, test } from "bun:test";
import { groupSlots, normaliseTitle } from "../src/lib/slots";

const hit = (title: string, venue: string | null, startsAt: string | null, endsAt: string | null, extra: Record<string, unknown> = {}): any => ({ title, venue, startsAt, endsAt, ...extra });

describe("normaliseTitle", () => {
  test("lower case, no punctuation, single spaces", () => {
    expect(normaliseTitle("  Kom og prøv  spillet: Patata - Game On 2026! ")).toBe("kom og prøv spillet patata game on 2026");
  });
});

describe("groupSlots", () => {
  test("slots of one event on one day become one row with sorted times", () => {
    const out = groupSlots([
      hit("Patata - Game On", "Hall", "2026-11-21T11:30", "2026-11-21T12:00", { id: "b" }),
      hit("Patata - Game On", "Hall", "2026-11-21T11:00", "2026-11-21T11:30", { id: "a" }),
      hit("patata game on", "Hall", "2026-11-21T12:00", "2026-11-21T12:30", { id: "c" }),
    ]);
    expect(out).toEqual([{ title: "Patata - Game On", venue: "Hall", startsAt: "2026-11-21T11:00", endsAt: "2026-11-21T12:30", id: "b", times: ["11:00", "11:30", "12:00"], slots: 3 }]);
  });
  test("a single hit gets one time and one slot", () => {
    expect(groupSlots([hit("A", null, "2026-11-21T19:00", "2026-11-21T21:00")])).toEqual([hit("A", null, "2026-11-21T19:00", "2026-11-21T21:00", { times: ["19:00"], slots: 1 })]);
  });
  test("same title at another venue stays apart; two null venues group", () => {
    expect(groupSlots([hit("A", "X", "2026-11-21T10:00", null), hit("A", "Y", "2026-11-21T10:00", null)])).toHaveLength(2);
    expect(groupSlots([hit("A", null, "2026-11-21T10:00", null), hit("A", null, "2026-11-21T11:00", null)])).toHaveLength(1);
    expect(groupSlots([hit("A", null, "2026-11-21T10:00", null), hit("A", "X", "2026-11-21T11:00", null)])).toHaveLength(2);
  });
  test("same title on another day stays apart", () => {
    const out = groupSlots([hit("A", "X", "2026-11-21T10:00", null), hit("A", "X", "2026-11-22T10:00", null)]);
    expect(out.map((e) => e.slots)).toEqual([1, 1]);
  });
  test("an event with no start time has no times", () => {
    expect(groupSlots([hit("A", "X", null, null)])).toEqual([hit("A", "X", null, null, { times: [], slots: 1 })]);
  });
});

test("slots of one event are sold out only when every one of them is", () => {
  const slot = (startsAt: string, soldOut: boolean) => ({ title: "Planted", venue: "Huset", startsAt, endsAt: null, soldOut });
  expect(groupSlots([slot("2026-12-05T11:00", true), slot("2026-12-05T12:00", false)])).toMatchObject([{ soldOut: false, slots: 2 }]);
  expect(groupSlots([slot("2026-12-05T11:00", true), slot("2026-12-05T12:00", true)])).toMatchObject([{ soldOut: true }]);
});

test("slots of one event share their days, point and text, and an uncertain time makes the group's uncertain", () => {
  const regular = { title: "Planted", venue: "Huset", startsAt: "2026-12-05T10:00", endsAt: null, days: ["2026-12-05"], timeMayDiffer: false, soldOut: true, onSale: false, point: null, text: null };
  const series = { ...regular, startsAt: "2026-12-05T14:00", days: ["2026-12-05", "2026-12-12"], timeMayDiffer: true, soldOut: false, onSale: true, point: { lat: 55.68, lng: 12.57 }, text: "Planted text" };
  for (const hits of [[regular, series], [series, regular]])
    expect(groupSlots(hits)).toMatchObject([{ times: ["10:00", "14:00"], days: ["2026-12-05", "2026-12-12"], timeMayDiffer: true, soldOut: false, onSale: true, point: { lat: 55.68, lng: 12.57 }, text: "Planted text" }]);
});

test("a group has no end when its last slot has none", () => {
  const slot = (start: string, end: string | null) => ({ title: "Planted", venue: "Huset", startsAt: `2026-12-05T${start}`, endsAt: end && `2026-12-05T${end}` });
  expect(groupSlots([slot("10:00", "11:00"), slot("20:00", null)])[0]!.endsAt).toBeNull();
  expect(groupSlots([slot("10:00", null), slot("20:00", "21:00")])[0]!.endsAt).toBe("2026-12-05T21:00");
});
