// One skill serves several cities: Copenhagen, and a planted Svendborg that asks the same skills for its own place.
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { at, here, only, type City } from "../cities/city";
import KBH from "../cities/kbh";
import { fetchDay } from "../src/collect/fetch-day";
import { base } from "../src/collect/normalise";
import { inScope } from "../src/events/scope";
import instagram from "../src/collect/sources/instagram";
import kultunaut from "../src/collect/sources/kultunaut";
import loppemarkeder from "../src/collect/sources/loppemarkeder";
import type { Item } from "../src/collect/types";

const SVENDBORG: City = {
  id: "svendborg",
  sources: { instagram: only(instagram), kultunaut: at(kultunaut, "--area", "Svendborg"), loppemarkeder: only(loppemarkeder, "--include-outside") },
  facebookPages: [],
  postcodes: [5700, 5762, 5771, 5874, [5881, 5884], 5892],
  contains: (p) => p.lat > 54.95 && p.lat < 55.2 && p.lng > 10.4 && p.lng < 10.85,
};
const DATE = "2030-12-07";

/** Both cities' answers of one source's site. */
async function both(source: "kultunaut" | "loppemarkeder", answer: (url: URL) => Response) {
  const stateRoot = mkdtempSync(join(tmpdir(), "cities-"));
  const asked: URL[] = [];
  const f = (async (u: any) => (asked.push(new URL(u.url ?? String(u))), answer(asked.at(-1)!))) as unknown as typeof fetch;
  try {
    const of = async (city: City) => {
      asked.length = 0;
      const r = await fetchDay(source, DATE, { city, deps: { fetch: f, stateRoot, retryDelays: [] } });
      expect(r.errors).toEqual([]);
      return { items: r.items, titles: r.items.map((i) => i.title), asked: [...asked] };
    };
    return { kbh: await of(KBH), svendborg: await of(SVENDBORG) };
  } finally {
    rmSync(stateRoot, { recursive: true, force: true });
  }
}

test("a list of the whole country gives each city its own", async () => {
  const market = (id: number, venue: object | []) => ({
    id, title: `Planted ${id}`, url: `https://loppemarkeder.dk/${id}/`, all_day: false, start_date: `${DATE} 10:00:00`, end_date: `${DATE} 16:00:00`, categories: [{ name: "Fyn" }], venue,
  });
  const events = [market(1, { venue: "Remisen", address: "Blegdamsvej 132, 2100 Kbh Ø" }), market(2, { venue: "Mejeriet", address: "Assensvej 13, Kirkeby", zip: "5771" }), market(3, { venue: "Hallen", address: "Ørbækvej 350", zip: "5220" }), market(4, [])];
  const { kbh, svendborg } = await both("loppemarkeder", () => Response.json({ events, total: events.length, total_pages: 1 }));
  expect(kbh.titles).toEqual(["Planted 1"]);
  // not the one in Odense, nor the one that does not say where
  expect(svendborg.titles).toEqual(["Planted 2"]);
  // and its page would show it: "outside" in the skill is outside Copenhagen
  expect(svendborg.items.map((i) => [i.area, inScope(i)])).toEqual([["svendborg", true]]);
});

test("a calendar that searches by place is asked for each city's", async () => {
  const html = (area: string) => `<select name="Area"><option value="Kbh. og Frederiksberg">x</option><option value="Svendborg-storkommune">x</option></select><select name="Genre"></select>
    <div id="nautcontent"><div class="product" data-arrnr="1"><a class="product-content" href="/x"></a><h3><strong>${area}</strong></h3><time>Lør. 7. dec. 2030 kl. 20, <b>Huset</b></time></div></div>`;
  const { kbh, svendborg } = await both("kultunaut", (u) => new Response(`<!doctype html><html><body>${html(u.searchParams.get("Area")!)}</body></html>`, { headers: { "content-type": "text/html; charset=utf-8" } }));
  expect([...new Set(kbh.asked.map((u) => u.searchParams.get("Area")))]).toEqual(["Kbh. og Frederiksberg"]);
  expect(svendborg.asked.at(-1)!.searchParams.get("Area")).toBe("Svendborg-storkommune");
  expect([kbh.titles, svendborg.titles]).toEqual([["Kbh. og Frederiksberg"], ["Svendborg-storkommune"]]);
});

test("in the city by its point or its postcode; one that does not say is, unless its source reaches further", () => {
  const item = (o: Partial<Item>) => base({ id: "x", source: "kultunaut", title: "Planted", date: DATE, ...o });
  const [inKbh, inSvendborg] = [{ lat: 55.68, lng: 12.57 }, { lat: 55.06, lng: 10.61 }];
  const cases: [Partial<Item>, boolean, boolean][] = [
    [{}, true, false],
    [{ venue: "Huset", address: "Rådhusstræde 13" }, true, false],
    [{ address: "Rådhusstræde 13, 1466 København K" }, true, false],
    [{ address: "Centrumpladsen 1, 5700 Svendborg" }, false, true],
    [{ address: "Centrumpladsen 1", postcode: "5700" }, false, true],
    [{ address: "Hovedgaden 1, 5882 Vejstrup" }, false, true],
    [{ point: inKbh }, true, false],
    // a point that is off, or a postcode across the border: the other one says it is here
    [{ point: inKbh, postcode: "2650" }, true, false],
    [{ point: inSvendborg, postcode: "2100" }, true, true],
    // written in other ways, or no postcode at all
    [{ postcode: "DK-2100" }, true, false],
    [{ postcode: "2100 København Ø" }, true, false],
    [{ address: "Nørrebrogade 1, 2200N", postcode: "2200N" }, true, false],
    [{ postcode: "0" }, true, false],
    // a year before a word is no other town
    [{ address: "Fælledparken, 2100 København Ø - sæson 2030 program" }, true, false],
    // a house number of four digits is no postcode
    [{ address: "Industrivej 5700" }, true, false],
  ];
  for (const [o, kbh, svendborg] of cases) expect([o, here(KBH, "kultunaut", [item(o)]).length === 1, here(SVENDBORG, "instagram", [item(o)]).length === 1]).toEqual([o, kbh, svendborg]);
});
