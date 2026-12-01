import { describe, expect, test } from "bun:test";
import { copenhagen } from "../../src/clock";
import { DAYS, due, today } from "../../src/collect/schedule";
import type { FetchState } from "../../src/store";

const at = (local: string) => Date.parse(`${local}:00+01:00`); // December: Copenhagen is UTC+1
const iso = (local: string) => new Date(at(local)).toISOString();
const S = ["kultunaut"] as const;
const state = (date: string, tried: string, error: string | null = null): FetchState => ({ source: "kultunaut", date, okAt: iso(tried), triedAt: iso(tried), error });
const dates = (states: FetchState[], now: string) => due(states, at(now), S).map((d) => d.date);
const all = (first: number, tried: string, n = DAYS + 1) => Array.from({ length: n }, (_, i) => state(`2026-12-${String(first + i).padStart(2, "0")}`, tried));

test("Copenhagen's clock, in winter and in summer", () => {
  expect(copenhagen("2026-12-05T22:30:00Z")).toBe("2026-12-05T23:30");
  expect(copenhagen("2026-07-05T22:30:00Z")).toBe("2026-07-06T00:30");
});
test("the day lasts until 05:00", () => {
  expect(today(at("2026-12-05T04:59"))).toBe("2026-12-04");
  expect(today(at("2026-12-05T05:00"))).toBe("2026-12-05");
});

describe("due", () => {
  test("at first everything: 14 days and the date after, every source, the earliest first", () => {
    const d = due([], at("2026-12-01T12:00"), ["kultunaut", "billetto"]);
    expect(d).toHaveLength(15 * 2);
    expect(d.slice(0, 3)).toEqual([{ source: "kultunaut", date: "2026-12-01" }, { source: "billetto", date: "2026-12-01" }, { source: "kultunaut", date: "2026-12-02" }]);
    expect(d.at(-1)!.date).toBe("2026-12-15");
  });
  test("a restart in the middle goes on with what is left", () => {
    expect(dates(all(1, "2026-12-01T12:00", 6), "2026-12-01T12:05")).toEqual(["07", "08", "09", "10", "11", "12", "13", "14", "15"].map((d) => `2026-12-${d}`));
  });
  test("nothing when it has all been done since the last of the hours", () => {
    expect(dates(all(1, "2026-12-01T10:01"), "2026-12-01T12:59")).toEqual([]);
  });
  test("every third hour in the daytime: today and tomorrow", () => {
    expect(dates(all(1, "2026-12-01T10:01"), "2026-12-01T13:00")).toEqual(["2026-12-01", "2026-12-02"]);
    expect(dates(all(1, "2026-12-01T22:01", 16), "2026-12-02T02:59")).toEqual([]);
  });
  test("at night: all of them, from the new date on, though the evening's day lasts until 05:00", () => {
    const at3 = dates(all(1, "2026-12-01T22:01"), "2026-12-02T03:00");
    expect(at3).toHaveLength(15);
    expect([at3[0], at3.at(-1)]).toEqual(["2026-12-02", "2026-12-16"]);
  });
  test("at midnight a date is added at the end", () => {
    expect(dates(all(1, "2026-12-01T22:01"), "2026-12-02T00:00")).toEqual(["2026-12-16"]);
  });
  test("a date that failed is tried again at the next hour, not before", () => {
    const states = all(1, "2026-12-01T10:01");
    states[8] = state("2026-12-09", "2026-12-01T10:01", "network");
    expect(dates(states, "2026-12-01T12:59")).toEqual([]);
    expect(dates(states, "2026-12-01T13:00")).toEqual(["2026-12-01", "2026-12-02", "2026-12-09"]);
  });
  test("an answer that was not complete is asked for again as one that was", () => {
    const states = all(1, "2026-12-01T10:01");
    states[8] = state("2026-12-09", "2026-12-01T10:01", "incomplete");
    expect(dates(states, "2026-12-01T13:00")).toEqual(["2026-12-01", "2026-12-02"]);
  });
  test("a server that was off over an hour catches up", () => {
    expect(dates(all(1, "2026-12-01T03:01"), "2026-12-01T14:30")).toEqual(["2026-12-01", "2026-12-02"]);
  });
});
