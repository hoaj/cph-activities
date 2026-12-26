// One CLI serves several cities: Copenhagen, and a planted Svendborg that reads the same sources.
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { City } from "../cities/city";
import KBH from "../cities/kbh";
import { fetchDay } from "../src/collect/fetch-day";
import kultunaut from "../src/collect/sources/kultunaut";
import loppemarkeder from "../src/collect/sources/loppemarkeder";

const SVENDBORG: City = { id: "svendborg", sources: { kultunaut, loppemarkeder }, facebookPages: [] };
const DATE = "2030-12-07";

/** Both cities' answers of one source's site. */
async function both(source: "kultunaut" | "loppemarkeder", answer: (url: URL) => Response) {
  const stateRoot = mkdtempSync(join(tmpdir(), "cities-"));
  const f = (async (u: any) => answer(new URL(u.url ?? String(u)))) as unknown as typeof fetch;
  try {
    const of = async (city: City) => {
      const r = await fetchDay(source, DATE, { city, deps: { fetch: f, stateRoot, retryDelays: [] } });
      expect(r.errors).toEqual([]);
      return r.items.map((i) => [i.title, i.area]);
    };
    return { kbh: await of(KBH), svendborg: await of(SVENDBORG) };
  } finally {
    rmSync(stateRoot, { recursive: true, force: true });
  }
}

test("a list of the whole country gives each city its own", async () => {
  const market = (id: number, address: string) => ({ id, title: `Planted ${id}`, url: `https://loppemarkeder.dk/${id}/`, all_day: false, start_date: `${DATE} 10:00:00`, end_date: `${DATE} 16:00:00`, categories: [{ name: "Fyn" }], venue: { venue: "Hallen", address } });
  const events = [market(1, "Blegdamsvej 132, 2100 Kbh Ø"), market(2, "Assensvej 13, 5771 Stenstrup"), market(3, "Ørbækvej 350, 5220 Odense SØ")];
  expect(await both("loppemarkeder", () => Response.json({ events, total: events.length, total_pages: 1 }))).toEqual({ kbh: [["Planted 1", "kbh"]], svendborg: [["Planted 2", "svendborg"]] });
});

test("a calendar that searches by city is asked for each", async () => {
  const page = (area: string) => `<!doctype html><html><body><select name="Area"><option value="Kbh. og Frederiksberg">x</option><option value="Svendborg-storkommune">x</option></select><select name="Genre"></select>
    <div id="nautcontent"><div class="product" data-arrnr="1"><a class="product-content" href="/x"></a><h3><strong>${area}</strong></h3><time>Lør. 7. dec. 2030 kl. 20, <b>Huset</b></time></div></div></body></html>`;
  expect(await both("kultunaut", (u) => new Response(page(u.searchParams.get("Area")!), { headers: { "content-type": "text/html; charset=utf-8" } }))).toEqual({ kbh: [["Kbh. og Frederiksberg", "kbh"]], svendborg: [["Svendborg-storkommune", "svendborg"]] });
});
