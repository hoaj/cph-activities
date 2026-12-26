/** kglteater: its rows and sold-out performances. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import * as N from "../../src/collect/normalise";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2026-11-21";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-kgl-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  title: "Planted Ballet", date: DATE, time: "19:30", area: "kbh", free: false, forChildren: false, premiere: true,
  url: "https://www.kglteater.dk/planted/", bookingUrl: "https://tickets.example.test/planted", genre: "Ballet",
  stage: "Planted Stage", venue: "Planted House", priceMinDKK: 175, priceMaxDKK: 650, ageFrom: 8, availability: "available", note: null, ...over,
});

describe("kglteater", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("kglteater");
  });

  test("a row becomes an indoor show with price, age, genre and the ticket link", () => {
    const [it] = itemsOf("kglteater", { shows: [row()] }, DATE);
    expect(it).toMatchObject({
      source: "kglteater", kind: "show", title: "Planted Ballet", date: DATE, time: "19:30", venue: "Planted Stage", address: "Planted House", area: "kbh",
      priceText: "175–650 kr.", priceMin: 175, priceMax: 650, free: false, ageFrom: 8, categories: ["Ballet"], indoor: true,
      url: "https://tickets.example.test/planted", extra: { premiere: true, onSale: true },
    });
  });

  test("without --details only the cheapest price is known, and the text says so", () => {
    const [it] = itemsOf("kglteater", { shows: [row({ priceMaxDKK: null })] }, DATE);
    expect(it).toMatchObject({ priceText: "fra 175 kr.", priceMin: 175, priceMax: null });
  });

  test("a free performance costs 0, and one for children carries that audience", () => {
    const [it] = itemsOf("kglteater", { shows: [row({ free: true, priceMinDKK: null, priceMaxDKK: null, forChildren: true })] }, DATE);
    expect(it).toMatchObject({ free: true, priceMin: 0, priceMax: 0, audience: ["børn"] });
  });

  test("only rows of the asked day, and two performances of a day keep separate ids", () => {
    const rows = itemsOf("kglteater", { shows: [row(), row({ time: "14:00" }), row({ date: "2026-11-22" })] }, DATE);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2);
  });

  test("sold out and cancelled are not on sale; an unknown state stays unknown", () => {
    const onSale = (availability: string | null) => itemsOf("kglteater", { shows: [row({ availability })] }, DATE)[0]!.extra.onSale;
    expect(onSale("soldOut")).toBe(false);
    expect(onSale("cancelled")).toBe(false);
    expect(onSale("few")).toBe(true);
    expect(onSale(null)).toBeNull();
  });

  test("a cancelled performance says so, and does not share an id with one put up in its place", () => {
    const [a, b] = itemsOf("kglteater", { shows: [row({ availability: "cancelled" }), row()] }, DATE);
    expect([a!.extra.cancelled, b!.extra.cancelled]).toEqual([true, undefined]);
    expect(N.dedupe([a!, b!])).toHaveLength(2);
  });

  test("fetchDay runs the skill's real command with one broad call", async () => {
    const urls: string[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response("down", { status: 503 });
    }) as typeof fetch;
    const r = await fetchDay("kglteater", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.calls).toBe(1);
    expect(r.errors[0]).toMatchObject({ kind: "network", code: 5, command: "show list" });
    expect(urls.length).toBeGreaterThan(0);
  });
});
