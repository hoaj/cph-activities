/** Dorthea's Bar on Utterslev Torv, from its own ticket shop on pretix (billetter.dortheasbar.dk). Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const ORIGIN = "https://billetter.dortheasbar.dk";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-dortheasbar-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `popquiz-99-${DATE}-1900`, title: "Planted popquiz", date: DATE, time: "19:00", endTime: "21:00", venue: "Dorthea's Bar", address: "Utterslev Torv 6, 2400 København NV", area: "kbh",
  priceDKK: 25, free: false, priceText: "25 kr.", soldOut: null, cancelled: false, url: `${ORIGIN}/popquiz-99/`, ticketUrl: `${ORIGIN}/popquiz-99/`,
  description: "Hold på højst 6", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("dortheasbar", { events: [row(over)] }, DATE)[0]!;

describe("dortheasbar", () => {
  test("is a source", () => expect(SOURCES).toContain("dortheasbar"));

  test("a quiz at the bar, indoors, with its ticket price; only the asked day", () => {
    expect(itemsOf("dortheasbar", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `dortheasbar:popquiz-99-${DATE}-1900`, source: "dortheasbar", kind: "event", title: "Planted popquiz", date: DATE, time: "19:00", endTime: "21:00", venue: "Dorthea's Bar",
        address: "Utterslev Torv 6, 2400 København NV", priceText: "25 kr.", priceMin: 25, priceMax: 25, free: false, audience: [], categories: ["Quiz"], indoor: true,
        url: `${ORIGIN}/popquiz-99/`, extra: { description: "Hold på højst 6", onSale: null },
      }),
    ]);
  });

  test("banko, speed dating, the book club, a crafts night, stalls on the square; a range of prices, a free sign-up, sold out, cancelled", () => {
    expect(one({ title: "Den store julebanko" })).toMatchObject({ categories: ["Banko"], audience: [] });
    expect(one({ title: "Hetero Speeddating" })).toMatchObject({ categories: ["Dating"], audience: ["voksne"] });
    expect(one({ title: "Bogklub - Planted" })).toMatchObject({ categories: ["Bogklub"] });
    expect(one({ title: "Bryg & Julebroderi" })).toMatchObject({ categories: ["Håndarbejde"], indoor: true });
    expect(one({ title: "Jul på torvet - standplads" })).toMatchObject({ categories: ["Julemarked"], indoor: false });
    expect(one({ priceDKK: null, priceText: "25–50 kr." })).toMatchObject({ priceMin: 25, priceMax: 50, free: false });
    expect(one({ priceDKK: 0, free: true, priceText: "Gratis" })).toMatchObject({ priceMin: 0, priceMax: 0, free: true });
    expect(one({ soldOut: true })).toMatchObject({ extra: { onSale: false } });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the shop's widgets and maps its rows", async () => {
    const urls: string[] = [];
    // one event on the asked day and one the day after, each with its own page
    const event = (date: string) => ({
      name: "Planted popquiz", time: "19:00 – 21:00", continued: false, location: "Utterslevtorv 6, copenhagen", date_range: "…",
      availability: { color: "green", text: "Køb nu", reason: "ok" }, event_url: `${ORIGIN}/popquiz-${date.slice(8)}/`, subevent: null,
    });
    const day = (date: string) => ({ day: Number(date.slice(8)), date, events: date === "2030-12-19" ? [] : [event(date)] });
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      if (new URL(url).pathname === "/widget/product_list") return Response.json({ list_type: "calendar", weeks: [[null, ...["2030-12-19", DATE, "2030-12-21"].map(day)]] });
      return Response.json({
        frontpage_text: "<p>A &amp; B</p>",
        items_by_category: [{ id: null, items: [{ id: 1, name: "Tilmeld dit hold", price: { gross: "25.00" }, variations: [] }] }],
      });
    }) as unknown as typeof fetch;
    const r = await fetchDay("dortheasbar", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual([`${ORIGIN}/widget/product_list?style=calendar&date=2030-12`, `${ORIGIN}/popquiz-20/widget/product_list`]);
    expect(r.items).toMatchObject([
      { id: `dortheasbar:popquiz-20-${DATE}-1900`, title: "Planted popquiz", time: "19:00", endTime: "21:00", venue: "Dorthea's Bar", priceMin: 25, categories: ["Quiz"], extra: { description: "A & B" } },
    ]);
  });
});
