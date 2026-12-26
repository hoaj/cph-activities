import { describe, expect, test } from "bun:test";
import KBH from "../../cities/kbh";
import { geocode, USER_AGENT } from "../../src/places/geocode";
import { addressQuery, nameQuery } from "../../src/places/query";

const IN = { lat: 55.6642, lng: 12.5118 }; // Valby
const OUT = { lat: 55.77, lng: 12.5 };
const nom = (p: typeof IN, o: { name?: string; road?: string; house_number?: string }) => ({ lat: String(p.lat), lon: String(p.lng), name: o.name ?? "", address: { road: o.road, house_number: o.house_number } });
const pho = (p: typeof IN, o: { name?: string; street?: string; housenumber?: string; postcode?: string }) => ({ geometry: { coordinates: [p.lng, p.lat] }, properties: o });
function net(nominatim: unknown[] | number, photon: unknown[] | number = []) {
  const calls: { url: URL; headers: Record<string, string> }[] = [];
  const f = (async (u: string, init: any) => {
    const url = new URL(u);
    calls.push({ url, headers: init.headers });
    const a = url.host.startsWith("nominatim") ? nominatim : photon;
    return typeof a === "number" ? new Response("no", { status: a }) : Response.json(url.host.startsWith("nominatim") ? a : { features: a });
  }) as unknown as typeof fetch;
  return { f, calls };
}
const house = (address: string) => addressQuery({ address, source: "kulturkbh" })!;
const HOUSE = house("Valgårdsvej 4, 2500 Valby");
const NAME = nameQuery("Valby Kulturhus")!;

describe("an address", () => {
  test("Nominatim's house is the point, and it is asked as the policy wants", async () => {
    const { f, calls } = net([nom(IN, { road: "Valgårdsvej", house_number: "4" })]);
    expect(await geocode(KBH, HOUSE, f)).toEqual({ point: IN, by: "nominatim" });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.headers["user-agent"]).toBe(USER_AGENT);
    expect(calls[0]!.url.searchParams.get("q")).toBe("Valgårdsvej 4, 2500 Valby");
  });
  test("a street without the number, another number and another street are no answer", async () => {
    for (const o of [{ road: "Valgårdsvej" }, { road: "Valgårdsvej", house_number: "14" }, { road: "Valgade", house_number: "4" }]) expect(await geocode(KBH, HOUSE, net([nom(IN, o)]).f)).toBeNull();
  });
  test("a range and a letter hold the number", async () => {
    for (const house_number of ["4-8", "4 A", "2;4"]) expect((await geocode(KBH, HOUSE, net([nom(IN, { road: "Valgårdsvej", house_number })]).f))?.by).toBe("nominatim");
  });
  test("another letter or another postcode is another house", async () => {
    const at = async (asked: string, house_number: string, postcode?: string) => (await geocode(KBH, house(asked), net([{ ...nom(IN, {}), address: { road: "Planted Gade", house_number, postcode } }]).f)) !== null;
    expect(await Promise.all([at("Planted Gade 10A", "10A"), at("Planted Gade 10A", "10 a"), at("Planted Gade 10A", "10"), at("Planted Gade 10A", "10K"), at("Planted Gade 10", "10K")])).toEqual([true, true, true, false, true]);
    expect(await Promise.all([at("Planted Gade 5, 2500 Valby", "5", "2500"), at("Planted Gade 5, 2500 Valby", "5", "2700"), at("Planted Gade 5, 2500 Valby", "5"), at("Planted Gade 5", "5", "2700")])).toEqual([true, false, true, true]);
  });
  test("a venue's name before the street: the street it ends with, only with the same postcode", async () => {
    const at = async (asked: string, street: string, postcode?: string) => (await geocode(KBH, house(asked), net([], [pho(IN, { street, housenumber: "10", postcode })]).f)) !== null;
    expect(await Promise.all([at("Restaurant Allegade 10, 2000 Frederiksberg", "Allegade", "2000"), at("Restaurant Allegade 10, 2000 Frederiksberg", "Allegade", "2500"), at("Restaurant Allegade 10, 2000 Frederiksberg", "Allegade"), at("Restaurant Allegade 10", "Allegade", "2000"), at("Gammel Kongevej 10, 1610 København V", "Kongevej", "2000"), at("Planted Allegade 10, 2000 Frederiksberg", "Planted Allegade", "2000")])).toEqual([true, false, false, false, false, true]);
    // the same postcode does not make "Gammel Kongevej" or "Ny Østergade" the bare street; nor does a long text before it
    expect(await Promise.all([at("Gammel Kongevej 10, 1850 Frederiksberg C", "Kongevej", "1850"), at("Ny Østergade 10, 1101 København K", "Østergade", "1101"), at("Kgs. Nytorv 10, 1050 København K", "Nytorv", "1050"), at("Ved siden af den gamle Allegade 10, 2000 Frederiksberg", "Allegade", "2000")])).toEqual([false, false, false, false]);
  });
  test("one outside the two municipalities is passed over for the next", async () => {
    expect(await geocode(KBH, HOUSE, net([nom(OUT, { road: "Valgårdsvej", house_number: "4" }), nom(IN, { road: "Valgårdsvej", house_number: "4" })]).f)).toEqual({ point: IN, by: "nominatim" });
  });
  test("Photon when Nominatim has none", async () => {
    const { f, calls } = net([], [pho(IN, { street: "Valgårdsvej", housenumber: "4" })]);
    expect(await geocode(KBH, HOUSE, f)).toEqual({ point: IN, by: "photon" });
    expect(calls.map((c) => c.headers["user-agent"])).toEqual([USER_AGENT, USER_AGENT]);
  });
});

describe("a name", () => {
  test("only the same, or one that says more after it", async () => {
    for (const name of ["Valby Kulturhus", "Valby Kulturhus og Bibliotek"]) expect(await geocode(KBH, NAME, net([], [pho(IN, { name })]).f)).toEqual({ point: IN, by: "photon" });
    for (const name of ["Valby Hallen", "Kulturhuset", "", "Valby", "Gamle Valby Kulturhus"]) expect(await geocode(KBH, NAME, net([nom(IN, { name })], [pho(IN, { name })]).f)).toBeNull();
  });
  test("what the venue is may stand before the name, and a name of one word is not another's first word", async () => {
    const [JUICE, RESTAURANT] = [{ lat: 55.7095, lng: 12.57782 }, { lat: 55.6677, lng: 12.56114 }];
    const gorilla = nameQuery("GORILLA")!;
    const hits = [nom(JUICE, { name: "Gorilla Juice" }), nom(RESTAURANT, { name: "Restaurant Gorilla" })];
    for (const h of [hits, hits.toReversed()]) expect(await geocode(KBH, gorilla, net(h).f)).toEqual({ point: RESTAURANT, by: "nominatim" });
    expect(await geocode(KBH, gorilla, net([hits[0]]).f)).toBeNull();
    for (const name of ["Gorilla Bar", "Gorilla i Kødbyen", "Gorilla Copenhagen"]) expect((await geocode(KBH, gorilla, net([nom(IN, { name })]).f))?.point).toEqual(IN);
    // the same name goes before a longer one that comes first
    expect((await geocode(KBH, gorilla, net([nom(JUICE, { name: "Gorilla Bar" }), nom(RESTAURANT, { name: "Gorilla" })]).f))?.point).toEqual(RESTAURANT);
  });
});

test("one that cannot be asked is no answer: nothing is kept for good", async () => {
  expect(geocode(KBH, HOUSE, net(429).f)).rejects.toThrow("nominatim.openstreetmap.org answered 429");
  expect(geocode(KBH, HOUSE, net([], 503).f)).rejects.toThrow("photon.komoot.io answered 503");
});
