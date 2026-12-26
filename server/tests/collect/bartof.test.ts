/** Bartof Café: the café on Nordre Fasanvej, Frederiksberg, from its own programme on bartofcafe.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay, type Visit } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-17";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-bartof-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const BILLETTO = "https://billetto.dk/e/planted-koncert-billetter-1";
const row = (over: Record<string, unknown> = {}) => ({
  id: `${DATE}-2000-stand-up-comedy-open-mic-december-2030`, title: "Stand Up Comedy – Open Mic – December 2030", date: DATE, time: "20:00",
  venue: "Bartof Café", address: "Nordre Fasanvej 46, 2000 Frederiksberg", area: "kbh", priceMinDKK: 0, priceMaxDKK: 0, free: true, priceText: "Gratis",
  soldOut: null, cancelled: false, url: "https://bartofcafe.dk/#program", ticketUrl: null, description: "A planted open mic.\nCome early!", ...over,
});

describe("bartof", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("bartof");
  });

  test("the open mic: free, comedy, indoors, linked to the programme", () => {
    expect(itemsOf("bartof", { events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: `bartof:${DATE}-2000-stand-up-comedy-open-mic-december-2030`, source: "bartof", kind: "event", title: "Stand Up Comedy – Open Mic – December 2030",
        date: DATE, time: "20:00", venue: "Bartof Café", address: "Nordre Fasanvej 46, 2000 Frederiksberg", area: "kbh", priceText: "Gratis",
        priceMin: 0, priceMax: 0, free: true, categories: ["Comedy"], indoor: true, url: "https://bartofcafe.dk/#program",
        extra: { description: "A planted open mic. Come early!", onSale: null },
      }),
    ]);
  });

  test("a sold-out concert links to its tickets; a cancelled one says so; only the asked day", () => {
    const [concert, cancelled] = itemsOf("bartof", 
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
    expect(itemsOf("bartof", { events: [row()] }, "2030-12-18")).toEqual([]);
  });

  test("Koncert only when the title or text says music; Comedy only for stand-up, an open mic or a comedy show", () => {
    const cats = (title: string, description: string | null = null) => itemsOf("bartof", { events: [row({ title, description })] }, DATE)[0]!.categories;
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

  // one visit of the collector: the programme, planted with the given events (`DD.MM.YYYY HH.MM` and title), and the URLs asked
  const site = (events: [string, string][], fail = 0) => {
    const urls: string[] = [];
    const item = ([when, title]: [string, string]) =>
      `<div class="accordionButton odd"><h3>${when} &#183; Gratis</h3>${title}</div><div class="accordionContent"><div class="accordionInnerContent"><div class="accordionText"><p>A planted text.</p></div></div></div><div class='horz_spacer_down'></div>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      if (urls.length <= fail) return new Response("down", { status: 503 });
      return new Response(`<!doctype html><html><body><div class="accordionWrapper">${events.map(item).join("")}</div></body></html>`, { headers: { "content-type": "text/html; charset=UTF-8" } });
    }) as unknown as typeof fetch;
    return { urls, day: (date: string, visit: Visit) => fetchDay("bartof", date, { deps: { fetch: fake, stateRoot, retryDelays: [] }, visit }) };
  };
  const PLANTED: [string, string][] = [["17.12.2030 &#183; 20.00", "Planted Open Mic"], ["19.12.2030 &#183; 21.00", "Planted Duo"]];

  test("one visit asks the programme once for all its dates, and each date keeps its own (#299)", async () => {
    const { urls, day } = site(PLANTED);
    const visit: Visit = { dates: [DATE, "2030-12-18", "2030-12-19"] };
    const [first, none, later] = [await day(DATE, visit), await day("2030-12-18", visit), await day("2030-12-19", visit)];
    expect(urls).toHaveLength(1);
    expect([first.calls, none.calls, later.calls]).toEqual([1, 0, 0]);
    expect([first, none, later].map((r) => [r.ok, r.items.map((i) => i.title)])).toEqual([[true, ["Planted Open Mic"]], [true, []], [true, ["Planted Duo"]]]);
    expect(visit.answer).toMatchObject({ from: DATE, to: "2030-12-19" });
    // a date that is not the visit's to share (today) is asked on its own
    await day("2031-01-02", visit);
    expect(urls).toHaveLength(2);
  });

  test("when the visit's one call fails, the visit asks date by date (#299)", async () => {
    const { urls, day } = site(PLANTED, 1);
    const visit: Visit = { dates: [DATE, "2030-12-19"] };
    const first = await day(DATE, visit);
    expect([first.ok, first.calls, first.items.map((i) => i.title)]).toEqual([true, 2, ["Planted Open Mic"]]);
    expect(visit.perDate).toBe(true);
    expect((await day("2030-12-19", visit)).items.map((i) => i.title)).toEqual(["Planted Duo"]);
    expect(urls).toHaveLength(3);
  });

  test("an answer that fills its --limit may lack the last dates: the visit asks date by date (#299)", async () => {
    const many = Array.from({ length: 300 }, (_, i): [string, string] => [`17.12.2030 &#183; ${String(10 + Math.floor(i / 60)).padStart(2, "0")}.${String(i % 60).padStart(2, "0")}`, `Planted ${i}`]);
    const { urls, day } = site(many);
    const visit: Visit = { dates: [DATE, "2030-12-19"] };
    expect((await day(DATE, visit)).items).toHaveLength(300);
    expect(visit.perDate).toBe(true);
    expect(urls).toHaveLength(2);
  });
});
