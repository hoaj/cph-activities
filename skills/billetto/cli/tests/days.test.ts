import { describe, expect, test } from "bun:test";
import { shownStart, whenOf, type Hit } from "../src/lib/days";

// Values are planted.
const unix = (iso: string) => Date.parse(iso) / 1000;
const FROM = "2026-12-05";
const FROM_START = unix("2026-12-05T00:00:00+01:00");
const when = (h: Partial<Hit>, from = FROM, to: string | undefined = from) => whenOf({ kind: "regular", local_dates: [20261205], ...h }, from, to, FROM_START);
const series: Partial<Hit> = {
  kind: "scheduled", local_dates: [20261205, 20261212, 20261219], starts_at: "05 dec 2026 kl. 10:00",
  start_time: unix("2026-02-07T10:00:00+01:00"), end_time: unix("2026-12-19T11:30:00+01:00"),
};

describe("shownStart", () => {
  test.each([
    ["05 dec 2026 kl. 10:00", "2026-12-05T10:00"],
    ["1. maj 2027 kl. 09:30", "2027-05-01T09:30"],
    ["03. März 2027, 09:00 Uhr", null],
    ["22 jan 2027 12:00", null],
    [null, null],
  ])("%s", (text, start) => {
    expect(shownStart(text)).toBe(start);
  });
});

describe("a scheduled event", () => {
  test("is on a day it lists, with the shown time when the shown date is that day", () => {
    expect(when(series)).toEqual({ ongoing: false, startsAt: "2026-12-05T10:00", endsAt: "2026-12-05T11:30", days: ["2026-12-05", "2026-12-12", "2026-12-19"], timeMayDiffer: false });
  });
  test("on a later day of its list the time is another date's, and says so", () => {
    expect(when(series, "2026-12-12")).toMatchObject({ startsAt: "2026-12-12T10:00", endsAt: "2026-12-12T11:30", timeMayDiffer: true });
  });
  test("is not there on a day it does not list, though the series spans it", () => {
    expect(when(series, "2026-12-06")).toBeNull();
    expect(when(series, "2026-12-20")).toBeNull();
  });
  test("in a period it is on the first of its days there; with no end date, on the next", () => {
    expect(when(series, "2026-12-06", "2026-12-31")!.startsAt).toBe("2026-12-12T10:00");
    expect(whenOf({ kind: "regular", local_dates: [], ...series } as Hit, "2026-12-13", undefined, FROM_START)!.startsAt).toBe("2026-12-19T10:00");
  });
  test("an end before the start is the next morning's", () => {
    expect(when({ ...series, starts_at: "05 dec 2026 kl. 22:00", end_time: unix("2026-12-20T02:00:00+01:00") })!.endsAt).toBe("2026-12-06T02:00");
    expect(when({ ...series, starts_at: "31 dec 2026 kl. 22:00", local_dates: [20261231], end_time: unix("2027-01-01T02:00:00+01:00") }, "2026-12-31")!.endsAt).toBe("2027-01-01T02:00");
  });
  test("with a date text it cannot read, the time is the first date's, and says so", () => {
    expect(when({ ...series, starts_at: "03. März 2027, 09:00 Uhr" })).toMatchObject({ startsAt: "2026-12-05T10:00", timeMayDiffer: true });
  });
  test("with no days at all it is nowhere", () => {
    expect(when({ ...series, local_dates: [] })).toBeNull();
  });
});

describe("any other kind", () => {
  test("a day's event is that day's", () => {
    expect(when({ start_time: unix("2026-12-05T19:00:00+01:00"), end_time: unix("2026-12-05T21:00:00+01:00") })).toEqual({ ongoing: false, startsAt: "2026-12-05T19:00", endsAt: "2026-12-05T21:00", days: ["2026-12-05"], timeMayDiffer: false });
  });
  test("a night is the evening's, though it has two dates", () => {
    expect(when({ local_dates: [20261205, 20261206], start_time: unix("2026-12-05T22:00:00+01:00"), end_time: unix("2026-12-06T04:00:00+01:00") })!.days).toEqual(["2026-12-05"]);
  });
  test("a period gives no days: its two dates are only its ends", () => {
    expect(when({ local_dates: [20260913, 20261206], start_time: unix("2026-09-13T13:00:00+02:00"), end_time: unix("2026-12-06T16:00:00+01:00") })).toMatchObject({ ongoing: true, days: null });
    expect(when({ kind: "subscription", local_dates: [20260101, 20271231], start_time: unix("2026-01-01T00:00:00+01:00"), end_time: unix("2027-12-31T00:00:00+01:00") })).toMatchObject({ ongoing: true, days: null });
  });
});
