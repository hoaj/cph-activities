/** Caféen?, the student-run café-bar on Nørre Campus, from the events on its own site's front page. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-18";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-cafeen-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "fb-9000001", title: "Planted Pub Quiz Night", date: DATE, time: "17:15", endTime: null, venue: "Caféen?", address: "Universitetsparken 15C, 2100 København Ø", area: "cph",
  priceDKK: null, free: null, priceText: null, soldOut: null, cancelled: false, url: "https://cafeen.org/event/fb-9000001", ticketUrl: null,
  description: "Bring your team and your brain", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("cafeen", { events: [row(over)] }, DATE)[0]!;

/** A value as React Router's turbo-stream writes it: one flat array, objects and lists pointing at entries by index. */
function turbo(root: unknown): unknown[] {
  const flat: unknown[] = [];
  const put = (v: unknown): number => {
    if (v === null) return -5;
    if (v === undefined) return -7;
    const i = flat.length;
    flat.push(0);
    if (Array.isArray(v)) flat[i] = v.map(put);
    else if (typeof v === "object") flat[i] = Object.fromEntries(Object.entries(v as object).map(([k, x]) => [`_${put(k)}`, put(x)]));
    else flat[i] = v;
    return i;
  };
  put(root);
  return flat;
}

describe("cafeen", () => {
  test("is a source", () => expect(SOURCES).toContain("cafeen"));

  test("the pub quiz, no price said; only the asked day", () => {
    expect(itemsOf("cafeen", { events: [row(), row({ id: "fb-9000002", date: "2030-12-25" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "cafeen:fb-9000001", source: "cafeen", kind: "event", title: "Planted Pub Quiz Night", date: DATE, time: "17:15", endTime: null, venue: "Caféen?",
        address: "Universitetsparken 15C, 2100 København Ø", priceText: null, priceMin: null, priceMax: null, free: null, audience: [], categories: ["Quiz"], indoor: true,
        url: "https://cafeen.org/event/fb-9000001", extra: { description: "Bring your team and your brain", onSale: null },
      }),
    ]);
  });

  test("categories from the title's own words; free entry; the festival outdoors; sold out; cancelled", () => {
    expect(one({ title: "Julebingo" })).toMatchObject({ categories: ["Bingo"] });
    expect(one({ title: "Black March – Livemusik", priceDKK: 0, free: true, priceText: "fri entré" })).toMatchObject({ categories: ["Koncert"], free: true, priceMin: 0, priceText: "fri entré" });
    expect(one({ title: "Halloweenfrebar" })).toMatchObject({ categories: ["Fredagsbar"] });
    expect(one({ title: "Meeple Monday - Board Game Night" })).toMatchObject({ categories: ["Brætspil"] });
    // what the text says about prizes or beer does not make the quiz a party
    expect(one({ title: "Pub Quiz", description: "A 2L pitcher for the winning team, party after" })).toMatchObject({ categories: ["Quiz"] });
    expect(one({ title: "Caféen?s Studiestartsfestival 2030 – På Københavns Universitet", time: "12:00", endTime: "02:00" })).toMatchObject({ categories: ["Festival"], indoor: null, endTime: "02:00" });
    expect(one({ title: "Jule-klip-og-klistre" })).toMatchObject({ categories: [], indoor: true });
    expect(one({ soldOut: true })).toMatchObject({ extra: { onSale: false } });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the front page's data and maps its rows", async () => {
    const urls: string[] = [];
    const event = (id: string, start_time: string) => ({
      id, name: "Caféen? Pub Quiz Night", start_time, place: { name: "Universitetsparken 15C, 2100 Copenhagen, Denmark" }, description: "Bring your team\nand your brain",
      cover: { offset_x: 50, offset_y: 37, source: "https://img.example/1.jpg", id: "1" },
    });
    const body = turbo({ "routes/index": { data: { latestPosts: [], events: [], fbEvents: [event("9000002", "2030-12-25T17:15:00+0100"), event("9000001", "2030-12-18T17:15:00+0100")] } } });
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(JSON.stringify(body), { headers: { "content-type": "text/x-script; charset=utf-8" } });
    }) as unknown as typeof fetch;
    const r = await fetchDay("cafeen", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["https://cafeen.org/.data?_routes=routes%2Findex"]);
    expect(r.items).toMatchObject([
      { id: "cafeen:fb-9000001", title: "Caféen? Pub Quiz Night", time: "17:15", venue: "Caféen?", categories: ["Quiz"], url: "https://cafeen.org/event/fb-9000001", extra: { description: "Bring your team and your brain" } },
    ]);
  });
});
