import { expect, test } from "bun:test";
import { addressOf, daysOf, parsePrice, wholeText } from "../src/lib/page";

test("the days: the calendar's, else the date shown; a period is none", () => {
  const at = (hour_start: string, hour_end: string) => ({ date: { hour_start, hour_end } });
  expect(daysOf({ "2026-12-05": [at("10:00", "11:00"), at("13:00", "14:00")], "2026-12-06": [at("10:00", "")] }, null)).toEqual([
    { date: "2026-12-05", time: "10:00", endTime: "11:00" },
    { date: "2026-12-05", time: "13:00", endTime: "14:00" },
    { date: "2026-12-06", time: "10:00", endTime: null },
  ]);
  for (const none of [[], {}, null, undefined]) {
    expect(daysOf(none, "Lør. 05. dec. 2026 Kl. 10 - 16")).toEqual([{ date: "2026-12-05", time: "10:00", endTime: "16:00" }]);
    expect(daysOf(none, "01.10.2026 - 28.02.2027Kl. 10 - 17")).toEqual([]);
    expect(daysOf(none, null)).toEqual([]);
  }
});

test("the price: one line, or one per kind of ticket", () => {
  expect(parsePrice("Gratis")).toEqual({ text: "Gratis", minDKK: 0, maxDKK: 0, free: true });
  expect(parsePrice("100 kr.")).toEqual({ text: "100 kr.", minDKK: 100, maxDKK: 100, free: false });
  expect(parsePrice("1.250,50 kr.")).toMatchObject({ minDKK: 1250.5, maxDKK: 1250.5 });
  expect(parsePrice(["Voksne: 90 kr.", "3-12 år: 35 kr."])).toEqual({ text: "Voksne: 90 kr., 3-12 år: 35 kr.", minDKK: 35, maxDKK: 90, free: false });
  expect(parsePrice(["Medlemmer: Gratis", "Sæsonmedlemskab: 60 kr."])).toMatchObject({ minDKK: 0, maxDKK: 60, free: false });
  expect(parsePrice("Se hjemmesiden")).toEqual({ text: "Se hjemmesiden", minDKK: null, maxDKK: null, free: null });
  expect(parsePrice("Skriv til a.b@example.dk")!.text).toBe("Skriv til [e-mail]");
  for (const none of ["", null, undefined, [], [""]]) expect(parsePrice(none)).toBeNull();
});

test("the address", () => {
  expect(addressOf(["Valgårdsvej 4"], "2500", "Valby")).toBe("Valgårdsvej 4, 2500 Valby");
  expect(addressOf(["Valgårdsvej 4-8", "4. sal"], "2500", null)).toBe("Valgårdsvej 4-8, 4. sal, 2500");
  expect(addressOf([], "2500", "Valby")).toBeNull();
});

test("the whole text", () => {
  expect(wholeText("Teaser.", "Skriv til a.b@example.dk.")).toBe("Teaser.\nSkriv til [e-mail].");
  expect(wholeText(null, null)).toBeNull();
});
