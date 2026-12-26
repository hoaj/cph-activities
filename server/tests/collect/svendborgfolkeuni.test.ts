/** The talks of Folkeuniversitetet i Svendborg, from svendborgfolkeuniversitet.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import KBH from "../../cities/kbh";
import SVENDBORG from "../../cities/svendborg";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { sourcesOf } from "../../src/collect/types";
import { placed } from "../../src/places";
import { areaOf } from "../../src/places/areas";
const DATE = "2031-01-27";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-svendborgfolkeuni-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "planted-talk", title: "Planted Talk", date: DATE, time: "19:00", endTime: "21:00", venue: "SEF (Auditoriet)", address: "Fåborgvej 44, 5700 Svendborg", area: "svendborg",
  priceDKK: 75, free: false, priceText: "75 kr.", soldOut: null, cancelled: false, url: "https://www.svendborgfolkeuniversitet.dk/planted-talk", ticketUrl: null, description: "A planted line.", ...over,
});

describe("svendborgfolkeuni", () => {
  test("is Svendborg's, and not Copenhagen's", () => {
    expect(sourcesOf(SVENDBORG)).toContain("svendborgfolkeuni");
    expect(sourcesOf(KBH)).not.toContain("svendborgfolkeuni");
  });

  test("a talk with a price, in Svendborg; only the asked day; free, sold out, cancelled", () => {
    expect(itemsOf("svendborgfolkeuni", { events: [row(), row({ id: "later", date: "2031-01-30" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "svendborgfolkeuni:planted-talk", source: "svendborgfolkeuni", kind: "event", title: "Planted Talk", date: DATE, time: "19:00", endTime: "21:00", venue: "SEF (Auditoriet)",
        address: "Fåborgvej 44, 5700 Svendborg", area: "svendborg", priceText: "75 kr.", priceMin: 75, priceMax: 75, free: false, categories: ["Foredrag"], indoor: true,
        url: "https://www.svendborgfolkeuniversitet.dk/planted-talk", extra: { description: "A planted line.", onSale: null },
      }),
    ]);
    const one = (over: Record<string, unknown>) => itemsOf("svendborgfolkeuni", { events: [row(over)] }, DATE)[0]!;
    expect(one({ priceDKK: 0, free: true, priceText: "Deltagelse er gratis" })).toMatchObject({ free: true, priceMin: 0 });
    expect([one({ soldOut: true }).extra, one({ cancelled: true }).extra]).toMatchObject([{ onSale: false }, { cancelled: true }]);
  });

  test("fetchDay runs the real command on the list and the day's pages, and both halls are on Svendborg's map", async () => {
    const paths: string[] = [];
    const listed = (day: string, slug: string) => `<p class="bodytext"><span>${day}</span><br><a href="/${slug}">Planted</a><br>Ved Planted Speaker</p>`;
    const talk = (title: string, sted: string, price: string) =>
      `<h1>${title}</h1><p class="bodytext">Mandag d. 27. januar 2031 kl. 19.00-21.00</p><p class="bodytext">Sted: ${sted}</p><p class="bodytext">${price}</p>`;
    const pages: Record<string, string> = {
      "/": `<h1>Forårssemestret 2031</h1>${listed("Mandag d. 27. januar kl. 19.00-21.00", "first")}${listed("Mandag d. 27. januar kl. 19.00-21.00", "second")}${listed("Torsdag d. 30. januar kl. 19.00-21.00", "third")}`,
      "/first": talk("First Talk", "SEF, Fåborgvej 44, 5700 Svendborg (Auditoriet).", "Entré: 75 kr."),
      "/second": talk("Second Talk", "Skallen, Møllergade 99, Svendborg.", "Deltagelse er gratis, man møder bare op."),
    };
    const fake = (async (input: RequestInfo | URL) => {
      const { pathname } = new URL(String(input instanceof Request ? input.url : input));
      paths.push(pathname);
      return new Response(`<!doctype html><html><body><div role="main">${pages[pathname]}</div></body></html>`, { headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("svendborgfolkeuni", DATE, { city: SVENDBORG, deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], complete: true });
    expect(paths).toEqual(["/", "/first", "/second"]);
    expect(r.items).toMatchObject([
      { id: "svendborgfolkeuni:first", title: "First Talk", venue: "SEF (Auditoriet)", area: "svendborg", priceMin: 75 },
      { id: "svendborgfolkeuni:second", title: "Second Talk", venue: "Skallen", area: "svendborg", free: true },
    ]);
    // each hall has its own point, by its address
    const points = placed(SVENDBORG, r.items as any, new Map()).map((i) => i.point!);
    expect(points.map((p) => areaOf(SVENDBORG, p))).toEqual(["svendborg", "svendborg"]);
    expect(points[0]).not.toEqual(points[1]);
  });
});
