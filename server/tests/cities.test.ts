// One server, one page and one CLI serve several cities: what differs between them is only in cities/.
import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CITIES, CITY_IDS } from "../../skills/cities";
import { cities, cityAt, dirOf, originOf } from "../cities";
import type { City } from "../cities/city";
import KBH from "../cities/kbh";
import SVENDBORG from "../cities/svendborg";
import { createDays } from "../src/api";
import { createCollector, createShare } from "../src/collect/collector";
import { fetchDay, type DayFetch } from "../src/collect/fetch-day";
import { filerFor, issueTitle, type FailureReport } from "../src/collect/issues";
import { createShared } from "../src/seo";
import { startServer } from "../src/server";
import { cityPage } from "../src/site";
import { asset } from "../src/assets";
import { Store } from "../src/store";
import { DAY, row } from "./events/helpers";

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

test("the code every city shares names none of them", () => {
  const root = join(import.meta.dir, "..");
  const names = (id: (typeof CITY_IDS)[number]) => [id, CITIES[id].name, cities[id].words.en.name];
  const found: string[] = [];
  for (const folder of ["src", "web"]) {
    for (const f of readdirSync(join(root, folder), { recursive: true, encoding: "utf8" })) {
      // the list of all sources is made of each city's; a source's file is one website's own
      if (!/\.(ts|html|css)$/.test(f) || f.startsWith("collect/sources/")) continue;
      const code = readFileSync(join(root, folder, f), "utf8").replace(/(^|\s)(?:\/\*[\s\S]*?\*\/|\/\/.*$)/gm, " ");
      // the first city is what a server's old data and a test that names none mean, so src/ may say it; the page may not
      const wrong = CITY_IDS.filter((id) => folder === "web" || id !== "kbh").flatMap(names).filter((n) => new RegExp(`(?<![\\p{L}/])${n}(?!\\p{L})`, "iu").test(code.replaceAll("Europe/Copenhagen", "").replace(/\bcopenhagen\b/g, "")));
      if (wrong.length) found.push(`${folder}/${f}: ${wrong.join()}`);
    }
  }
  expect(found).toEqual([]);
});

test("each city has all that the page and the collector ask of one", () => {
  expect(Object.keys(cities)).toEqual(CITY_IDS);
  for (const [id, city] of Object.entries(cities)) {
    const dir = join(import.meta.dir, "..", "cities", id);
    const areas = city.areas.features.map((f) => f.properties);
    expect([id, city.id, originOf(city), cityAt(`${id}.hvaskerder.dk`)]).toEqual([id, id, `https://${id}.hvaskerder.dk`, city]);
    expect(Object.keys(city.sources).length).toBeGreaterThan(0);
    expect(areas.length).toBeGreaterThan(0);
    expect(city.drawn.areas.features.map((f) => f.properties.id)).toEqual(areas.map((a) => a.id));
    for (const { frame } of areas) for (const [i, edge] of frame.entries()) expect(i < 2 ? edge > city.map.box[i]! : edge < city.map.box[i]!).toBe(true);
    expect(city.map.sha256).toMatch(/^[0-9a-f]{64}$/);
    for (const picture of ["phone.webp", "phone-dark.webp", "desk.webp", "desk-dark.webp", "og.png"]) expect([id, picture, existsSync(join(dir, "pictures", picture))]).toEqual([id, picture, true]);
    // a hand-made place lies where its map is
    for (const p of city.places) if (p.lat !== undefined) expect([p.key, p.lat > city.map.box[1]! && p.lat < city.map.box[3]! && p.lng! > city.map.box[0]! && p.lng! < city.map.box[2]!]).toEqual([p.key, true]);
  }
  for (const host of ["hvaskerder-production.up.railway.app", "localhost", "constructor.hvaskerder.dk", "__proto__.hvaskerder.dk"]) expect(cityAt(host)).toBe(KBH);
  // Copenhagen's events stay where they were before there were more cities
  expect([dirOf("/data", KBH), dirOf("/data", SVENDBORG)]).toEqual(["/data", "/data/svendborg"]);
});

test("a city's page has every city to go to, by its name in both languages", () => {
  const drawn = { areas: "", stations: "", lines: "" };
  for (const city of Object.values(cities)) {
    const page = cityPage(city, drawn, () => "");
    expect(page.id).toBe(city.id);
    expect(page.cities).toEqual(CITY_IDS.map((id) => ({ id, name: { da: cities[id].words.da.name, en: cities[id].words.en.name }, url: `https://${id}.hvaskerder.dk/` })));
  }
});

test("each address answers with its own city's page and events", async () => {
  const stores = CITY_IDS.map((id) => new Store(":memory:", cities[id]));
  const point = { kbh: { lat: 55.6759, lng: 12.5694 }, svendborg: { lat: 55.0604, lng: 10.6087 } };
  const served = Object.fromEntries(CITY_IDS.map((id, i) => {
    stores[i]!.saveDay("kultunaut", DAY, [row({ title: `Planted ${id}`, point: point[id] })], `${DAY}T08:00:00Z`);
    const days = createDays(stores[i]!, () => Date.parse(`${DAY}T09:00:00Z`));
    return [id, { days, shared: createShared(cities[id], asset(id, "text/html", "no-cache"), days) }];
  }));
  const pages = Object.fromEntries(CITY_IDS.map((id) => [id, asset(`page of ${id}`, "text/html", "no-cache")])) as Record<(typeof CITY_IDS)[number], ReturnType<typeof asset>>;
  const server = startServer({ port: 0, log: () => {}, cities: served, site: { pages, files: new Map(), map: new Map(), headers: {} } });
  try {
    for (const id of CITY_IDS) {
      const get = (path: string) => fetch(`http://localhost:${server.port}${path}`, { headers: { host: `${id}.hvaskerder.dk` } });
      expect(await (await get("/")).text()).toBe(`page of ${id}`);
      expect(new Uint8Array(await (await get("/og.png")).arrayBuffer())).toEqual(new Uint8Array(readFileSync(join(import.meta.dir, "..", "cities", id, "pictures", "og.png"))));
      const day = (await (await get(`/api/days/${DAY}`)).json()) as { events: { title: string }[] };
      expect(day.events.map((e) => e.title)).toEqual([`Planted ${id}`]);
    }
  } finally {
    server.stop(true);
    for (const s of stores) s.close();
  }
});

test("an issue says whose collector it is from, and closes only that one's", async () => {
  const seen: string[] = [];
  const filer = filerFor(SVENDBORG, {
    file: async (r: FailureReport) => (seen.push(issueTitle(r)), "created"),
    resolve: async (subject) => (seen.push(subject), 0),
    keep: async (title) => (seen.push(title), true),
  });
  await filer.file({ source: "kultunaut", kind: "network", at: "" });
  await filer.resolve("kultunaut", "");
  await filer.keep("places: events without a pin", "pins", "");
  expect(seen).toEqual(["collector: svendborg kultunaut: network", "svendborg kultunaut", "svendborg places: events without a pin"]);
});

test("the cities' collectors take turns at the geocoder and at the sources", async () => {
  const share = createShare(1);
  const asked: number[] = [];
  let now = 0, most = 0;
  const stores = CITY_IDS.map((id) => new Store(":memory:", cities[id]));
  const root = mkdtempSync(join(tmpdir(), "share-"));
  try {
    await Promise.all(stores.map((store, n) => createCollector({
      store, share, stateRoot: join(root, String(n)), log: () => {}, llm: null, sources: ["yogo"], geocodePauseMs: 40, now: () => Date.parse(`${DAY}T09:00:00Z`),
      filer: { file: async () => "logged", resolve: async () => 0, keep: async () => true },
      fetchDay: async (source, date) => {
        most = Math.max(most, ++now);
        await Bun.sleep(1);
        now--;
        const items = date === DAY ? [row({ source: "yogo", address: "Planted Gade 1" })] : [];
        return { source, date, asked: [], items, ok: true, complete: true, errors: [], warnings: [], calls: 1, rawCount: items.length, unreadable: 0 } as unknown as DayFetch;
      },
      geocode: async () => (asked.push(performance.now()), null),
    }).round()));
  } finally {
    for (const s of stores) s.close();
    rmSync(root, { recursive: true, force: true });
  }
  expect(most).toBe(1);
  expect(asked).toHaveLength(2);
  expect(asked[1]! - asked[0]!).toBeGreaterThanOrEqual(30);
});
