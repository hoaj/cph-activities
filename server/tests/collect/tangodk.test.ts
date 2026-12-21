/** Milongas and practicas from tango.dk's calendar at Brown Bear Software. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-tangodk-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const URL_OF = `https://www.brownbearsw.com/cal/tangodk_mil_kbh?Op=PopupWindow&CalendarName=tangodk_mil_kbh&Date=2030/12/20&ID=7001`;
const row = (over: Record<string, unknown> = {}) => ({
  id: `7001-${DATE}`, title: "Planted Milonga", kind: "milonga", date: DATE, time: "20:00", endTime: "23:59", venue: "Kedelhallen", address: "Nyelandsvej 75C, 2000 Frederiksberg", area: "cph",
  priceDKK: null, free: null, priceText: null, soldOut: null, cancelled: false, url: URL_OF, ticketUrl: null, description: null, ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("tangodk", { events: [row(over)] }, DATE)[0]!;

describe("tangodk", () => {
  test("is a source", () => expect(SOURCES).toContain("tangodk"));

  test("a milonga, whose price the calendar page does not give; only the asked day", () => {
    expect(itemsOf("tangodk", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: `tangodk:7001-${DATE}`, source: "tangodk", kind: "event", title: "Planted Milonga", date: DATE, time: "20:00", endTime: "23:59", venue: "Kedelhallen",
        address: "Nyelandsvej 75C, 2000 Frederiksberg", priceText: null, priceMin: null, priceMax: null, free: null, audience: [], categories: ["Tango", "Milonga"], indoor: true, url: URL_OF,
        extra: { onSale: null },
      }),
    ]);
  });

  test("a practica, a place with no address, a full evening and a cancelled one", () => {
    expect(one({ kind: "practica" })).toMatchObject({ categories: ["Tango", "Practica"] });
    expect(one({ venue: "Fristaden Christiania", address: null })).toMatchObject({ venue: "Fristaden Christiania", address: null });
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true, time: null, endTime: null })).toMatchObject({ time: null, endTime: null, extra: { cancelled: true } });
  });

  test("fetchDay runs the real command on the calendar page and maps its rows", async () => {
    // 2030-12-16 is a Monday
    const days = Array.from({ length: 7 }, (_, i) => `2030-12-${16 + i}`);
    const event = (id: number, title: string) =>
      `<div class="CalEvent c_Milonga has_details"><div class="TimeLabel">20:00 - 23:59</div><div class="EventLink"><a href="JavaScript:PopupWindow ('tangodk_mil_kbh', '2030/12/16', '${id}', '', '350', '400')">${title}</a></div></div>`;
    const on: Record<string, string> = { [DATE]: event(7001, "Tangoamor Milonga<br>i Kuppelsalen") + event(7002, "KØGE<br>Milonga"), "2030-12-21": event(7003, "Taba Tango Milonga") };
    const body =
      `<!doctype html><html><body><table class="CalBlock">` +
      `<tr class="DayHeaderRow">${days.map((d) => `<td class="DayHeader" colspan="2"><span class="DayNumber"><a href="https://www.brownbearsw.com/cal/tangodk_mil_kbh?Op=ShowDay;Date=${d}">1</a></span></td>`).join("")}</tr>` +
      `<tr class="DayRow">${days.map((d) => `<td rowspan="1" colspan="2"> <div >${on[d] ?? "&nbsp;"}</div></td>`).join("")}</tr></table><span class="tz-label">Europe/Copenhagen</span></body></html>`;
    const urls: string[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("tangodk", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://www.brownbearsw.com/cal/tangodk_mil_kbh"]);
    expect(r.items).toMatchObject([
      { id: `tangodk:7001-${DATE}`, title: "Tangoamor Milonga i Kuppelsalen", time: "20:00", endTime: "23:59", venue: "Dansekapellet, Kuppelsalen", address: "Bispebjerg Torv 1, 2400 København NV" },
    ]);
  });
});
