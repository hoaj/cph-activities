/** Bodenhoffs Bageri, from the season's calendar on its own events page, bodenhoffs.dk/events. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-22";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-bodenhoffs-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "9001", title: "Planted nytårsløb", category: "Løb og træning", date: DATE, time: "10:00", endTime: "11:30", venue: "Bodenhoff Christianshavn",
  address: "Torvegade 50, 1400 København K", area: "kbh", priceDKK: 50, free: false, priceText: "50 kr / person", soldOut: null, cancelled: false,
  url: "https://www.bodenhoffs.dk/events", ticketUrl: "https://www.bodenhoffs.dk/shop-nu/events", description: "Vi løber 5 km.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("bodenhoffs", { events: [row(over)] }, DATE)[0]!;

describe("bodenhoffs", () => {
  test("is a source", () => expect(SOURCES).toContain("bodenhoffs"));

  test("a run from the shop, out of doors; only the asked day", () => {
    expect(itemsOf("bodenhoffs", { events: [row(), row({ id: "9002", date: "2030-12-23" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "bodenhoffs:9001", source: "bodenhoffs", kind: "event", title: "Planted nytårsløb", date: DATE, time: "10:00", endTime: "11:30", venue: "Bodenhoff Christianshavn",
        address: "Torvegade 50, 1400 København K", priceText: "50 kr / person", priceMin: 50, priceMax: 50, free: false, audience: [], categories: ["Løb"], indoor: false,
        url: "https://www.bodenhoffs.dk/events", extra: { description: "Vi løber 5 km.", onSale: null },
      }),
    ]);
  });

  test("the saunagus, a course and the Krummeklub for children, the knitting club sold out, a free run, a cancelled one", () => {
    expect(one({ title: "Fastelavnsbollegus med Bodenhoff", category: "Saunagus", venue: "SaunaYard" })).toMatchObject({ categories: ["Saunagus"], audience: [], indoor: true, venue: "SaunaYard" });
    expect(one({ title: "Lagkagekursus i Valby", category: "Kursus" })).toMatchObject({ categories: ["Kursus"], audience: [], indoor: true });
    expect(one({ title: "Krummeklubbens Fastelavnsbollekursus", category: "Krummeklub" })).toMatchObject({ categories: ["Kursus"], audience: ["børn"], indoor: true });
    expect(one({ title: "Strikkeklub i Valby", category: "Strikkeklub", soldOut: true })).toMatchObject({ categories: ["Strikkeklub"], indoor: true, extra: { onSale: false } });
    expect(one({ priceDKK: 0, free: true, priceText: "Gratis" })).toMatchObject({ categories: ["Løb"], free: true, priceMin: 0, priceMax: 0 });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the events page and maps its rows", async () => {
    const urls: string[] = [];
    const event = (id: number, start: string, slut: string) => ({
      id, vare: 3500001, titel: "Planted saunagus", sted: "SaunaYard, Otto Busses Vej 7X, København SV", start, slut, pris: 199, enhed: "person", ledige: 6,
      status: "open", venteliste: false, foto: 1, spor: [1], maerkat: "Saunagus", faa: true, afbud: "", farve: "", link: "", partner: "",
    });
    const page = `<!doctype html><html><body><main id="main-content"><div class="v2-ev-track">` +
      `<article class="v2-ev-card" data-event-id="1"><div class="v2-ev-card-back"><div class="v2-ev-card-text"><p>Gus &amp; kaffe</p></div></div></article></div>` +
      `<script type="application/json" data-ev-data>${JSON.stringify({ spor: [], events: [event(1, `${DATE}T09:30`, `${DATE}T10:30`), event(2, "2030-12-23T09:30", "2030-12-23T10:30")] })}</script></main></body></html>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("bodenhoffs", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://www.bodenhoffs.dk/events"]);
    expect(r.items).toMatchObject([
      { id: "bodenhoffs:1", title: "Planted saunagus", time: "09:30", endTime: "10:30", venue: "SaunaYard", address: "Otto Busses Vej 7X, 2450 København SV", priceMin: 199, categories: ["Saunagus"], extra: { description: "Gus & kaffe" } },
    ]);
  });
});
