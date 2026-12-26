/** DAC, Dansk Arkitektur Center, from its own calendar on dac.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-dac-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `901-${DATE}-1500`, title: "Omvisning på dansk – gratis med billet", category: "Omvisning", date: DATE, time: "15:00", endTime: "15:45", venue: "Dansk Arkitektur Center",
  address: "Bryghuspladsen 10, 1473 København K", area: "kbh", priceDKK: null, free: null, priceText: "Gratis (når entréen er betalt)", soldOut: null, cancelled: false,
  url: `https://dac.dk/begivenheder/planted?date=${DATE}`, ticketUrl: null, description: "En planted tur", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("dac", { events: [row(over)] }, DATE)[0]!;

describe("dac", () => {
  test("is a source", () => expect(SOURCES).toContain("dac"));

  test("a tour, not free since the entrance is paid; only the asked day", () => {
    expect(itemsOf("dac", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `dac:901-${DATE}-1500`, source: "dac", kind: "event", title: "Omvisning på dansk – gratis med billet", date: DATE, time: "15:00", endTime: "15:45", venue: "Dansk Arkitektur Center",
        address: "Bryghuspladsen 10, 1473 København K", priceText: "Gratis (når entréen er betalt)", priceMin: null, priceMax: null, free: null, audience: [], categories: ["Omvisning"], indoor: true,
        url: `https://dac.dk/begivenheder/planted?date=${DATE}`, extra: { description: "En planted tur", onSale: null },
      }),
    ]);
  });

  test("the family workshop, an evening tour, a free morning debate elsewhere, a talk that is sold out, a cancelled one", () => {
    expect(one({ title: "Åbent værksted: Planted", category: "Børn og familie" })).toMatchObject({ categories: ["Åbent værksted"], audience: ["børn"] });
    expect(one({ title: "Guided Gallery Tour and Dinner", category: "AfterDAC" })).toMatchObject({ categories: ["Omvisning"], audience: [] });
    expect(one({ title: "Planted?", category: "MorgenDAC", venue: "Salen i Huset", priceDKK: 0, free: true })).toMatchObject({ categories: ["Talk"], free: true, priceMin: 0, indoor: null });
    expect(one({ title: "Talk: Planted", category: "AfterDAC", priceDKK: 135, free: false, soldOut: true })).toMatchObject({ categories: ["Talk"], priceMin: 135, free: false, extra: { onSale: false } });
    expect(one({ title: "Åbning", category: "Event" })).toMatchObject({ categories: [] });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the calendar's day and the event's page, and maps its rows", async () => {
    const urls: string[] = [];
    const item = {
      parent: { id: 901, title: "Talk: Planted", eventTypeTitle: "AfterDAC", veevart: { ticketLink: "https://tickets.example/planted" } }, freeCapacity: 8, url: `/begivenheder/planted?date=${DATE}`,
      occurrences: [{ startAt: `${DATE}T18:00:00.000Z`, endAt: `${DATE}T19:30:00.000Z`, freeCapacity: 8 }],
    };
    const data = `42:["$","$L44",null,${JSON.stringify({ events: [{ date: DATE, items: [item] }], exhibitions: [] })}]\n`;
    const day = `<!doctype html><html><body><main></main><script>self.__next_f.push(${JSON.stringify([1, data])})</script></body></html>`;
    const event = `<!doctype html><html><body><main><p>A &amp; B</p><div class="comp-grid-aside"><h4>Tidspunkt</h4><time>fre. 20. dec. 2030</time><h4>Pris</h4><ul><li><h6>Voksen</h6><p>DKK 135,-</p></li></ul></div></main></body></html>`;
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      return new Response(url.includes("/begivenheder/") ? event : day, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("dac", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual([`https://dac.dk/kalender?date=${DATE}`, `https://dac.dk/begivenheder/planted?date=${DATE}`]);
    expect(r.items).toMatchObject([{ id: `dac:901-${DATE}-1900`, title: "Talk: Planted", time: "19:00", endTime: "20:30", priceMin: 135, extra: { description: "A & B" } }]);
  });
});
