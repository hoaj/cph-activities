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
  test.each<[string | null, string | null]>([
    ["05 dec 2026 kl. 10:00", "2026-12-05T10:00"],
    ["1. maj 2027 kl. 09:30", "2027-05-01T09:30"],
    ...["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"].map((m, i): [string, string] => [`02 ${m} 2027 kl. 20:00`, `2027-${String(i + 1).padStart(2, "0")}-02T20:00`]),
    ["03. März 2027, 09:00 Uhr", null],
    ["22 jan 2027 12:00", null],
    [null, null],
  ])("%s", (text, start) => {
    expect(shownStart(text)).toBe(start);
  });
});

describe("a scheduled event", () => {
  test("is on a day it lists, with the shown time when the shown date is that day", () => {
    expect(when(series)).toEqual({ ongoing: false, startsAt: "2026-12-05T10:00", endsAt: null, days: ["2026-12-05", "2026-12-12", "2026-12-19"], timeMayDiffer: false });
  });
  test("on a later day of its list the time is another date's, and says so", () => {
    expect(when(series, "2026-12-12")).toMatchObject({ startsAt: "2026-12-12T10:00", endsAt: null, timeMayDiffer: true });
  });
  test("only its last day has an end: Billetto gives no other", () => {
    expect(when(series, "2026-12-19")).toMatchObject({ startsAt: "2026-12-19T10:00", endsAt: null, timeMayDiffer: true });
    const last: Partial<Hit> = { ...series, local_dates: [20261219], starts_at: "19 dec 2026 kl. 10:00" };
    expect(when(last, "2026-12-19")).toMatchObject({ startsAt: "2026-12-19T10:00", endsAt: "2026-12-19T11:30", timeMayDiffer: false });
    expect(when({ ...last, end_time: unix("2026-12-31T16:00:00+01:00") }, "2026-12-19")!.endsAt).toBeNull();
    const matinee: Partial<Hit> = { ...series, local_dates: [20261202, 20261205, 20261206], starts_at: "02 dec 2026 kl. 19:00", end_time: unix("2026-12-06T16:00:00+01:00") };
    expect(when(matinee)).toMatchObject({ startsAt: "2026-12-05T19:00", endsAt: null, days: ["2026-12-02", "2026-12-05", "2026-12-06"] });
    expect(when(matinee, "2026-12-06")).toMatchObject({ startsAt: "2026-12-06T19:00", endsAt: null });
  });
  test("a night's list holds the morning after, which is no night", () => {
    const nights = (local_dates: number[], end: string): Partial<Hit> => ({ ...series, local_dates, starts_at: "05 dec 2026 kl. 22:00", end_time: unix(end) });
    const three = nights([20261205, 20261206, 20261207], "2026-12-07T02:00:00+01:00");
    expect(when(three)).toMatchObject({ days: ["2026-12-05", "2026-12-06"], endsAt: null });
    expect(when({ ...three, local_dates: [20261206, 20261207], starts_at: "06 dec 2026 kl. 22:00" }, "2026-12-06")).toMatchObject({ startsAt: "2026-12-06T22:00", endsAt: "2026-12-07T02:00" });
    expect(when({ ...three, local_dates: [20261207] }, "2026-12-07")).toBeNull();
    expect(when(nights([20261205, 20261206], "2026-12-07T00:00:00+01:00"))!.days).toEqual(["2026-12-05", "2026-12-06"]);
    expect(when(three, "2026-12-07")).toBeNull();
    expect(when(nights([20261205, 20261206, 20261212, 20261213], "2026-12-13T06:00:00+01:00"))!.days).toEqual(["2026-12-05", "2026-12-12"]);
    expect(when(nights([20261205, 20261212, 20261213], "2026-12-13T02:00:00+01:00"))!.days).toEqual(["2026-12-05", "2026-12-12"]);
  });
  test("in summer time", () => {
    const summer: Partial<Hit> = { kind: "scheduled", local_dates: [20270605], starts_at: null, start_time: unix("2027-06-05T10:00:00+02:00"), end_time: unix("2027-06-05T11:30:00+02:00") };
    summer.starts_at = "05 jun 2027 kl. 10:00";
    expect(when(summer, "2027-06-05")).toMatchObject({ startsAt: "2027-06-05T10:00", endsAt: "2027-06-05T11:30" });
  });
  test("a date that is none is left out, and the days come sorted", () => {
    expect(when({ ...series, local_dates: [20261219, 20261399, 20260231, 20261205] })!.days).toEqual(["2026-12-05", "2026-12-19"]);
  });
  test("is not there on a day it does not list, though the series spans it", () => {
    expect(when(series, "2026-12-06")).toBeNull();
    expect(when(series, "2026-12-20")).toBeNull();
  });
  test("in a period it is on the first of its days there; with no end date, on the next", () => {
    expect(when(series, "2026-12-06", "2026-12-31")!.startsAt).toBe("2026-12-12T10:00");
    expect(whenOf({ kind: "regular", local_dates: [], ...series } as Hit, "2026-12-13", undefined, FROM_START)!.startsAt).toBe("2026-12-19T10:00");
  });
  test("with a date text it cannot read, the time is the first date's, and says so", () => {
    expect(when({ ...series, starts_at: "03. März 2027, 09:00 Uhr" })).toMatchObject({ startsAt: "2026-12-05T10:00", timeMayDiffer: true });
  });
  test("with no days at all it is ongoing, not gone", () => {
    for (const local_dates of [[], null, [20261399]]) expect(when({ ...series, local_dates })).toMatchObject({ ongoing: true, days: null });
  });
});

describe("any other kind", () => {
  test("a day's event is that day's", () => {
    expect(when({ start_time: unix("2026-12-05T19:00:00+01:00"), end_time: unix("2026-12-05T21:00:00+01:00") })).toEqual({ ongoing: false, startsAt: "2026-12-05T19:00", endsAt: "2026-12-05T21:00", days: ["2026-12-05"], timeMayDiffer: false });
  });
  test("a night is the evening's, though it has two dates", () => {
    expect(when({ local_dates: [20261205, 20261206], start_time: unix("2026-12-05T22:00:00+01:00"), end_time: unix("2026-12-06T04:00:00+01:00") })!.days).toEqual(["2026-12-05"]);
  });
  test("one date, however long it lasts, is that day's; a period of two days is not", () => {
    const long = { start_time: unix("2026-12-05T00:00:00+01:00"), end_time: unix("2026-12-06T12:00:00+01:00") };
    expect(when({ ...long, local_dates: [20261205] })!.days).toEqual(["2026-12-05"]);
    expect(when({ ...long, local_dates: [20261205, 20261206] })!.days).toBeNull();
    expect(when({ ...long, local_dates: [20261205] })!.ongoing).toBe(false);
  });
  test("a period gives no days: its two dates are only its ends", () => {
    expect(when({ local_dates: [20260913, 20261206], start_time: unix("2026-09-13T13:00:00+02:00"), end_time: unix("2026-12-06T16:00:00+01:00") })).toMatchObject({ ongoing: true, days: null });
    expect(when({ kind: "subscription", local_dates: [20260101, 20271231], start_time: unix("2026-01-01T00:00:00+01:00"), end_time: unix("2027-12-31T00:00:00+01:00") })).toMatchObject({ ongoing: true, days: null });
  });
});
