import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { cancelledRuns, EVENTS, parseDate, rosterDates } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
// Copenhagen's today is 2026-12-16, so the planted dates stay in the future
beforeEach(() => {
  home = tempHome();
  setSystemTime(new Date("2026-12-16T12:00:00Z"));
});
afterEach(() => {
  setSystemTime();
  home.cleanup();
});

const html = (body: string, status = 200) => new Response(`<!DOCTYPE html><html><body><main id="page">${body}</main></body></html>`, { status, headers: { "content-type": "text/html; charset=UTF-8" } });

/** A roster page as parkrun.dk writes it; the body's cells hold placeholders, never names. */
const roster = (dates: string[]) =>
  html(`<div id="mainleft"><h1>X parkrun Fremtidig vagtplan</h1><div id="viewroster"><table id="rosterTable"><thead><tr><th> </th>${dates
    .map((d) => `<th>${d}</th>`)
    .join("")}</tr></thead><tbody><tr><th class="corerole"><a href="#">Tidtager</a></th>${dates.map(() => "<td>VOLUNTEER</td>").join("")}</tr></tbody></table></div></div>`);

const NONE = `<div id="content"><div id="mainleft"><p class="paddedt">Over the next three weeks, the following event cancellations have been notified:</p>None!<p class="paddedt"><strong>Event teams</strong>: Please use EMS.</p></div></div>`;
/** The markup of parkrun's cancellations pages (as on parkrun.org.uk/cancellations/), with Danish events in it. */
const CANCELLED = `<div id="content"><div id="mainleft"><p class="paddedt">Over the next three weeks, the following event cancellations have been notified:</p>
<h2>Saturday, 26 December 2026</h2><ul><li><a href='https://www.parkrun.dk/faelledparken'>Fælledparken parkrun</a>: Venue unavailable</li>
<li><a href='https://www.parkrun.dk/lyngby'>Lyngby parkrun</a>: Venue unavailable, run <a href='https://www.parkrun.dk/amager/'>Amager Fælled parkrun</a> instead</li>
</ul><h2>Saturday, 2 January 2027</h2><ul><li><a href='https://www.parkrun.dk/damhusengen'>Damhusengen parkrun</a>: Shortage of volunteers</li>
</ul><p class="paddedt"><strong>Event teams</strong>: Please use EMS.</p></div></div>`;

const DATES = ["19. dec. 2026", "26. dec. 2026", "1. jan. 2027", "2. jan. 2027", "9. jan. 2027", "16. jan. 2027", "23. jan. 2027"];

const run = async (
  args: Record<string, unknown>,
  { cancellations = NONE, rosters = {} as Record<string, string[]>, answer }: { cancellations?: string; rosters?: Record<string, string[]>; answer?: (req: Recorded) => Response | undefined } = {},
) => {
  const f = fakeFetch((req) => {
    const own = answer?.(req);
    if (own) return own;
    const path = new URL(req.url).pathname;
    if (path === "/cancellations/") return html(cancellations);
    const slug = /^\/([a-z]+)\/futureroster\/$/.exec(path)?.[1];
    if (slug) return roster(rosters[slug] ?? DATES);
    return html("not found", 404);
  });
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};

describe("dates", () => {
  test("the roster's and the cancellations page's dates are read, Danish or English", () => {
    expect(parseDate("19. dec. 2026")).toBe("2026-12-19");
    expect(parseDate("1. jan. 2027")).toBe("2027-01-01");
    expect(parseDate("Saturday, 19 December 2026")).toBe("2026-12-19");
    expect(parseDate("lørdag, 3. oktober 2026")).toBe("2026-10-03");
    expect(parseDate("4. maj 2027")).toBe("2027-05-04");
    expect(parseDate("31. feb. 2027")).toBeNull();
    expect(parseDate("Juleløb")).toBeNull();
  });
  test("the roster's empty first cell is skipped; a cell that is no date counts as unreadable", () => {
    expect(rosterDates([" ", "26. dec. 2026", "19. dec. 2026", "snart"])).toEqual({ dates: ["2026-12-19", "2026-12-26"], unreadable: 1 });
  });
});

describe("cancellations", () => {
  test("each item's first link is the event cancelled on its heading's day; a link in the reason is not", () => {
    const page = { days: ["Saturday, 26 December 2026"], lists: [{ runs: [{ event: "https://www.parkrun.dk/faelledparken" }, { event: "https://www.parkrun.dk/amager/" }] }] };
    expect([...cancelledRuns(page)]).toEqual(["faelledparken 2026-12-26", "amager 2026-12-26"]);
  });

  /** A cancellations page the Operation cannot read for sure: Drift, so the day's fetch fails and nothing is guessed. */
  const unsure = (body: string) => `<div id="content"><div id="mainleft"><p class="paddedt">Over the next three weeks:</p>${body}</div></div>`;
  test.each([
    ["a heading that is no date", `<h2>Lørdag i næste uge</h2><ul><li><a href="https://www.parkrun.dk/amager">Amager Fælled parkrun</a></li></ul>`],
    ["an item with no link", `<h2>Saturday, 2 January 2027</h2><ul><li>Amager Fælled parkrun: weather</li></ul>`],
    ["a heading with no list", `<h2>Saturday, 2 January 2027</h2><h2>Saturday, 9 January 2027</h2><ul><li><a href="/amager">A</a></li></ul>`],
    ["a list nested elsewhere, pairing with the wrong heading", `<div><h2>Saturday, 26 December 2026</h2><ul><li><a href="/amager">A</a></li></ul></div><h2>Saturday, 2 January 2027</h2>`],
    ["neither a heading nor None!", `Ingen aflysninger`],
  ])("%s is Drift", async (_, body) => {
    await expect(run({ from: "2027-01-02", to: "2027-01-02", includeCancelled: true }, { cancellations: unsure(body) })).rejects.toMatchObject({ kind: "drift" });
  });
});

describe("event list", () => {
  test("one row per event and roster date in the period, at 09:00, free, with the event's page and point", async () => {
    const { out, calls } = await run({ from: "2026-12-19", to: "2026-12-19" });
    expect(out.events.map((e: any) => e.id)).toEqual(["amager-2026-12-19", "amagerstrandpark-2026-12-19", "damhusengen-2026-12-19", "faelledparken-2026-12-19"]);
    expect(out.events[3]).toEqual({
      id: "faelledparken-2026-12-19",
      title: "Fælledparken parkrun",
      date: "2026-12-19",
      time: "09:00",
      venue: "Fælledparken",
      address: "Fælledparken på Østerbro, København",
      point: { lat: 55.701775, lng: 12.568917 },
      area: "kbh",
      priceDKK: 0,
      soldOut: false,
      cancelled: false,
      url: "https://www.parkrun.dk/faelledparken/",
      ticketUrl: null,
      description: expect.stringContaining("5 km"),
    });
    // the cancellations page and the four rosters, nothing else
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual(["/cancellations/", "/faelledparken/futureroster/", "/amager/futureroster/", "/amagerstrandpark/futureroster/", "/damhusengen/futureroster/"]);
    expect(JSON.stringify(out)).not.toContain("VOLUNTEER");
  });

  test("an extra day is listed only for the events whose roster has it", async () => {
    const { out } = await run({ from: "2027-01-01", to: "2027-01-01" }, { rosters: { amagerstrandpark: DATES.filter((d) => d !== "1. jan. 2027") } });
    expect(out.events.map((e: any) => e.venue)).toEqual(["Amager Fælled", "Damhusengen", "Fælledparken"]);
  });

  test("cancelled runs are left out, or marked with --include-cancelled; another city's cancellation is ignored", async () => {
    const left = await run({ from: "2026-12-26", to: "2027-01-02" }, { cancellations: CANCELLED });
    expect(left.out.events.some((e: any) => e.id === "faelledparken-2026-12-26" || e.id === "damhusengen-2027-01-02")).toBe(false);
    expect(left.out.total).toBe(10);
    const all = await run({ from: "2026-12-26", to: "2027-01-02", includeCancelled: true }, { cancellations: CANCELLED });
    expect(all.out.events.filter((e: any) => e.cancelled).map((e: any) => e.id).sort()).toEqual(["damhusengen-2027-01-02", "faelledparken-2026-12-26"]);
    expect(all.out.complete).toBe(true);
  });

  describe("complete", () => {
    test("true for a future period every roster covers, with the cancellations read", async () => {
      expect((await run({ from: "2027-01-02", to: "2027-01-23" })).out.complete).toBe(true);
    });
    test("false when the period takes in today: the roster may drop a run once started", async () => {
      expect((await run({})).out.complete).toBe(false);
    });
    test("false when --to is past an event's last roster date", async () => {
      const { out } = await run({ from: "2027-01-02", to: "2027-01-23" }, { rosters: { damhusengen: DATES.slice(0, 5) } });
      expect(out.complete).toBe(false);
      expect(out.total).toBe(14);
    });
    test("false when a roster date cannot be read", async () => {
      const { out } = await run({ from: "2027-01-02", to: "2027-01-23" }, { rosters: { amager: [...DATES, "snart"] } });
      expect(out).toMatchObject({ complete: false, unreadable: 1 });
    });
    test("false with more rows than --limit", async () => {
      const { out } = await run({ from: "2027-01-02", to: "2027-01-23", limit: 5 });
      expect(out).toMatchObject({ complete: false, total: 16 });
      expect(out.events).toHaveLength(5);
    });
  });

  test("--city: only that city's parkruns are read; a city with none is refused", async () => {
    expect((eventList.args as any).safeParse({ city: "svendborg" }).success).toBe(false);
    EVENTS.svendborg = [{ slug: "planted", title: "Planted parkrun", venue: "Planted Park", address: null, point: { lat: 55.06, lng: 10.61 } }];
    try {
      const f = fakeFetch((req) => (req.url.endsWith("/cancellations/") ? html(NONE) : roster(DATES)));
      const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
      const args = { ...(eventList.args as any).parse({ from: "2026-12-19" }), city: "svendborg" };
      const out = (await eventList.run(args, { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
      expect(out.events).toMatchObject([{ id: "planted-2026-12-19", area: "svendborg" }]);
      expect(f.calls.map((r) => new URL(r.url).pathname)).toEqual(["/cancellations/", "/planted/futureroster/"]);
    } finally {
      delete EVENTS.svendborg;
    }
  });

  test("a roster page with no roster table is Drift", async () => {
    const run2 = run({ from: "2027-01-02", to: "2027-01-02" }, { answer: (r) => (r.url.includes("/amager/") ? html(`<div id="mainleft"><p>Ny side</p></div>`) : undefined) });
    await expect(run2).rejects.toMatchObject({ kind: "drift" });
  });

  test("--to before --from is an input error", async () => {
    await expect(run({ from: "2027-01-02", to: "2027-01-01" })).rejects.toBeInstanceOf(Failure);
  });
});
