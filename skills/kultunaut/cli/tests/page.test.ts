import { describe, expect, test } from "bun:test";
import { eventId, pageText, parsePrice, pointOf } from "../src/lib/page";

describe("parsePrice: the page's own Entré line", () => {
  const cases: [string, unknown][] = [
    ["Entré: 235 kr", { text: "235 kr", minDKK: 235, maxDKK: 235, free: false }],
    ["Entré: 195-395 kr", { text: "195-395 kr", minDKK: 195, maxDKK: 395, free: false }],
    ["Entré: 205 kr + evt. gebyr", { text: "205 kr + evt. gebyr", minDKK: 205, maxDKK: 205, free: false }],
    ["Entré: Børn/Unge: 75 kr, Løssalg: 155 kr, Særrabat til voksne: 105 kr", { text: "Børn/Unge: 75 kr, Løssalg: 155 kr, Særrabat til voksne: 105 kr", minDKK: 75, maxDKK: 155, free: false }],
    ["Entré: 1.250 kr", { text: "1.250 kr", minDKK: 1250, maxDKK: 1250, free: false }],
    ["Entré: 99,50 kr.", { text: "99,50 kr.", minDKK: 99.5, maxDKK: 99.5, free: false }],
    ["Entré: Gratis", { text: "Gratis", minDKK: 0, maxDKK: 0, free: true }],
    ["Entré: Fri entré", { text: "Fri entré", minDKK: 0, maxDKK: 0, free: true }],
    ["Entré: Voksne 120 kr, børn gratis", { text: "Voksne 120 kr, børn gratis", minDKK: 120, maxDKK: 120, free: false }],
    ["Entré: Gratis for medlemmer", { text: "Gratis for medlemmer", minDKK: null, maxDKK: null, free: null }],
    ["Entré: Se hjemmesiden", { text: "Se hjemmesiden", minDKK: null, maxDKK: null, free: null }],
    ["Entré: 12 år: 60 kr", { text: "12 år: 60 kr", minDKK: 60, maxDKK: 60, free: false }],
    // what one visitor can't buy a ticket for alone: a group's or a companion's price, a surcharge
    ["Entré: Børn/Unge: 195-555 kr, Gruppe, Voksen: 225-585 kr, Løssalg: 265-625 kr, Prisforhøjelse, særlige dage: 60 kr", { text: "Børn/Unge: 195-555 kr, Gruppe, Voksen: 225-585 kr, Løssalg: 265-625 kr, Prisforhøjelse, særlige dage: 60 kr", minDKK: 195, maxDKK: 625, free: false }],
    ["Entré: Børn/Unge: 180 kr, Gruppe, Børn/Unge: 70 kr, Ledsager til Gruppe, Børn/Unge: 150 kr, Løssalg: 250 kr", { text: "Børn/Unge: 180 kr, Gruppe, Børn/Unge: 70 kr, Ledsager til Gruppe, Børn/Unge: 150 kr, Løssalg: 250 kr", minDKK: 180, maxDKK: 250, free: false }],
    ["Entré: Gruppe, Voksen: 210 kr", { text: "Gruppe, Voksen: 210 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré", null],
  ];
  for (const [line, want] of cases) test(line, () => expect(parsePrice(["Andet", line])).toEqual(want as any));
  test("no such line", () => expect(parsePrice([])).toBeNull());
  test("a sentence that begins with the word is not the line", () => expect(parsePrice(["Entré betales i døren"])).toBeNull());
});

test("the text ends before the price line and the other dates", () => {
  const lines = ["Kort om det.", "Resten, skriv til a.b@example.dk.", "Entré: 195-395 kr", "Andre tidspunkter", "1. december 2026, kl. 19.30-22.30"];
  expect(pageText(lines, ["Andre tidspunkter", "1. december 2026, kl. 19.30-22.30"])).toBe("Kort om det.\nResten, skriv til [e-mail].");
  expect(pageText(["Kort om det."], [])).toBe("Kort om det.");
  expect(pageText([], [])).toBeNull();
});

test("the point", () => {
  expect(pointOf(["Lat: 55.6734", "Lon: 12.5827"])).toEqual({ lat: 55.6734, lng: 12.5827 });
  expect(pointOf(["Lat:", "Lon:"])).toBeNull();
  expect(pointOf(["Lat: 0", "Lon: 0"])).toBeNull();
  expect(pointOf([])).toBeNull();
});

test("the id, from a page or on its own", () => {
  expect(eventId("20497565")).toBe("20497565");
  expect(eventId("https://www.kultunaut.dk/perl/arrmore/type-nynaut?ArrNr=20497565")).toBe("20497565");
  expect(eventId("/perl/arrmore/type-nynaut?tmplid=arrmore&ArrNr=20497565")).toBe("20497565");
  expect(eventId("https://example.com/perl/arrmore/type-nynaut?ArrNr=1")).toBeNull();
  expect(eventId("https://www.kultunaut.dk/perl/arrlist/type-nynaut?ArrNr=1")).toBeNull();
  expect(eventId("abc")).toBeNull();
});
