/** Saunagus with a single ticket at Butchers Heat, Sidste Mole, Hitaya Sauna, Innercise, Sauna Yard, Sauna Club Sydhavn and Analog Sauna, from their schedules in the YOGO booking system. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";
const DATE = "2030-12-20";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-yogo-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));
const row = (over: Record<string, unknown> = {}) => ({
  id: "sidstesauna-9001", title: "Sauna Gus", date: DATE, time: "18:00", endTime: "19:15", venue: "Sidste Mole", address: "Sydløbsvej 3, 2450 København SV", area: "kbh",
  priceDKK: 125, free: false, priceText: "125 kr.", soldOut: null, cancelled: false, url: "https://sidstemole.dk", ticketUrl: "https://sidstesauna.yogo.dk/frontend/index.html#/schedule",
  description: "Planted gus med dukkert i havnen.", ...over,
});
const one = (over: Record<string, unknown>) => itemsOf("yogo", { events: [row(over)] }, DATE)[0]!;

describe("yogo", () => {
  test("is a source", () => expect(SOURCES).toContain("yogo"));

  test("a saunagus with its ticket price, indoors; only the asked day", () => {
    expect(itemsOf("yogo", { events: [row(), row({ id: "sidstesauna-9002", date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({
        id: "yogo:sidstesauna-9001", source: "yogo", kind: "event", title: "Sauna Gus", date: DATE, time: "18:00", endTime: "19:15", venue: "Sidste Mole",
        address: "Sydløbsvej 3, 2450 København SV", priceText: "125 kr.", priceMin: 125, priceMax: 125, free: false, audience: [], categories: ["Saunagus"], indoor: true,
        url: "https://sidstemole.dk", extra: { description: "Planted gus med dukkert i havnen.", onSale: null },
      }),
    ]);
  });

  test("the studios' other gus, an open sauna, a banya, another event, a sold-out session, a cancelled one", () => {
    expect(one({ title: "Butchers Heat Classic SaunaGus", venue: "Butchers Heat" })).toMatchObject({ categories: ["Saunagus"], venue: "Butchers Heat" });
    expect(one({ title: "NEW YEAR'S SAUNAGUS" }).categories).toEqual(["Saunagus"]);
    expect(one({ title: "JuleGus & knas" }).categories).toEqual(["Saunagus"]);
    expect(one({ title: "Åben sauna", priceDKK: 89, priceText: "89 kr." })).toBeUndefined();
    expect(one({ title: "Banya" }).categories).toEqual(["Sauna"]);
    // a word that only begins with gus is no gus
    expect(one({ title: "Gustav's sauna" }).categories).toEqual(["Sauna"]);
    expect(one({ title: "HEAVY METAL SWEAT" }).categories).toEqual(["Sauna"]);
    // the studio's odd other event (its sauna type text says nothing about it): no sauna category
    expect(one({ title: "Loppemarked", description: "Sauna og loppemarked" }).categories).toEqual([]);
    expect(one({ title: "Yoga" }).categories).toEqual([]);
    expect(one({ soldOut: true }).extra).toMatchObject({ onSale: false });
    expect(one({ cancelled: true }).extra).toMatchObject({ cancelled: true });
  });

  test("Sauna Club Sydhavn's gus, named by the mood only, say that they are saunagus", () => {
    expect(one({ title: "Relax", venue: "Sauna Club Sydhavn" })).toMatchObject({ title: "Saunagus: Relax", categories: ["Saunagus"] });
    expect(one({ title: "LØB & SAUNAGUS MED BRITT", venue: "Sauna Club Sydhavn" })).toMatchObject({ title: "LØB & SAUNAGUS MED BRITT", categories: ["Saunagus"] });
    expect(one({ title: "Calm Gus", venue: "Sauna Yard" })).toMatchObject({ title: "Calm Gus", categories: ["Saunagus"] });
  });

  test("fetchDay runs the real command on the studios' schedules and maps their rows", async () => {
    const urls: string[] = [];
    const session = (id: number, date: string, start: string) => ({
      id, archived: 0, date, start_time: start, end_time: "19:15", subtitle: "", seats: 11, cancelled: false, free: false, studio_attendance_enabled: true, class_type_id: 501,
      class_type: { id: 501, name: "Sauna Gus ", description: "Planted gus." }, room: { name: "Sauna (Sydløbsvej 3, 2450 KBH)" }, signup_count: 11,
    });
    const fake = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input instanceof Request ? input.url : input));
      urls.push(`${url.pathname}?client=${url.searchParams.get("client")}`);
      if (url.pathname === "/class-pass-types") return Response.json([{ id: 70, archived: false, pass_type: "fixed_count", number_of_classes: 1, price: 125, class_types: [{ id: 501 }] }]);
      // only Sidste Mole (client 1671) has sessions on the days asked
      const classes = url.searchParams.get("client") === "1671" ? [session(9001, "2030-12-20", "18:00"), session(9002, "2030-12-21", "18:00")] : [];
      return Response.json({ responseType: "classes", populate: ["class_type", "room", "signup_count"], classes });
    }) as unknown as typeof fetch;
    const r = await fetchDay("yogo", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ errors: [], calls: 1, complete: true });
    expect(urls).toEqual(["/classes?client=1172", "/classes?client=1671", "/class-pass-types?client=1671", "/classes?client=2294", "/classes?client=321", "/classes?client=1651", "/classes?client=1917", "/classes?client=1134"]);
    expect(r.items).toMatchObject([
      { id: "yogo:sidstesauna-9001", title: "Sauna Gus", time: "18:00", endTime: "19:15", venue: "Sidste Mole", priceMin: 125, categories: ["Saunagus"], extra: { description: "Planted gus.", onSale: false } },
    ]);
  });
});
