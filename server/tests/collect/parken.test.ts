/** Parken: matches and stadium concerts from the stadium's own calendar. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-06";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-parken-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: "fck-testby", title: "F.C. København-FC Testby", date: DATE, time: "18:45", venue: "Parken", address: "Per Henrik Lings Allé 2, 2100 København Ø",
  area: "kbh", cancelled: false, url: "https://www.parkenstadion.dk/begivenheder/fck-testby", ...over,
});

describe("parken", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("parken");
  });

  test("a match with its start, place and page", () => {
    expect(itemsOf("parken", { events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: "parken:fck-testby", source: "parken", kind: "event", title: "F.C. København-FC Testby", date: DATE, time: "18:45", venue: "Parken",
        address: "Per Henrik Lings Allé 2, 2100 København Ø", area: "kbh", priceText: null, priceMin: null, categories: ["Fodbold"],
        url: "https://www.parkenstadion.dk/begivenheder/fck-testby", extra: {},
      }),
    ]);
  });

  test("a national-team match is football too", () => {
    for (const title of ["Danmark-Skotland", "Landskamp: Danmark - England", "Kvindelandskamp Danmark–Sverige"]) {
      expect(itemsOf("parken", { events: [row({ title })] }, DATE)[0]!.categories).toEqual(["Fodbold"]);
    }
  });

  test("a concert has no football category; cancelled says so", () => {
    expect(itemsOf("parken", { events: [row({ title: "Planted Band" })] }, DATE)[0]!.categories).toEqual([]);
    expect(itemsOf("parken", { events: [row({ title: "FCKing Band" })] }, DATE)[0]!.categories).toEqual([]);
    expect(itemsOf("parken", { events: [row({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
  });

  test("only the asked day", () => {
    expect(itemsOf("parken", { events: [row()] }, "2030-12-07")).toEqual([]);
  });

  test("fetchDay runs the real command on Parken's calendar page and maps its rows", async () => {
    const urls: string[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      const card = (slug: string, title: string, when: string) =>
        `<div role="listitem" class="kalender-preview-wrap w-dyn-item"><h6 class="heading-begivenhed">${title}</h6><p class="dato-begivenhed">${when}</p><a href="/begivenheder/${slug}" class="button-preview-begivenhed w-button">SE MERE</a></div>`;
      const body = `<!doctype html><html><body><div class="collection-list-wrapper w-dyn-list"><div role="list" class="collection-wrap w-dyn-items">${card("fck-testby", "F.C. København-FC Testby", "6/12/2030 18:45")}${card("band", "Planted Band", "7/12/2030 20:00")}</div></div></body></html>`;
      return new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("parken", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(new URL(urls[0]!).pathname).toBe("/kalender");
    expect(r.items).toMatchObject([{ id: "parken:fck-testby", source: "parken", title: "F.C. København-FC Testby", time: "18:45", venue: "Parken", categories: ["Fodbold"] }]);
  });
});
