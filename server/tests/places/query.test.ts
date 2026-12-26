import { describe, expect, test } from "bun:test";
import type { Source } from "../../src/collect/types";
import { addressQuery, nameQuery, placeQuery } from "../../src/places/query";

const read = (address: string, source: Source = "kulturkbh") => addressQuery({ address, source });
const key = (a: string, source?: Source) => read(a, source)?.key ?? null;

describe("addressQuery: the street and the number, however the address is written", () => {
  const same: [string, string[]][] = [
    ["a:valgårdsvej 4", ["Valgårdsvej 4, 2500 Valby", "Valgårdsvej 4-8, 4. sal, 2500 Valby", "Valby Kulturhus, Valgårdsvej 4, 2500 Valby", "Valgårdsvej 4"]],
    ["a:kigkurren 8d", ["Kigkurren 8 D, København S", "Kigkurren 8D, 2300 København S", "Kigkurren 8d, 1. sal, København S"]],
    ["a:gammel kongevej 29", ["Gl. Kongevej 29, København V", "Det Ny Teater, Gammel Kongevej 29, 1610 København V"]],
    ["a:store kongensgade 75b", ["St. Kongensgade 75B, København K", "St Kongensgade 75 B, 5., København K", "Store Kongensgade 75B"]],
    ["a:nørregade 39", ["Nørregade 39 2., København K", "Nørregade 39, København K"]],
    ["a:charlotte ammundsens plads 3", ["Charlotte Ammundsens Pl. 3, 1359 København", "Charlotte Ammundsens Plads 3, 1359 København K"]],
    ["a:frode jakobsens plads 4", ["Frode Jakobsens Plads 4 / Jernbane Allé 38, Vanløse"]],
    ["a:dag hammarskjölds allé 30", ["Dag Hammarskjölds Alle 30, København Ø", "Dag Hammarskjölds Allé 30, København Ø"]],
    ["a:vermundsgade 40a", ["Vermundsgade 40A + B, 1. sal, 2100", "Vermundsgade 40A+B, 2100"]],
    ["a:adelgade 5", ["Adelgade 5-7, København K", "Adelgade 5, København K"]],
    ["a:borups allé 125", ["Borups Allé 125 og videre langs handelsgaden"]],
    ["a:sankt annæ plads 36", ["Skt. Annæ Plads 36", "Sankt Annæ Plads 36, København K"]],
    ["a:nyhavn 26", ["Nyhavn 26, København K"]],
    ["a:lygten 2", ["Lygten 2, 2400 København NV"]],
    ["a:sankt hans torv 30", ["St. Hans Torv 30, København N", "Sankt Hans Torv 30", "Skt. Hans Torv 30"]],
    ["a:ole rømers vej 57", ["Ole Rømersvej 57, 5700 Svendborg", "Ole Rømers Vej 57, 5700 Svendborg"]],
    ["a:landgreven 3", ["Landgreven 3 3. sal, København K", "Landgreven 3, 1301 København K"]],
    ["a:lygten 2", ["Lygten 2, 2400 København NV.", "Lygten 2, Nørrebro"]],
    ["a:rådhuspladsen 59", ["Rådhuspladsen 59", "Gloria Biograf, Rådhuspladsen 59, 1550 København V"]],
    ["a:alfagade 1", ["Hal 2, Alfagade 1, København", "Sal 2, Alfagade 1", "Bygning 11, Alfagade 1, 2300 København S", "Lokale 1, Alfagade 1"]],
  ];
  for (const [want, texts] of same) for (const t of texts) test(t, () => expect(key(t)).toBe(want));
  const none = [
    "Københavns Museum", "Højbro Plads", "Herman Bangs Plads, 2500 Valby", "2500 Valby", "3. sal", "Online", "", "Shared 24-48 hours before event date, Copenhagen", "Shared 24 hours before event date",
    "Husum Bibliotek, arrangementslokalet på 2. sal", "Værkstedet 3. sal, København", "Hal 2, København", "Sal 2, København", "Terminal 13, København", "Lokale 1", "Bygning 11, 2300 København S", "Kl. 19", "Scenen 2, København K", "Pakhus 11, 2100 København Ø", "Ankomst 19, København", "Åbent 10-16, København K",
    "Hos Planted Person Søndergade 5, 1950 Frederiksberg C", "Privat adresse Rosenvej 12, 2700 Brønshøj",
  ];
  for (const t of none) test(`"${t}" names no house`, () => expect(key(t)).toBeNull());
  test("Billetto's text is an address only when it ends as streets do", () => {
    for (const t of ["Contemporary 10, København", "Port 49, Copenhagen", "Urban 13, København", "Nyhavn 26, København K"]) expect(key(t, "billetto")).toBeNull();
    expect(key("Planted Gade 1, København", "billetto")).toBe("a:planted gade 1");
  });
  test("only the street, the number and the town are sent", () => {
    const text = (a: string) => read(a)!.text;
    expect(text("Valgårdsvej 4-8, 4. sal, 2500 Valby")).toBe("Valgårdsvej 4, 2500 Valby");
    expect(text("DAC i BLOX, Bryghuspladsen 10, 1473 København K")).toBe("Bryghuspladsen 10, 1473 København K");
    expect(text("Julius Andersens Vej 1, 2450 Kbh SV")).toBe("Julius Andersens Vej 1, 2450 København SV");
    expect(text("Gammel Mønt 4, 1. Th., 1117 København K")).toBe("Gammel Mønt 4, 1117 København K");
    for (const t of ["Planted Gade 10, v/ Planted Person, København", "Planted Gade 10, baghuset, København", "Planted Gade 10 på taget, København"]) expect(text(t)).toBe("Planted Gade 10, København");
  });
});

describe("nameQuery: the house, not its rooms", () => {
  for (const t of ["Thorvaldsens Museum", "Thorvaldsens Museum, Store Sal", "Thorvaldsens Museum | kælderen"]) test(t, () => expect(nameQuery(t)).toMatchObject({ key: "n:thorvaldsens museum", text: "Thorvaldsens Museum" }));
  for (const t of ["Alle Tiders", "St. Petri Kirke", "Hospitalshaven", "Hostel Copenhagen", "Privatteatret", "Zen1 @ KU.BE", "Teatret ved Sorte Hest"]) test(`"${t}" is a name, shown as it is written`, () => expect(nameQuery(t)?.text).toBe(t));
  const vague = ["København K", "Biblioteket, 1. sal", "Online", "BIBLIOTEKET", "", "Salen", "Store Sal", "Foyeren", "Værkstedet", "Christianshavn", "Nordhavn", "Ørestad", "Copenhagen", "Webinar", "Online event", "TBA", "Haven", "Hemmelig lokation"];
  for (const t of vague) test(`"${t}" says nothing`, () => expect(nameQuery(t)).toBeNull());
  for (const t of ["Hos Planted Person tlf 22334455", "Planted Klinik v/Planted Person", "planted@example.dk", "Planted Person 22 33 44 55", "Hos Planted Person", "Planted c/o Person"]) test(`"${t}" is a person's`, () => expect(nameQuery(t)).toBeNull());
});

describe("placeQuery", () => {
  const q = (r: object) => placeQuery({ venue: null, address: null, source: "kulturkbh", ...r })?.key ?? null;
  test("the address before the page's, and both before the name", () => {
    expect(q({ address: "Valgårdsvej 4", page: { address: "Lygten 2, 2400 København NV" }, venue: "Valby Kulturhus" })).toBe("a:valgårdsvej 4");
    expect(q({ page: { address: "Lygten 2, 2400 København NV" }, venue: "Lygten Station" })).toBe("a:lygten 2");
    expect(q({ address: "Thorvaldsens Museum", venue: "Thorvaldsens Museum" })).toBe("n:thorvaldsens museum");
  });
  test("a place that is only in the address", () => expect(q({ address: "Højbro Plads" })).toBe("n:højbro plads"));
  test("nothing", () => expect(q({})).toBeNull());
});
