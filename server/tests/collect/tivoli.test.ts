/** Tivoli, from the park's own events programme on tivoli.dk (/program/events). Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-25";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-tivoli-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `aaaa-1111-${DATE}`, title: "Planted fyrværkeri", date: DATE, time: "20:45", endTime: "21:00", venue: "Tivoli", address: "Vesterbrogade 3, 1630 København V", area: "cph",
  priceDKK: null, free: null, priceText: "Gratis med entré til Tivoli", soldOut: null, cancelled: false, url: "https://www.tivoli.dk/program/events/planted-fyrvaerkeri",
  ticketUrl: "https://www.tivoli.dk/shop/tivolikort", description: "En planted hilsen til hele byen. I Tivoli: Haven.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("tivoli", { events: [row(over)] }, DATE)[0]!;

describe("tivoli", () => {
  test("is a source", () => expect(SOURCES).toContain("tivoli"));

  test("fireworks, not free since the entrance is paid; only the asked day", () => {
    expect(itemsOf("tivoli", { events: [row(), row({ date: "2030-12-26" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `tivoli:aaaa-1111-${DATE}`, source: "tivoli", kind: "event", title: "Planted fyrværkeri", date: DATE, time: "20:45", endTime: "21:00", venue: "Tivoli",
        address: "Vesterbrogade 3, 1630 København V", priceText: "Gratis med entré til Tivoli", priceMin: null, priceMax: null, free: null, audience: [], categories: ["Fyrværkeri"], indoor: false,
        url: "https://www.tivoli.dk/program/events/planted-fyrvaerkeri", extra: { description: "En planted hilsen til hele byen. I Tivoli: Haven.", onSale: null },
      }),
    ]);
  });

  test("the illuminations and a light installation, Santa's house, an event with its own price that is sold out, a cancelled one", () => {
    expect(one({ title: "Juleilluminationer", description: "Lasere, ild og vand på søen. Også kl. 20.30 og 21.30." })).toMatchObject({ categories: ["Lysshow"], audience: [] });
    expect(one({ title: "Planted lys", description: "Magisk lysinstallation foran Nimb." })).toMatchObject({ categories: ["Lysshow"], indoor: false });
    expect(one({ title: "Besøg Julemanden i hans hus på Plænen", description: "Julemanden hilser på store som små." })).toMatchObject({ categories: [], audience: ["børn"], indoor: true });
    expect(one({ title: "Planted middag", description: null, priceDKK: 495, free: false, soldOut: true })).toMatchObject({ categories: [], priceMin: 495, priceMax: 495, free: false, extra: { onSale: false } });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the programme and maps its rows", async () => {
    const urls: string[] = [];
    const slot = (startTime: string, endTime: string) => ({ content: { contentType: "eventTimeslot", id: startTime, properties: { startTime, endTime } }, settings: null });
    const entity = (id: string, path: string, entityName: string, slots: object[]) => ({
      contentType: "eventEntity", name: `${entityName} 2030`, id, route: { path },
      properties: {
        entityName, shortDescription: "Kort", meta_description: "En planted hilsen til hele byen", priceLow: null, priceHigh: null, priceExtraInfo: null,
        ticketLink: { url: "/shop/tivolikort" }, place: [{ name: "Haven" }], crmData: [{ properties: { timeslots: { items: slots } } }],
      },
    });
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return Response.json({
        total: 2,
        items: [
          entity("aaaa-1111", "/program/events/planted-fyrvaerkeri", "Planted fyrværkeri", [
            slot("2030-12-25T19:45:00.0000000Z", "2030-12-25T20:00:00.0000000Z"),
            slot("2030-12-26T19:45:00.0000000Z", "2030-12-26T20:00:00.0000000Z"),
          ]),
          // a concert in the same answer is not this source's
          entity("bbbb-2222", "/program/musik/planted-dj", "Planted DJ", [slot("2030-12-25T14:00:00.0000000Z", "2030-12-25T17:00:00.0000000Z")]),
        ],
      });
    }) as unknown as typeof fetch;
    const r = await fetchDay("tivoli", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toHaveLength(1);
    expect(urls[0]).toStartWith("https://www.tivoli.dk/api/content/umbraco/delivery/api/v2/content?");
    expect(r.items).toMatchObject([
      { id: `tivoli:aaaa-1111-${DATE}`, title: "Planted fyrværkeri", time: "20:45", endTime: "21:00", priceText: "Gratis med entré til Tivoli", free: null, categories: ["Fyrværkeri"], extra: { description: "En planted hilsen til hele byen. I Tivoli: Haven." } },
    ]);
  });
});
