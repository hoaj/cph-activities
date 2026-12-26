/** Facebook: the upcoming events of hand-picked Facebook pages. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { facebookArgs } from "../../src/collect/facebook";
import KBH from "../../cities/kbh";
import { runSkill } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2026-12-06";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-facebook-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: "111", title: "Planted Funk", date: DATE, time: "14:00", venue: "Planted Café", address: "Plantevej 1, 2450 København SV, Danmark",
  host: "Planted Café", page: "plantedcafe", area: "cph", cancelled: false, url: "https://www.facebook.com/events/111/", ...over,
});

/** A page as Facebook serves it signed out: the events section in one of its JSON scripts. */
const page = (events: { id: string; name: string; start: number }[]) =>
  `<!DOCTYPE html><html><head><title>Planted Café | Facebook</title></head><body><script type="application/json">${JSON.stringify({
    require: [[0, 0, 0, [{ __bbox: { result: { data: { node: {
      section_type: "EVENTS",
      nav_collections: { nodes: [{ id: "up", url: "https://www.facebook.com/plantedcafe/upcoming_hosted_events" }] },
      all_collections: { nodes: [{ id: "up", style_renderer: { collection: { pageItems: {
        edges: events.map((e) => ({ node: {
          node: { id: e.id, name: e.name, is_canceled: false, url: `https://www.facebook.com/events/${e.id}/`, event_creator: { name: "Planted Café" }, event_place: { __typename: "FreeformPlace", contextual_name: "Plantevej 1, 2450 København SV, Danmark" } },
          actions_renderer: { event: { start_timestamp: e.start } },
        } })),
        page_info: { has_next_page: false },
      } } } }] },
    } } } } }]]],
  })}</script></body></html>`;

describe("facebook", () => {
  test("is a source, with the pages chosen by hand", () => {
    expect(SOURCES).toContain("facebook");
    expect(KBH.facebookPages.length).toBeGreaterThan(0);
    expect(KBH.facebookPages.every((p) => /^[\w.-]+$/.test(p))).toBe(true);
  });

  test("an event with its place, start and Facebook link; price, kind and indoors unknown", () => {
    const [it] = itemsOf("facebook", { events: [row()] }, DATE);
    expect(it).toMatchObject({
      id: "facebook:111", source: "facebook", kind: "event", title: "Planted Funk", date: DATE, time: "14:00", venue: "Planted Café",
      address: "Plantevej 1, 2450 København SV, Danmark", priceText: null, priceMin: null, free: null, categories: [], indoor: null,
      url: "https://www.facebook.com/events/111/", extra: {},
    });
  });

  test("cancelled says so; no address is none", () => {
    expect(itemsOf("facebook", { events: [row({ cancelled: true })] }, DATE)[0]!.extra.cancelled).toBe(true);
    expect(itemsOf("facebook", { events: [row({ address: null })] }, DATE)[0]!.address).toBeNull();
  });

  test("only the asked day", () => {
    expect(itemsOf("facebook", { events: [row()] }, "2026-12-07")).toEqual([]);
  });

  test("the collector's command runs for real over one page and the website's dates, and maps its rows", async () => {
    // The events tab is read in Chrome (a page read); here, what Chrome saw.
    const urls: string[] = [];
    const pageRead = async (url: string) => {
      urls.push(url);
      // 2026-12-06 13:00 UTC is 14:00 in Copenhagen
      return { status: 200, html: page([{ id: "111", name: "Planted Funk", start: Date.UTC(2026, 11, 6, 13) / 1000 }]), answers: [] };
    };
    const r = await runSkill("facebook", facebookArgs("plantedcafe", DATE, "2026-12-20"), { pageRead, stateRoot, retryDelays: [] });
    if (!r.ok) throw new Error(r.error.message);
    expect(urls.map((u) => new URL(u).pathname)).toEqual(["/plantedcafe/upcoming_hosted_events"]);
    expect(r.output.wholeBefore).toBeNull();
    expect(itemsOf("facebook", r.output, DATE)).toMatchObject([{ id: "facebook:111", source: "facebook", title: "Planted Funk", time: "14:00", venue: "Planted Café" }]);
  });
});
