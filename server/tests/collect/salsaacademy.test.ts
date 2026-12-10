/** Copenhagen Salsa Academy: socials, matinées and workshops from the school's own calendar. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import * as N from "../../src/collect/normalise";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-14";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-salsaacademy-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: "2326", title: "CSA Latin Social: Workshop & Party", date: DATE, time: "19:15", venue: "Copenhagen Salsa Academy", address: "Kastanie Alle 20, 2720 Vanløse",
  area: "cph", priceMinDKK: 70, priceMaxDKK: 225, free: false, priceText: "70,- kr; 225,- kr DROP IN", soldOut: null, cancelled: false,
  url: "https://copenhagensalsaacademy.dk/events-kalender/", ticketUrl: "https://copenhagensalsaacademy.dk/product/planted-social/", description: "A planted social.\nParty 21:00", ...over,
});

describe("salsaacademy", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("salsaacademy");
  });

  test("a social with its start, price, place and ticket page", () => {
    expect(N.salsaacademy({ events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: "salsaacademy:2326", source: "salsaacademy", kind: "event", title: "CSA Latin Social: Workshop & Party", date: DATE, time: "19:15",
        venue: "Copenhagen Salsa Academy", address: "Kastanie Alle 20, 2720 Vanløse", area: "cph", priceText: "70,- kr; 225,- kr DROP IN", priceMin: 70,
        priceMax: 225, free: false, audience: [], categories: ["Dans"], indoor: true, url: "https://copenhagensalsaacademy.dk/product/planted-social/",
        extra: { description: "A planted social. Party 21:00", onSale: null },
      }),
    ]);
  });

  test("kids' events are for children; sold out and cancelled say so", () => {
    expect(N.salsaacademy({ events: [row({ title: "CSA Kids: Dance & Play" })] }, DATE)[0]!.audience).toEqual(["børn"]);
    expect(N.salsaacademy({ events: [row({ soldOut: true })] }, DATE)[0]!.extra.onSale).toBe(false);
    expect(N.salsaacademy({ events: [row({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
  });

  test("without a ticket page the calendar is the link; only the asked day", () => {
    expect(N.salsaacademy({ events: [row({ ticketUrl: null })] }, DATE)[0]!.url).toBe("https://copenhagensalsaacademy.dk/events-kalender/");
    expect(N.salsaacademy({ events: [row()] }, "2030-12-15")).toEqual([]);
  });

  test("fetchDay runs the real command on the calendar page and maps its rows", async () => {
    const urls: string[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      const card = (id: string, title: string, when: string) =>
        `<div class="csa-ev-card"><div class="csa-ev-body"><div class="csa-ev-date">${when}</div><h3 class="csa-ev-title">${title}</h3><input type="checkbox" class="csa-ev-toggle" id="csaev${id}"><div class="csa-ev-desc"><p>ℹ︎Price:<br />50,- kr. online<br />70,- kr. drop in</p><p>ℹ︎Address: Kastanie Alle 20, 1st 2720 Vanløse, Copenhagen</p></div><a class="csa-ev-btn" href="https://copenhagensalsaacademy.dk/product/salsa-matinee/">Billetter</a></div></div>`;
      const body = `<!doctype html><html><body><div class="csa-events">${card("2323", "Salsa Matinée Saturdays", "14. december 2030 · kl. 12:15")}${card("3506", "New Year Social", "2. januar 2031 · kl. 19:30")}</div></body></html>`;
      return new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("salsaacademy", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(new URL(urls[0]!).pathname).toBe("/events-kalender/");
    expect(r.items).toMatchObject([
      { id: "salsaacademy:2323", source: "salsaacademy", title: "Salsa Matinée Saturdays", time: "12:15", venue: "Copenhagen Salsa Academy", priceMin: 50, priceMax: 70, address: "Kastanie Alle 20, 1st 2720 Vanløse, Copenhagen" },
    ]);
  });
});
