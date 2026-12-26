/** Rundetaarn, the Round Tower, from its own "Det sker" pages on rundetaarn.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
// a Monday: the observatory is open on Mondays
const DATE = "2030-12-16";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-rundetaarn-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: `besoeg-observatoriet-${DATE}-1800`, title: "Besøg Observatoriet", category: "Astronomi", date: DATE, time: "18:00", endTime: "21:00", venue: "Rundetaarn", room: "Observatoriet",
  address: "Købmagergade 52A, 1150 København K", area: "kbh", priceDKK: null, free: null, priceText: "Inkluderet i entré", soldOut: null, cancelled: false,
  url: "https://www.rundetaarn.dk/event/besoeg-observatoriet/", ticketUrl: null, description: "Kig gennem kikkerten hver mandag og tirsdag.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("rundetaarn", { events: [row(over)] }, DATE)[0]!;

describe("rundetaarn", () => {
  test("is a source", () => expect(SOURCES).toContain("rundetaarn"));

  test("an observatory evening, not free since the entrance is paid; only the asked day", () => {
    expect(itemsOf("rundetaarn", { events: [row(), row({ date: "2030-12-17" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `rundetaarn:besoeg-observatoriet-${DATE}-1800`, source: "rundetaarn", kind: "event", title: "Besøg Observatoriet", date: DATE, time: "18:00", endTime: "21:00",
        venue: "Rundetaarn", address: "Købmagergade 52A, 1150 København K", priceText: "Inkluderet i entré", priceMin: null, priceMax: null, free: null, audience: [],
        categories: ["Astronomi"], indoor: true, url: "https://www.rundetaarn.dk/event/besoeg-observatoriet/", extra: { description: "Kig gennem kikkerten hver mandag og tirsdag.", onSale: null },
      }),
    ]);
  });

  test("a concert with a price, one for children, one with no kind, a sold-out one, a cancelled one", () => {
    expect(one({ title: "Planted koncert", category: "Koncert", priceDKK: 120, free: false })).toMatchObject({ categories: ["Koncert"], priceMin: 120, priceMax: 120, free: false });
    expect(one({ title: "Lysets tøven i børnehøjde", category: "Koncert", description: null })).toMatchObject({ audience: ["børn"] });
    expect(one({ category: null })).toMatchObject({ categories: [] });
    expect(one({ soldOut: true })).toMatchObject({ extra: { onSale: false } });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the pages and maps its rows", async () => {
    const urls: string[] = [];
    const item = (slug: string, kind: string, header: string, title: string) =>
      `<a href="https://www.rundetaarn.dk/event/${slug}/" class="event-item ${kind}"><div class="event-info"><div class="small-header">${header}</div></div><div class="event-teaser"><h3>${title}</h3><p>A &amp; B.</p></div></a>`;
    const list = `<div class="event-grid content">${item("planted-udstilling", "udstilling", "Udstilling", "Planted udstilling")}${item("planted-koncert", "koncert", "Koncert", "Planted koncert")}${item("besoeg-observatoriet", "astronomi", "Astronomi / Observatoriet", "Besøg Observatoriet")}</div>
      <script type="application/ld+json">${JSON.stringify({ "@graph": [{ openingHoursSpecification: [{ dayOfWeek: ["Monday", "Tuesday"], opens: "10:00", closes: "21:00" }] }] })}</script>`;
    const info = (label: string, value: string) => `<div class="info-item"><div class="small-header">${label}</div><div class="info-text">${value}</div></div>`;
    const page = (title: string, dato: string, tid: string, pris: string, text: string) =>
      `<main><div class="event-info content"><h1>${title}</h1>${info("Dato", dato)}${info("Tid", tid)}${info("Pris", pris)}</div><div class="content regular"><p>${text}</p></div></main>`;
    const pages: Record<string, string> = {
      "/det-sker/": list,
      "/event/planted-koncert/": page("Planted koncert", "16.12.2030", "16:30", "Gratis når entré er betalt", "Kom enten kl. 16.30 og igen kl. 17.30."),
      "/event/besoeg-observatoriet/": page("Besøg Observatoriet", "05.10.2030<br>-<br>30.03.2031", "18:00 - 21:00", "Inkluderet i entré", "Hver mandag og tirsdag kl. 18-21."),
    };
    const fake = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      urls.push(url);
      const body = pages[new URL(url).pathname];
      return new Response(body ? `<!doctype html><html><body>${body}</body></html>` : "not found", { status: body ? 200 : 404, headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("rundetaarn", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    // the exhibition's page is never asked for
    expect(urls).toEqual([
      "https://www.rundetaarn.dk/det-sker/",
      "https://www.rundetaarn.dk/event/planted-koncert/",
      "https://www.rundetaarn.dk/event/besoeg-observatoriet/",
    ]);
    expect(r.items).toMatchObject([
      { id: `rundetaarn:planted-koncert-${DATE}-1630`, title: "Planted koncert", time: "16:30", categories: ["Koncert"], free: null, extra: { description: "A & B." } },
      { id: `rundetaarn:planted-koncert-${DATE}-1730`, time: "17:30" },
      { id: `rundetaarn:besoeg-observatoriet-${DATE}-1800`, time: "18:00", endTime: "21:00", categories: ["Astronomi"], priceText: "Inkluderet i entré" },
    ]);
  });
});
