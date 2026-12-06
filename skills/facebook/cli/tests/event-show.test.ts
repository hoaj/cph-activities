import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventShow from "../src/commands/event-show";
import { endTimeOf, eventIdOf, priceOf } from "../src/lib/event-page";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

// 2030-12-06 14:00 and 16:00 UTC: 15:00 and 17:00 in Copenhagen
const START = Date.UTC(2030, 11, 6, 14) / 1000;
const END = Date.UTC(2030, 11, 6, 16) / 1000;

/** An event page as Facebook serves it signed out: the event and its times in Relay data, deep in `require` lists. */
const page = (event: Record<string, unknown> | Record<string, unknown>[] | null, times = { start_timestamp: START, end_timestamp: END }, title = "Planted koncert | Facebook") =>
  new Response(
    `<!DOCTYPE html><html><head><title>${title}</title></head><body>${[
      { require: [["x"]] },
      { require: [[0, 0, 0, [{ __bbox: { result: { data: { tz_display_name: "UTC+01", viewer_in_event_tz: true, ...times } } } }]]] },
      ...(event ? [event].flat().map((e) => ({ require: [[0, 0, 0, [{ __bbox: { result: { data: { event: e } } } }]]] })) : []),
      { require: [[0, 0, 0, [{ __bbox: { result: { data: { event_suggested_events: { edges: [{ node: { id: "999", start_timestamp: START } }] } } } } }]]] },
    ]
      .map((s) => `<script type="application/json">${JSON.stringify(s)}</script>`)
      .join("")}</body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
const ev = (o: Record<string, unknown> = {}) => ({ id: "111", event_description: { text: "Planted tekst.\nEntré: 140 kr. (inkl. gebyr)" }, event_buy_ticket_url: null, ...o });

const run = async (res: () => Response, url = "https://www.facebook.com/events/111/") => {
  const f = fakeFetch(res);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventShow.run(eventShow.args.parse({ url }), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};

describe("event show", () => {
  test("the host's text, its end, the price line and the ticket link (#159)", async () => {
    const { out, calls } = await run(() => page(ev({ event_buy_ticket_url: "https://tickets.example/e/1" })));
    expect(new URL(calls[0]!.url).pathname).toBe("/events/111/");
    expect(out).toEqual({
      id: "111",
      title: "Planted koncert",
      description: "Planted tekst.\nEntré: 140 kr. (inkl. gebyr)",
      start: "2030-12-06T15:00",
      endTime: "17:00",
      price: { text: "140 kr. (inkl. gebyr)", minDKK: 140, maxDKK: 140, free: false },
      ticketUrl: "https://tickets.example/e/1",
      url: "https://www.facebook.com/events/111/",
    });
  });
  test("no text, no end and no ticket link are null, not empty", async () => {
    const { out } = await run(() => page(ev({ event_description: { text: "  " } }), { start_timestamp: START, end_timestamp: 0 }));
    expect(out).toMatchObject({ description: null, start: "2030-12-06T15:00", endTime: null, price: null, ticketUrl: null });
  });
  test("e-mail addresses and phone numbers are taken out of the text", async () => {
    const { out } = await run(() => page(ev({ event_description: { text: "Skriv til planted@example.dk eller ring 12 34 56 78." } })));
    expect(out.description).toBe("Skriv til [e-mail] eller ring [telefon].");
    const { out: seasons } = await run(() => page(ev({ event_description: { text: "Sæson 2025-2026, åbent 1000-1600." } })));
    expect(seasons.description).toBe("Sæson 2025-2026, åbent 1000-1600.");
  });
  test("a page that shows no event (no title of its own) is an input failure, which the collector reads as gone", async () => {
    await expect(run(() => page(null, undefined, "Facebook"))).rejects.toMatchObject({ kind: "input" });
  });
  test("an event's page whose event Facebook has moved elsewhere in its data is Drift, not a gone event", async () => {
    await expect(run(() => page(null))).rejects.toMatchObject({ kind: "drift" });
    await expect(run(() => page({ id: "111", description: { text: "renamed" } }))).rejects.toMatchObject({ kind: "drift" });
  });
  test("the event asked for, when the page holds another with a text too; a series' link takes its only one", async () => {
    const two = [ev({ id: "222", event_description: { text: "Another date" } }), ev()];
    expect((await run(() => page(two))).out).toMatchObject({ id: "111", description: "Planted tekst.\nEntré: 140 kr. (inkl. gebyr)" });
    expect((await run(() => page(ev({ id: "333" })))).out.id).toBe("333");
    await expect(run(() => page([ev({ id: "222" }), ev({ id: "333" })]))).rejects.toMatchObject({ kind: "input" });
  });
  test("a recurring event's link reads the date's own event", () => {
    expect(eventIdOf("https://www.facebook.com/events/1909715073773016/1909715077106349/?active_tab=about")).toBe("1909715077106349");
    expect(eventIdOf("https://www.facebook.com/events/111/")).toBe("111");
    expect(eventIdOf("111")).toBe("111");
    expect(eventIdOf("https://example.com/events/111/")).toBeNull();
  });
});

describe("end", () => {
  test("an end after midnight is the next day's time; none, or a day or more later, is none", () => {
    expect(endTimeOf(START, END)).toBe("17:00");
    expect(endTimeOf(START, START + 12 * 3600)).toBe("03:00");
    expect(endTimeOf(START, 0)).toBeNull();
    expect(endTimeOf(null, END)).toBeNull();
    expect(endTimeOf(START, START + 86400)).toBeNull();
    expect(endTimeOf(START, START - 60)).toBeNull();
  });
});

describe("price", () => {
  test("the labelled line, as hosts write it", () => {
    expect(priceOf("Venue: Blågårds Apotek\nShow: 15:00\nEntré: Gratis")).toEqual({ text: "Gratis", minDKK: 0, maxDKK: 0, free: true });
    expect(priceOf("▄▄▄\nEntré: 140 kr. (inkl. gebyr)")).toMatchObject({ minDKK: 140, maxDKK: 140, free: false });
    expect(priceOf("🎟 Billetter: 100-150 kr")).toMatchObject({ minDKK: 100, maxDKK: 150 });
    expect(priceOf("Pris: 120,-")).toMatchObject({ minDKK: 120 });
    expect(priceOf("Tickets: DKK 85")).toMatchObject({ minDKK: 85 });
    expect(priceOf("Fri entré")).toMatchObject({ free: true, minDKK: 0 });
  });
  test("a line it does not wholly understand keeps its words and no numbers", () => {
    expect(priceOf("Entré: 100 kr / 60 kr for medlemmer")).toEqual({ text: "100 kr / 60 kr for medlemmer", minDKK: null, maxDKK: null, free: null });
    expect(priceOf("Entré: Gratis for medlemmer")).toMatchObject({ free: null, minDKK: null });
    expect(priceOf("Entré: se link")).toMatchObject({ text: "se link", minDKK: null });
  });
  test("a line that is not about the price, before the price line, is passed over", () => {
    expect(priceOf("Koncert med X\nGratis parkering ved hallen\nEntré: 150 kr")).toMatchObject({ text: "150 kr", minDKK: 150, free: false });
    expect(priceOf("Indgang: via gården\nEntré: 150 kr")).toMatchObject({ minDKK: 150 });
    expect(priceOf("Billetter: salget åbner fredag\nEntré: 150 kr")).toMatchObject({ minDKK: 150 });
    expect(priceOf("Billetter - salget åbner fredag")).toBeNull();
    expect(priceOf("Gratis parkering ved hallen")).toBeNull();
    expect(priceOf("Koncert\nGratis!")).toMatchObject({ free: true });
  });
  test("no price line is no price, whatever the text says elsewhere", () => {
    expect(priceOf("Kom og hør! Pladen koster 200 kr i baren.")).toBeNull();
    expect(priceOf(null)).toBeNull();
  });
});
