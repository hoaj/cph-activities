import { describe, expect, test } from "bun:test";
import { addressQuery, nameQuery, placeQuery } from "../../src/places/query";

const key = (a: string) => addressQuery(a)?.key ?? null;

describe("addressQuery: the street and the number, however the address is written", () => {
  const same: [string, string[]][] = [
    ["a:valgårdsvej 4", ["Valgårdsvej 4, 2500 Valby", "Valgårdsvej 4-8, 4. sal, 2500 Valby", "VALGÅRDSVEJ 4", "Valby Kulturhus, Valgårdsvej 4, 2500 Valby"]],
    ["a:kigkurren 8d", ["Kigkurren 8 D, København S", "Kigkurren 8D", "Kigkurren 8d, 1. sal, København S"]],
    ["a:gammel kongevej 29", ["Gl. Kongevej 29, København V", "Det Ny Teater, Gammel Kongevej 29, 1610 København V"]],
    ["a:nørregade 39", ["Nørregade 39 2., København K", "Nørregade 39, København K"]],
    ["a:charlotte ammundsens plads 3", ["Charlotte Ammundsens Pl. 3, 1359 København", "Charlotte Ammundsens Plads 3, 1359 København K"]],
    ["a:frode jakobsens plads 4", ["Frode Jakobsens Plads 4 / Jernbane Allé 38, Vanløse"]],
    ["a:vermundsgade 40a", ["Vermundsgade 40A + B, 1. sal, 2100"]],
    ["a:borups allé 125", ["Borups Allé 125 og videre langs handelsgaden"]],
    ["a:sankt annæ plads 36", ["Skt. Annæ Plads 36", "Sankt Annæ Plads 36, København K"]],
    ["a:kongens nytorv 9", ["Kgs. Nytorv 9", "Gamle Scene, Kongens Nytorv 9, 1050 København K"]],
  ];
  for (const [want, texts] of same) for (const t of texts) test(t, () => expect(key(t)).toBe(want));
  for (const t of ["Københavns Museum", "Højbro Plads", "Herman Bangs Plads, 2500 Valby", "2500 Valby", "3. sal", "Online", ""]) test(`${t} names no house`, () => expect(key(t)).toBeNull());
  test("it asks with the town, without the venue and the floor", () => {
    expect(addressQuery("Valgårdsvej 4-8, 4. sal, 2500 Valby")!.text).toBe("Valgårdsvej 4, 2500 Valby");
    expect(addressQuery("DAC i BLOX, Bryghuspladsen 10, 1473 København K")!.text).toBe("Bryghuspladsen 10, 1473 København K");
    expect(addressQuery("Julius Andersens Vej 1, 2450 Kbh SV")!.text).toBe("Julius Andersens Vej 1, 2450 København SV");
  });
});

describe("nameQuery: the house, not its rooms", () => {
  for (const t of ["Thorvaldsens Museum", "Thorvaldsens Museum, Store Sal", "Thorvaldsens Museum | kælderen"]) test(t, () => expect(nameQuery(t)).toMatchObject({ key: "n:thorvaldsens museum", text: "Thorvaldsens Museum" }));
  for (const t of ["København K", "Biblioteket, 1. sal", "Online", "BIBLIOTEKET", ""]) test(`"${t}" says nothing`, () => expect(nameQuery(t)).toBeNull());
});

describe("placeQuery", () => {
  const q = (r: object) => placeQuery({ venue: null, address: null, ...r })?.key ?? null;
  test("the address before the page's, and both before the name", () => {
    expect(q({ address: "Valgårdsvej 4", page: { address: "Lygten 2" }, venue: "Valby Kulturhus" })).toBe("a:valgårdsvej 4");
    expect(q({ page: { address: "Lygten 2, 2400 København NV" }, venue: "Lygten Station" })).toBe("a:lygten 2");
    expect(q({ address: "Thorvaldsens Museum", venue: "Thorvaldsens Museum" })).toBe("n:thorvaldsens museum");
    expect(q({ venue: "Den Gule Plads, scenen" })).toBe("n:den gule plads");
  });
  test("a place that is only in the address", () => expect(q({ address: "Højbro Plads" })).toBe("n:højbro plads"));
  test("nothing", () => expect(q({})).toBeNull());
});
