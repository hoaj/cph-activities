import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { titleOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const AMAGER = { id: "1", name: "Amager", address_line_one: "Plantedvej 1", postal_code: "2300", latitude: "55.6750000", longitude: "12.6170000" };
const HOTEL = { id: "2", name: "1 Hotel CPH", address_line_one: "Plantedgade 2", postal_code: "1172", latitude: null, longitude: null };
const cls = (over: Record<string, unknown> = {}, type: Record<string, unknown> = {}) => ({
  id: "100", name: "🧘‍♂️Deep Session - Amager", start_date: "2030-12-22", start_time: "17:00:00", is_cancelled: false, is_free_class: false, is_remaining_spot_count_public: true,
  available_spot_count: 5, class_tags: [{ id: "4902", name: "Standard" }], class_type: { duration: 75, description: "Planted.\nGet High.", is_live_stream: false, ...type }, location: AMAGER, ...over,
});
const product = (price: number, tags: number[], quantity = "1", over: Record<string, unknown> = {}, intro = "False") => ({
  product_type: "credits", price_incl_tax: price, tags, product_display_attributes: [{ name: "Credit Quantity", value: quantity }, { name: "Intro Offer", value: intro }], ...over,
});
const SHOP = [product(250, [4902]), product(800, [4902], "4"), product(99, [4902], "1", {}, "True"), product(350, [4903]), product(200, [4902], "1", { product_type: "email_credit_gift_card" })];
const run = async (results: unknown, args: Record<string, unknown> = {}, next: string | null = null) => {
  const f = fakeFetch((req) => Response.json(new URL(req.url).pathname.endsWith("/buy-page") ? { buy_page_sections: [{ product_listings: SHOP }] } : { next, results }));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const parsed = (eventList.args as any).parse({ from: "2030-12-01", to: "2030-12-31", ...args });
  const out = (await eventList.run(parsed, { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};
const kind = (p: Promise<unknown>) => p.then(() => "none", (e) => (e as Failure).kind);

describe("event list", () => {
  test("reads a session into a row; a location's tickets once, only when it has a session", async () => {
    const { out, calls } = await run([cls(), cls({ id: "101", start_time: "19:00:00" })]);
    expect(calls.map((c) => c.url)).toEqual([
      `${site.origin}/api/customer/v1/classes?min_start_date=2030-12-01&max_start_date=2030-12-31&page_size=500`,
      `${site.origin}/api/customer/v1/locations/1/buy-page`,
    ]);
    expect(out).toMatchObject({ total: 2, complete: true, unreadable: 0 });
    expect(out.events[0]).toEqual({
      id: "100", title: "Deep Session", date: "2030-12-22", time: "17:00", endTime: "18:15", venue: "Plugin Heat Club Amager", address: "Plantedvej 1, 2300 København",
      point: { lat: 55.675, lng: 12.617 }, area: "cph", priceDKK: 250, free: false, priceText: "250 kr.", soldOut: null, cancelled: false,
      url: "https://pluginheatclub.marianaiframes.com/iframe/classes/100/reserve", ticketUrl: "https://pluginheatclub.marianaiframes.com/iframe/classes/100/reserve", description: "Planted. Get High.",
    });
  });

  test("the price is the single ticket for the session's tags: not several tickets, an intro offer or a gift card", async () => {
    const { out } = await run([cls({ id: "a" }), cls({ id: "b", class_tags: [{ id: "4903" }] }), cls({ id: "c", class_tags: [] }), cls({ id: "d", is_free_class: true })]);
    expect(Object.fromEntries(out.events.map((e: any) => [e.id, [e.priceDKK, e.priceText, e.free]]))).toEqual({ a: [250, "250 kr.", false], b: [350, "350 kr.", false], c: [null, null, null], d: [0, "Gratis", true] });
  });

  test("sold out with no place left, when the club shows the places; a cancelled one only when asked for; no livestream; no point", async () => {
    const classes = [cls({ id: "a", available_spot_count: 0 }), cls({ id: "b", available_spot_count: 0, is_remaining_spot_count_public: false }), cls({ id: "c", is_cancelled: true }), cls({ id: "d" }, { is_live_stream: true }), cls({ id: "e", location: HOTEL })];
    const { out } = await run(classes);
    expect(out.events.map((e: any) => [e.id, e.soldOut, e.point !== null])).toEqual([["e", null, false], ["a", true, true], ["b", null, true]]);
    expect((await run(classes, { includeCancelled: true })).out.events.find((e: any) => e.id === "c")).toMatchObject({ cancelled: true });
  });

  test("not complete: more pages, a session that cannot be read, the limit", async () => {
    expect((await run([cls()], {}, "https://planted/next")).out.complete).toBe(false);
    expect((await run([cls(), cls({ start_time: "soon" })])).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([cls(), cls({ id: "2" })], { limit: 1 })).out).toMatchObject({ total: 2, complete: false });
  });

  test("an empty period is an empty list; another shape is Drift; bad input fails first; --query", async () => {
    expect((await run([])).out).toMatchObject({ events: [], complete: true });
    expect(await kind(run("none"))).toBe("drift");
    expect(await kind(run([cls({ start_time: "soon" })]))).toBe("drift");
    expect(await kind(run([], { from: "2030-12-02", to: "2030-12-01" }))).toBe("input");
    expect((await run([cls(), cls({ id: "k", name: "👧Kids Sauna👦" })], { query: "KIDS amager" })).out.events.map((e: any) => e.id)).toEqual(["k"]);
  });

  test("a title without emoji and without its own place, but with its theme", () => {
    expect(titleOf("🧘‍♂️Deep Session - 1 Hotel", "1 Hotel CPH")).toBe("Deep Session");
    expect(titleOf("🪩Club in Danish - Techno & House music - Sydhavn", "Sydhavn")).toBe("Club in Danish - Techno & House music");
    expect(titleOf("🪩Club Session - Eminem Theme", "Sydhavn")).toBe("Club Session - Eminem Theme");
  });
});
