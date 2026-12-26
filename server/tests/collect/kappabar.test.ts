/** Kappa Bar CPH, the gaming bar in Rådhusstræde, from its own events page on kappabar.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-18";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-kappabar-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "1913", title: "Planted Quiz", date: DATE, time: "19:00", endTime: null, venue: "Kappa Bar CPH", address: "Rådhusstræde 4A, 1466 København K", area: "kbh",
  priceDKK: null, free: null, priceText: null, soldOut: null, cancelled: false, url: "https://kappabar.dk/copenhagen/events/#post-1913", ticketUrl: null, description: null, ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("kappabar", { events: [row(over)] }, DATE)[0]!;

describe("kappabar", () => {
  test("is a source", () => expect(SOURCES).toContain("kappabar"));

  test("a quiz, whose price the page does not state; only the asked day", () => {
    expect(itemsOf("kappabar", { events: [row(), row({ id: "1916", date: "2030-12-25" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "kappabar:1913", source: "kappabar", kind: "event", title: "Planted Quiz", date: DATE, time: "19:00", endTime: null, venue: "Kappa Bar CPH",
        address: "Rådhusstræde 4A, 1466 København K", priceText: null, priceMin: null, priceMax: null, free: null, audience: [], categories: ["Quiz"], indoor: true,
        url: "https://kappabar.dk/copenhagen/events/#post-1913", extra: { onSale: null },
      }),
    ]);
  });

  test("a tournament, a party, sold out and cancelled", () => {
    expect(one({ title: "World Cup FIFA Tournament" }).categories).toEqual(["Gaming"]);
    expect(one({ title: "Kappa 3 Kamp", description: "En turnering i Mario Kart" })).toMatchObject({ categories: ["Gaming"], extra: { description: "En turnering i Mario Kart" } });
    expect(one({ title: "Halloween Party" }).categories).toEqual([]);
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the events page and maps its rows", async () => {
    const urls: string[] = [];
    const text = (t: string) => `<div class="elementor-widget-text-editor">${t}</div>`;
    const tile = (id: number, title: string, start: string) =>
      `<article id="post-${id}" class="event---copenhagen type-event---copenhagen">${text(title)}<h2 class="elementor-heading-title">${title}</h2>${text(start)}</article>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(
        `<!doctype html><html><body><div id="events"><div class="ecs-posts" data-settings="{&quot;max_num_pages&quot;:1}">${tile(1, "Planted &amp; Quiz", `${DATE} 19:00:00`)}${tile(2, "Other Quiz", "2030-12-25 19:00:00")}</div></div></body></html>`,
        { headers: { "content-type": "text/html; charset=UTF-8" } },
      );
    }) as unknown as typeof fetch;
    const r = await fetchDay("kappabar", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://kappabar.dk/copenhagen/events/"]);
    expect(r.items).toMatchObject([{ id: "kappabar:1", title: "Planted & Quiz", time: "19:00", categories: ["Quiz"], free: null }]);
  });
});
