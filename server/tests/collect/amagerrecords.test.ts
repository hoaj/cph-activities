/** Amager Records, the record shop with a café and bar on Amagerbrogade, from its ticket list on place2book. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-amagerrecords-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "900001", title: "Planted Trio", date: DATE, time: "19:30", endTime: null, venue: "Amager Records", address: "Amagerbrogade 135, 2300 København S", area: "kbh",
  priceDKK: 100, free: false, priceText: "100 kr. + 6,94 kr. gebyr", soldOut: null, cancelled: false, url: "https://place2book.com/da/sw2/sales/plant3d001",
  ticketUrl: "https://place2book.com/da/sw2/sales/plant3d001", description: "En intim koncert med jazzens stille sider.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("amagerrecords", { events: [row(over)] }, DATE)[0]!;

describe("amagerrecords", () => {
  test("is a source", () => expect(SOURCES).toContain("amagerrecords"));

  test("a concert with its ticket price; only the asked day", () => {
    expect(itemsOf("amagerrecords", { events: [row(), row({ id: "900002", date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "amagerrecords:900001", source: "amagerrecords", kind: "event", title: "Planted Trio", date: DATE, time: "19:30", endTime: null, venue: "Amager Records",
        address: "Amagerbrogade 135, 2300 København S", priceText: "100 kr. + 6,94 kr. gebyr", priceMin: 100, priceMax: 100, free: false, audience: [], categories: ["Koncert"],
        indoor: true, url: "https://place2book.com/da/sw2/sales/plant3d001", extra: { description: "En intim koncert med jazzens stille sider.", onSale: null },
      }),
    ]);
  });

  test("an act whose text names no music, a free one, sold out, cancelled", () => {
    expect(one({ title: "Planted aften", description: "Kom og hyg." })).toMatchObject({ categories: [], indoor: true });
    expect(one({ description: null })).toMatchObject({ categories: ["Koncert"] });
    expect(one({ priceDKK: 0, free: true, priceText: "Gratis" })).toMatchObject({ priceMin: 0, free: true, priceText: "Gratis" });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the list and the sale pages, and maps its rows", async () => {
    const urls: string[] = [];
    const listed = (id: string, beginAt: string, name = "Planted Trio") => ({
      seccode: `plant${id}`, id, name, venueName: "Amager Records", type: "event", eventType: "standard", timezone: "Europe/Copenhagen", beginAt, endAt: beginAt,
      venueAddress: { address1: "Amagerbrogade 135", address2: "", city: "København S", postal: "2300" }, soldOut: false, waitingList: false, ticketsLeft: null,
      saleUrl: `/da/sw2/sales/plant${id}`, eventMakerSeccode: "onpt7deinm",
    });
    const sale = (code: string) => ({
      id: 1, seccode: code, name: "Planted Trio", soldOut: false, eventDetail: { descriptionLong: "<p>En intim koncert &ndash; A &amp; B</p>", descriptionShort: null },
      tickets: [{ id: 1, name: "Standard", priceType: "normal", priceAmount: 10000, fee: 694, totalAmount: 10694, soldOut: false, ticketsDisabled: false }],
    });
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      const code = /\/da\/sales\/api\/v2\/events\/([a-z0-9]+)$/.exec(new URL(url).pathname)?.[1];
      if (code) return Response.json(sale(code));
      return Response.json([
        listed("900001", "2030-12-20T18:30:00Z"),
        listed("900002", "2030-12-20T20:30:00Z", "UDSOLGT: Planted Kvartet"),
        listed("900003", "2030-12-21T18:30:00Z"),
      ]);
    }) as unknown as typeof fetch;
    const r = await fetchDay("amagerrecords", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls.map((u) => new URL(u).origin + new URL(u).pathname)).toEqual([
      "https://place2book.com/sales/api/v3/events",
      "https://place2book.com/da/sales/api/v2/events/plant900001",
      "https://place2book.com/da/sales/api/v2/events/plant900002",
    ]);
    expect(r.items).toMatchObject([
      { id: "amagerrecords:900001", title: "Planted Trio", time: "19:30", venue: "Amager Records", address: "Amagerbrogade 135, 2300 København S", priceMin: 100, categories: ["Koncert"], extra: { description: "En intim koncert – A & B", onSale: null } },
      { id: "amagerrecords:900002", title: "Planted Kvartet", time: "21:30", extra: { onSale: false } },
    ]);
  });
});
