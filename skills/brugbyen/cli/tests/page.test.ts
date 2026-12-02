import { expect, test } from "bun:test";
import { addressOf, daysOf, homeOf, parsePrice, wholeText } from "../src/lib/page";
import site from "../src/site";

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
  expect(parsePrice("149.00 kr.")).toMatchObject({ minDKK: 149, maxDKK: 149, free: false });
  expect(parsePrice("75-150 kr.")).toMatchObject({ minDKK: 75, maxDKK: 150 });
  for (const v of [["Voksne: 90 kr.", "3-12 år: 35 kr."], { "0": "Voksne: 90 kr.", "1": "3-12 år: 35 kr." }]) expect(parsePrice(v)).toEqual({ text: "Voksne: 90 kr., 3-12 år: 35 kr.", minDKK: 35, maxDKK: 90, free: false });
  expect(parsePrice(["Gratis", "Gratis"])).toMatchObject({ minDKK: 0, free: true });
  // not understood in every part: no numbers rather than wrong ones
  const unclear = ["Se hjemmesiden", "12,5 kr.", "1 250 kr.", "50/75 kr.", "Gratis for medlemmer", "Børn: Gratis", "Ikke gratis", "Voksne: 90 kr. (+ gebyr 10 kr.)", "Forsalg (+ gebyr) 120 kr.", "Full term (16 weeks) 2240 kr."];
  for (const l of [...unclear, ["Børn: Gratis", "Voksne: Se hjemmeside"], ["Medlemmer: Gratis", "Øvrige: 50 kr."], ["100 kr.", "Ledsager: Gratis"], ["Gratis", "50 kr."]]) expect(parsePrice(l)).toMatchObject({ minDKK: null, maxDKK: null, free: null });
  expect(parsePrice("Skriv til a.b@example.dk eller 12 34 56 78")!.text).toBe("Skriv til [e-mail] eller [telefon]");
  for (const none of ["", null, undefined, [], [""]]) expect(parsePrice(none)).toBeNull();
});

test("the address", () => {
  expect(addressOf(["Valgårdsvej 4"], "2500", "Valby")).toBe("Valgårdsvej 4, 2500 Valby");
  expect(addressOf(["Valgårdsvej 4-8", "4. sal"], "2500", null)).toBe("Valgårdsvej 4-8, 4. sal, 2500");
  expect(addressOf([], "2500", "Valby")).toBeNull();
  // the street in the place's heading: "Copenhagen Visitor Service, Vesterbrogade 4B"
  expect(addressOf([], "1620", "København V", "Planted Service, Vesterbrogade 4B")).toBe("Vesterbrogade 4B, 1620 København V");
  expect(addressOf([], "2500", "Valby", "Planted Hus, Sal 2 og 3, Valgårdsvej 4-8")).toBe("Valgårdsvej 4-8, 2500 Valby");
  expect(addressOf([], "1620", "København V", "Planted Service, Vesterbrogade 4B, st.")).toBe("Vesterbrogade 4B, st., 1620 København V");
  expect(addressOf([], "1620", "København V", "Vesterbrogade 4B")).toBe("Vesterbrogade 4B, 1620 København V");
  expect(addressOf([], "1620", "København V", "Kontaktcentret, Vesterbrogade 4B")).toBe("Vesterbrogade 4B, 1620 København V");
  expect(addressOf([], "2500", "Valby", "Planted Hus, Vesterbrogade 4B, Studio 2")).toBe("Vesterbrogade 4B, 2500 Valby");
  expect(addressOf([], "2500", "Valby", "Planted Hus, Vesterbrogade 4B, Valby")).toBe("Vesterbrogade 4B, 2500 Valby");
  expect(addressOf([], "2500", "Valby", "Planted Hus, Vesterbrogade 4B, 2. sal")).toBe("Vesterbrogade 4B, 2. sal, 2500 Valby");
  expect(addressOf([], "1620", "København V", "Vesterbrogade 4B, st.")).toBe("Vesterbrogade 4B, st., 1620 København V");
  expect(addressOf([], "2500", "Valby", "Planted Hus, Vesterbrogade 4B, 2500")).toBe("Vesterbrogade 4B, 2500 Valby");
  for (const heading of ["Planted Hus", "Planted Hus, Valby", "Planted Hus, 2. sal", "Kontaktperson, Planted Person 12", "Kontakt, Planted Person 12", "Kontakt: Planted, Tlf 33123456", "Planted Hus, Sal 2", "Planted Hus, Lokale 3", "Planted Hus, Scene 1", "Planted Hus, kantine 2", "Planted Hus, Mødesal 2", "Planted Hus, Tlf 33123456", "Planted Hus, Valby 25000"]) expect([heading, addressOf([], "2500", "Valby", heading)]).toEqual([heading, null]);
  expect(addressOf(["Valgårdsvej 4"], "2500", "Valby", "Planted Hus, Vesterbrogade 4B")).toBe("Valgårdsvej 4, 2500 Valby");
});

test("the whole text", () => {
  expect(wholeText("Teaser.", "Skriv til a.b@example.dk.")).toBe("Teaser.\nSkriv til [e-mail].");
  expect(wholeText(null, null)).toBeNull();
});

test("the organiser's own page: a web address on another site", () => {
  expect(homeOf("https://www.planted.example/b/sangcafe-1", site.origin)).toBe("https://www.planted.example/b/sangcafe-1");
  for (const href of [null, "", "/det-sker/x", site.origin + "/det-sker/x", "mailto:a@b.dk", "javascript:alert(1)", "https://"]) expect([href, homeOf(href, site.origin)]).toEqual([href, null]);
});
