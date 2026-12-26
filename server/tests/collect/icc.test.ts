/** ICC – Improv Comedy Copenhagen: improv shows from the theatre's own shows page. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2026-12-18";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-icc-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const show = (over: Record<string, unknown> = {}) => ({
  id: "P1@2026-12-18T20:00", title: "Planted Improv", date: DATE, time: "20:00", endTime: "21:30", venue: "The ICC Theatre",
  address: "Frederiksholms Kanal 2, 1220 København K", area: "kbh", soldOut: false, cancelled: false, ageFrom: 15,
  url: "https://icc.culmas.io/show/P1", ticketUrl: "https://icc.culmas.io/show/P1", description: "A planted improv show.", ...over,
});

describe("icc", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("icc");
  });

  test("a show with its venue, start and end, age, text and own page, indoors, with no price", () => {
    const [it] = itemsOf("icc", { events: [show()] }, DATE);
    expect(it).toMatchObject({
      id: "icc:P1@2026-12-18T20:00", source: "icc", kind: "event", title: "Planted Improv", date: DATE, time: "20:00", endTime: "21:30",
      venue: "The ICC Theatre", address: "Frederiksholms Kanal 2, 1220 København K", priceText: null, priceMin: null, free: null, ageFrom: 15,
      categories: ["Comedy", "Improv"], indoor: true, url: "https://icc.culmas.io/show/P1", extra: { description: "A planted improv show.", onSale: null },
    });
  });

  test("sold out is not on sale; cancelled says so", () => {
    expect(itemsOf("icc", { events: [show({ soldOut: true })] }, DATE)[0]!.extra.onSale).toBe(false);
    expect(itemsOf("icc", { events: [show({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
  });

  test("only the asked day", () => {
    expect(itemsOf("icc", { events: [show()] }, "2026-12-19")).toEqual([]);
  });

  test("fetchDay runs the real command on the shows page and maps its rows", async () => {
    const urls: string[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      const card = `<div class="_ProductCard_a5y5i_3"><aside><a href="/show/P1"><div class="_EventDateTime_w3mr2_4"><span class="_time_w3mr2_47"><time datetime="2026-12-18T19:00:00.000Z">20:00</time> – <time datetime="2026-12-18T20:30:00.000Z">21:30</time></span></div><div class=""> The ICC Theatre</div></a></aside><div><div class="_overlay_1927x_22">SOLD OUT</div><h3><a href="/show/P1">Planted Improv</a></h3><div class="_description_2cdur_37"><p>Planted.</p></div></div></div>`;
      const body = `<!doctype html><html><body><main><div><div class="_venueFilter_v9q3a_54"></div><div>${card}</div></div></main></body></html>`;
      return new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("icc", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(new URL(urls[0]!).pathname).toBe("/shows");
    expect(r.items).toMatchObject([
      { id: "icc:P1@2026-12-18T20:00", source: "icc", title: "Planted Improv", time: "20:00", endTime: "21:30", venue: "The ICC Theatre", extra: { onSale: false } },
    ]);
  });
});
