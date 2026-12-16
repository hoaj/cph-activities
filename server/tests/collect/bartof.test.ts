/** Bartof Café: the café on Nordre Fasanvej, Frederiksberg, from its own programme on bartofcafe.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay, type Round } from "../../src/collect/fetch-day";
import * as N from "../../src/collect/normalise";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-17";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-bartof-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const BILLETTO = "https://billetto.dk/e/planted-koncert-billetter-1";
const row = (over: Record<string, unknown> = {}) => ({
  id: `${DATE}-2000-stand-up-comedy-open-mic-december-2030`, title: "Stand Up Comedy – Open Mic – December 2030", date: DATE, time: "20:00",
  venue: "Bartof Café", address: "Nordre Fasanvej 46, 2000 Frederiksberg", area: "cph", priceMinDKK: 0, priceMaxDKK: 0, free: true, priceText: "Gratis",
  soldOut: null, cancelled: false, url: "https://bartofcafe.dk/#program", ticketUrl: null, description: "A planted open mic.\nCome early!", ...over,
});

describe("bartof", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("bartof");
  });

  test("the open mic: free, comedy, indoors, linked to the programme", () => {
    expect(N.bartof({ events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: `bartof:${DATE}-2000-stand-up-comedy-open-mic-december-2030`, source: "bartof", kind: "event", title: "Stand Up Comedy – Open Mic – December 2030",
        date: DATE, time: "20:00", venue: "Bartof Café", address: "Nordre Fasanvej 46, 2000 Frederiksberg", area: "cph", priceText: "Gratis",
        priceMin: 0, priceMax: 0, free: true, categories: ["Comedy"], indoor: true, url: "https://bartofcafe.dk/#program",
        extra: { description: "A planted open mic. Come early!", onSale: null },
      }),
    ]);
  });

  test("a sold-out concert links to its tickets; a cancelled one says so; only the asked day", () => {
    const [concert, cancelled] = N.bartof(
      {
        events: [
          row({ id: "a", title: "Planted Trio – jazz", priceMinDKK: 150, priceMaxDKK: 150, free: false, priceText: "150 DKK", soldOut: true, ticketUrl: BILLETTO }),
          row({ id: "b", title: "Planted Duo", cancelled: true }),
        ],
      },
      DATE,
    );
    expect(concert).toMatchObject({ categories: ["Koncert"], priceMin: 150, free: false, url: BILLETTO, extra: { onSale: false } });
    expect(cancelled).toMatchObject({ extra: { cancelled: true } });
    expect(N.bartof({ events: [row()] }, "2030-12-18")).toEqual([]);
  });

  test("Koncert only when the title or text says music; Comedy only for stand-up, an open mic or a comedy show", () => {
    const cats = (title: string, description: string | null = null) => N.bartof({ events: [row({ title, description })] }, DATE)[0]!.categories;
    expect(cats("Planted Trio – swing")).toEqual(["Koncert"]);
    expect(cats("Planted – Vinterjazz 2030")).toEqual(["Koncert"]);
    expect(cats("Dobbeltkoncert med Planted")).toEqual(["Koncert"]);
    expect(cats("Planted Hansen", "Live musik hele aftenen.")).toEqual(["Koncert"]);
    expect(cats("Fernisering – nye billeder")).toEqual([]);
    expect(cats("Julefrokost")).toEqual([]);
    expect(cats("Standup Comedy – Open Mic")).toEqual(["Comedy"]);
    expect(cats("Planted Comedy Show")).toEqual(["Comedy"]);
    expect(cats("Comedy of Errors – jazz af Planted Kvartet")).toEqual(["Koncert"]);
  });

  test("fetchDay runs the real command on the front page and maps its rows", async () => {
    const urls: string[] = [];
    const event = (head: string, title: string, ticket = "") =>
      `<div class="accordionButton odd"><h3>${head}${ticket && `<div class="ticket ticket_top_pos" onclick="window.open('${ticket}','_blank')"></div>`}</h3>${title}</div>` +
      `<div class="accordionContent"><div class="accordionInnerContent"><div class="accordionText"><p>A planted text.</p></div></div></div><div class='horz_spacer_down'></div>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(
        `<!doctype html><html><body><div class="accordionWrapper">${event("17.12.2030 &#183; 20.00 &#183; Gratis", "Stand Up Comedy &#8211; Open Mic")}${event("17.12.2030 &#183; 15.00 &#183; 100 DKK", "UDSOLGT &#8211; Planted Trio", BILLETTO)}${event("18.12.2030 &#183; 20.00 &#183; Gratis", "Other")}<div></div></div></body></html>`,
        { headers: { "content-type": "text/html; charset=UTF-8" } },
      );
    }) as unknown as typeof fetch;
    const r = await fetchDay("bartof", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(urls.map((u) => new URL(u).pathname)).toEqual(["/"]);
    expect(r.items).toMatchObject([
      { id: `bartof:${DATE}-1500-planted-trio`, source: "bartof", title: "Planted Trio", time: "15:00", priceMin: 100, categories: ["Koncert"], url: BILLETTO, extra: { onSale: false } },
      { id: `bartof:${DATE}-2000-stand-up-comedy-open-mic`, source: "bartof", title: "Stand Up Comedy – Open Mic", time: "20:00", free: true, categories: ["Comedy"] },
    ]);
  });

  test("in one visit the programme is read once for every date (#299)", async () => {
    const urls: string[] = [];
    const event = (head: string, title: string) =>
      `<div class="accordionButton odd"><h3>${head}</h3>${title}</div><div class="accordionContent"><div class="accordionInnerContent"><div class="accordionText"><p>A planted text.</p></div></div></div><div class='horz_spacer_down'></div>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(`<!doctype html><html><body><div class="accordionWrapper">${event("17.12.2030 &#183; 20.00 &#183; Gratis", "Planted Open Mic")}${event("19.12.2030 &#183; 21.00 &#183; Gratis", "Planted Duo")}</div></body></html>`, { headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    const round: Round = new Map();
    const day = (date: string) => fetchDay("bartof", date, { deps: { fetch: fake, stateRoot, retryDelays: [] }, round });
    const [first, later, none] = [await day(DATE), await day("2030-12-19"), await day("2030-12-18")];
    expect(urls).toHaveLength(1);
    expect([first.calls, later.calls, none.calls]).toEqual([1, 0, 0]);
    expect([first, later, none].map((r) => r.items.map((i) => i.title))).toEqual([["Planted Open Mic"], ["Planted Duo"], []]);
    expect(round.get("bartof")).toMatchObject({ from: DATE, to: "2030-12-31" });
    // a date past what was asked for is asked again
    await day("2031-01-02");
    expect(urls).toHaveLength(2);
  });
});
