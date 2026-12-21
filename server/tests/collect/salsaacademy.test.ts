/** Copenhagen Salsa Academy: socials, matinées and workshops from the school's own calendar. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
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
    expect(itemsOf("salsaacademy", { events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: "salsaacademy:2326", source: "salsaacademy", kind: "event", title: "CSA Latin Social: Workshop & Party", date: DATE, time: "19:15",
        venue: "Copenhagen Salsa Academy", address: "Kastanie Alle 20, 2720 Vanløse", area: "cph", priceText: "70,- kr; 225,- kr DROP IN", priceMin: 70,
        priceMax: 225, free: false, audience: [], categories: ["Dans"], indoor: true, url: "https://copenhagensalsaacademy.dk/product/planted-social/",
        extra: { description: "A planted social. Party 21:00", onSale: null },
      }),
    ]);
  });

  test("kids' events are for children; sold out and cancelled say so", () => {
    expect(itemsOf("salsaacademy", { events: [row({ title: "CSA Kids: Dance & Play" })] }, DATE)[0]!.audience).toEqual(["børn"]);
    expect(itemsOf("salsaacademy", { events: [row({ soldOut: true })] }, DATE)[0]!.extra.onSale).toBe(false);
    expect(itemsOf("salsaacademy", { events: [row({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
  });

  test("an evening the calendar puts elsewhere keeps its own place and no school address", () => {
    expect(itemsOf("salsaacademy", { events: [row({ title: "Palladium Salsa Night @ Folketeatret", venue: "Folketeatret", address: null })] }, DATE)[0]).toMatchObject({ venue: "Folketeatret", address: null });
  });

  test("without a ticket page the calendar is the link; only the asked day", () => {
    expect(itemsOf("salsaacademy", { events: [row({ ticketUrl: null })] }, DATE)[0]!.url).toBe("https://copenhagensalsaacademy.dk/events-kalender/");
    expect(itemsOf("salsaacademy", { events: [row()] }, "2030-12-15")).toEqual([]);
  });

  test("fetchDay runs the real command on the calendar page and maps its rows", async () => {
    const urls: string[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      const card = (day: string, mon: string, title: string, when: string) =>
        `<div class="cA-r"><div class="cA-d"><b>${day}</b><span>${mon}</span></div><div class="cA-t"><h3>${title}</h3><p>${when}</p></div><a class="cA-b" href="https://copenhagensalsaacademy.dk/product/salsa-matinee/">Billetter</a><div class="cA-i"><div class="cA-ii"><p class="cA-in">Hyggelig lørdagsdans med 100 % salsamusik, kaffe og venner.</p><div class="cA-p"><div class="cA-pt">12:00</div><div class="cA-px">Doors open</div></div></div></div></div>`;
      const body = `<!doctype html><html><body><div class="csa-cal"><div class="cA-m">december 2030</div>${card("14", "dec", "Salsa Matinée Saturdays", "Lørdag · kl. 12:15–14:15")}<div class="cA-m">januar 2031</div>${card("2", "jan", "New Year Social", "Lørdag · kl. 19:30–00:30")}</div></body></html>`;
      return new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("salsaacademy", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(new URL(urls[0]!).pathname).toBe("/events-kalender/");
    expect(r.items).toMatchObject([
      { id: "salsaacademy:2030-12-14-1215-salsa-matinee-saturdays", source: "salsaacademy", title: "Salsa Matinée Saturdays", time: "12:15", venue: "Copenhagen Salsa Academy", priceMin: null, priceMax: null, free: null, address: "Kastanie Allé 20, 1. sal, 2720 Vanløse" },
    ]);
  });
});
