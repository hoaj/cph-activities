import { describe, expect, test } from "bun:test";
import { eventId, homeOf, pageText, parsePrice, pointOf } from "../src/lib/page";
import site from "../src/site";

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
    ["Fri entré", { text: "Fri entré", minDKK: 0, maxDKK: 0, free: true }],
    ["Gratis", { text: "Gratis", minDKK: 0, maxDKK: 0, free: true }],
    ["Entré: 120.00 kr", { text: "120.00 kr", minDKK: 120, maxDKK: 120, free: false }],
    // not understood in every part: no numbers rather than wrong ones
    ["Entré: 1 250 kr", { text: "1 250 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: 60/80 kr", { text: "60/80 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: 60, 80 og 100 kr", { text: "60, 80 og 100 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: 100 til 150 kroner", { text: "100 til 150 kroner", minDKK: null, maxDKK: null, free: null }],
    ["Entré: Kr. 120,00", { text: "Kr. 120,00", minDKK: null, maxDKK: null, free: null }],
    ["Entré: DKK 150", { text: "DKK 150", minDKK: null, maxDKK: null, free: null }],
    ["Entré: 205 kr + 10 kr. gebyr", { text: "205 kr + 10 kr. gebyr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: Løssalg: 120 kr, Rabat: 20 kr", { text: "Løssalg: 120 kr, Rabat: 20 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: Grupper (10+): 60 kr, Løssalg: 100 kr", { text: "Grupper (10+): 60 kr, Løssalg: 100 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: Børn/Unge, Gruppe: 70 kr, Løssalg: 150 kr", { text: "Børn/Unge, Gruppe: 70 kr, Løssalg: 150 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: Løssalg: 100 kr (gruppe 50 kr)", { text: "Løssalg: 100 kr (gruppe 50 kr)", minDKK: null, maxDKK: null, free: null }],
    ["Entré: Voksne: 205 kr + evt. gebyr, Børn: 105 kr + evt. gebyr", { text: "Voksne: 205 kr + evt. gebyr, Børn: 105 kr + evt. gebyr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: 100 kr (inkl. 10 kr gebyr)", { text: "100 kr (inkl. 10 kr gebyr)", minDKK: null, maxDKK: null, free: null }],
    ["Entré: 150 kr inkl. 20 kr i gebyr", { text: "150 kr inkl. 20 kr i gebyr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: Børn 3-12, 60 kr, voksne 120 kr", { text: "Børn 3-12, 60 kr, voksne 120 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: kl. 19.30, 100 kr", { text: "kl. 19.30, 100 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: Uge 49 100 kr", { text: "Uge 49 100 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: kr. 120, 65+ kr. 90", { text: "kr. 120, 65+ kr. 90", minDKK: null, maxDKK: null, free: null }],
    ["Entré: 1,250 kr", { text: "1,250 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: 10,000 kr", { text: "10,000 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: 1250,5 kr", { text: "1250,5 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: 12.5 kr", { text: "12.5 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: 100 kr + 50 kr for børn", { text: "100 kr + 50 kr for børn", minDKK: null, maxDKK: null, free: null }],
    ["Entré: 100 kr, medlemmer 1 øl", { text: "100 kr, medlemmer 1 øl", minDKK: null, maxDKK: null, free: null }],
    ["Entré: Ledsager gratis, Løssalg: 250 kr", { text: "Ledsager gratis, Løssalg: 250 kr", minDKK: null, maxDKK: null, free: null }],
    ["Entré: Børn under 12, 60 kr", { text: "Børn under 12, 60 kr", minDKK: 60, maxDKK: 60, free: false }],
    ["Entré: Pensionist 65+ 80 kr, voksen 120 kr", { text: "Pensionist 65+ 80 kr, voksen 120 kr", minDKK: 80, maxDKK: 120, free: false }],
    ["Entré: Bestil på a.b@example.dk: 50 kr", { text: "Bestil på [e-mail]: 50 kr", minDKK: 50, maxDKK: 50, free: false }],
    ["Entré: 100 kroner", { text: "100 kroner", minDKK: 100, maxDKK: 100, free: false }],
    ["Gratis billetter", { text: "Gratis billetter", minDKK: 0, maxDKK: 0, free: true }],
    ["Gratis for medlemmer", { text: "Gratis for medlemmer", minDKK: null, maxDKK: null, free: null }],
    ["Gratis, men 20 kr i garderobe", { text: "Gratis, men 20 kr i garderobe", minDKK: null, maxDKK: null, free: null }],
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
  for (const [line, want] of cases) test(line, () => expect(parsePrice(["", line, ""])).toEqual(want as any));
  test("no such line", () => expect(parsePrice([])).toBeNull());
  test("a sentence that begins with the word is not the line", () => expect(parsePrice(["Entré betales i døren"])).toBeNull());
});

test("the text ends before the price line and the other dates", () => {
  const lines = ["Kort om det.", "Resten, skriv til a.b@example.dk.", "Entré: 195-395 kr", "Andre tidspunkter", "1. december 2026, kl. 19.30-22.30"];
  expect(pageText(lines, ["Andre tidspunkter", "1. december 2026, kl. 19.30-22.30"], ["", "Entré: 195-395 kr"])).toBe("Kort om det.\nResten, skriv til [e-mail].");
  expect(pageText(["Kort om det.", "Fri entré"], [], ["Fri entré"])).toBe("Kort om det.");
  // the organiser's own line, not the page's
  expect(pageText(["Kort om det.", "Entré: 50 kr"], [], [""])).toBe("Kort om det.\nEntré: 50 kr");
  expect(pageText([], [], [])).toBeNull();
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

test("the organiser's own page: a web address on another site", () => {
  expect(homeOf("https://www.planted.example/b/sangcafe-1", site.origin)).toBe("https://www.planted.example/b/sangcafe-1");
  for (const href of [null, "", "/det-sker/x", site.origin + "/det-sker/x", "mailto:a@b.dk", "javascript:alert(1)", "https://"]) expect([href, homeOf(href, site.origin)]).toEqual([href, null]);
});
