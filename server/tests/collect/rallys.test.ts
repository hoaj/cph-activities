/** Rallys: the café and craft beer bar in Sydhavnen, from the events list on rallys.dk. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FROM_CHROME } from "../../src/collect/collector";
import { fetchDay } from "../../src/collect/fetch-day";
import * as N from "../../src/collect/normalise";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-18";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-rallys-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: `${DATE}-1830-rallys-quiz`, title: "Rallys Quiz", date: DATE, time: "18:30", venue: "Rallys", address: "Mozartsvej 9, 2450 København SV", area: "cph",
  priceDKK: 0, free: true, priceText: "GRATIS", soldOut: null, cancelled: false, description: "A planted quiz. Sign up by e-mail.",
  url: "https://rallys.dk/#scrollspyEvents", ticketUrl: null, ...over,
});

describe("rallys", () => {
  test("is a source, read from Chrome", () => {
    expect(SOURCES).toContain("rallys");
    expect(FROM_CHROME).toContain("rallys");
  });

  test("the quiz at Rallys, free, a quiz, indoors", () => {
    expect(N.rallys({ events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: `rallys:${DATE}-1830-rallys-quiz`, source: "rallys", kind: "event", title: "Rallys Quiz", date: DATE, time: "18:30",
        venue: "Rallys", address: "Mozartsvej 9, 2450 København SV", area: "cph", priceText: "GRATIS", priceMin: 0, priceMax: 0, free: true,
        categories: ["Quiz"], indoor: true, url: "https://rallys.dk/#scrollspyEvents",
        extra: { description: "A planted quiz. Sign up by e-mail.", onSale: null },
      }),
    ]);
  });

  test("an event elsewhere has no address and no indoor guess; only the asked day", () => {
    const [crawl] = N.rallys({ events: [row({ title: "Pubcrawl", venue: "Sydhavnen", address: null, priceDKK: 125, free: false, priceText: "125 Kr" })] }, DATE);
    expect(crawl).toMatchObject({ venue: "Sydhavnen", address: null, indoor: null, categories: [], priceMin: 125 });
    expect(N.rallys({ events: [row()] }, "2030-12-19")).toEqual([]);
  });

  test("fetchDay runs the real command on the front page and maps its rows", async () => {
    const urls: string[] = [];
    const item = (date: string, title: string) =>
      `<li class='note-item'><a href='#' class='note-link'><div class='row mb-1'><div class='col'>${date}</div><div class='col text-end'><strong>Tid:</strong> 18:30</div></div>` +
      `<div class='row'><div class='col'><h4 class='note-title'>${title}</h4></div></div><div class='row'><div class='col'>A planted quiz.</div></div>` +
      `<div class='row'><div class='col'>Rallys</div></div><div class='row'><div class='col text-end'><strong>Pris :</strong> GRATIS</div></div></a></li>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(`<!doctype html><html><body><ul class="note-grid">${item("18-12-30", "Rallys Quiz")}${item("19-12-30", "Other")}<li class='note-item'></li></ul></body></html>`, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }) as unknown as typeof fetch;
    const r = await fetchDay("rallys", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(urls.map((u) => new URL(u).pathname)).toEqual(["/"]);
    expect(r.items).toMatchObject([{ id: `rallys:${DATE}-1830-rallys-quiz`, source: "rallys", title: "Rallys Quiz", time: "18:30", venue: "Rallys", free: true, categories: ["Quiz"] }]);
  });
});
