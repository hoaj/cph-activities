/** Bella Center: the public events on bellacenter.dk's "Kommende events" page. Values are planted. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";
import { itemsOf } from "../../src/collect/sources";
import { SOURCES } from "../../src/collect/types";

const DATE = "2030-12-18";
const stateRoot = mkdtempSync(join(tmpdir(), "collect-bellacenter-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

const row = (over: Record<string, unknown> = {}) => ({
  id: `testmesse-2030-2030-12-17-${DATE}`, title: "Testmesse 2030", date: DATE, time: null, firstDate: "2030-12-17", lastDate: "2030-12-19",
  venue: "Bella Center Copenhagen", address: "Center Boulevard 5, 2300 København S", area: "kbh", cancelled: false,
  description: "A planted fair.", url: "https://testmesse.dk/", ...over,
});

describe("bellacenter", () => {
  test("is a source", () => {
    expect(SOURCES).toContain("bellacenter");
  });

  test("one day of a fair at Bella Center, indoors, with no clock", () => {
    expect(itemsOf("bellacenter", { events: [row()] }, DATE)).toEqual([
      expect.objectContaining({
        id: `bellacenter:testmesse-2030-2030-12-17-${DATE}`, source: "bellacenter", kind: "event", title: "Testmesse 2030", date: DATE, time: null,
        venue: "Bella Center Copenhagen", address: "Center Boulevard 5, 2300 København S", area: "kbh", indoor: true, url: "https://testmesse.dk/",
        extra: { description: "A planted fair." },
      }),
    ]);
  });

  test("only the asked day; a cancelled event says so", () => {
    expect(itemsOf("bellacenter", { events: [row()] }, "2030-12-19")).toEqual([]);
    expect(itemsOf("bellacenter", { events: [row({ cancelled: true })] }, DATE)[0]!.extra).toMatchObject({ cancelled: true });
  });

  test("fetchDay runs the real command on the events page and maps the public events of the day", async () => {
    const urls: string[] = [];
    const card = (tag: string, title: string, from: string, to: string) =>
      `<div class="js-event" data-tag-keys=${tag}><div><time datetime=${from}>x</time> - <time datetime=${to}>y</time></div>` +
      `<h2 class=h5>${title}</h2><div class="prose"><p>A planted fair.</div><ul role=list><li><a href="https://testmesse.dk/">Læs mere</a></ul></div>`;
    const fake = (async (input: RequestInfo | URL) => {
      urls.push(String(input instanceof Request ? input.url : input));
      return new Response(
        `<!doctype html><html><body><div class="container js-event-section"><button class="js-event-section-filter" data-tag-key=pub> Offentlige Events </button>` +
          `<button class="js-event-section-filter" data-tag-key=trade> Brancheevents &amp; Kongresser </button><div aria-live=polite>` +
          `${card("pub", "Testmesse 2030", "17-12-2030", "19-12-2030")}${card("trade", "Kongres 2030", "18-12-2030", "18-12-2030")}${card("pub", "Later", "20-12-2030", "20-12-2030")}</div></div></body></html>`,
        { headers: { "content-type": "text/html; charset=utf-8" } },
      );
    }) as unknown as typeof fetch;
    const r = await fetchDay("bellacenter", DATE, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.complete).toBe(true);
    expect(urls.map((u) => new URL(u).pathname)).toEqual(["/besoegende/kommende-events"]);
    expect(r.items).toMatchObject([
      { id: `bellacenter:testmesse-2030-2030-12-17-${DATE}`, source: "bellacenter", title: "Testmesse 2030", date: DATE, time: null, venue: "Bella Center Copenhagen", indoor: true },
    ]);
  });
});
