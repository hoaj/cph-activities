import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import { isDistrict, momentOf, priceOf, slugOf, toRow, type Detail, type Item } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, json, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const PAGE = "https://migogkbh.dk/kalender/begivenhed";

type Ev = { slug: string; title?: string; places?: string[]; categories?: string[]; detail?: Partial<Detail> | null };

/** One <li> as the calendar's list writes it. */
const li = (e: Ev) => `
  <li><a href="${PAGE}/${e.slug}/"><picture></picture></a>
  <div class="calendar-details"><time>10<br>dec</time>
    <span>${(e.places ?? ["Broens Skøjtebane"]).map((p) => `<a href="https://migogkbh.dk/kalender/sted/x/" rel="category tag">${p}</a>`).join(" / ")}<br>Kl. 16:00 - 18:00</span></div>
  <h3>${(e.categories ?? ["Events"]).length ? `<span>${(e.categories ?? ["Events"]).map((c) => `<a href="https://migogkbh.dk/kalender/kategori/x/" rel="category tag">${c}</a>`).join(" / ")}</span><br>` : ""}
    <a href="${PAGE}/${e.slug}/">${e.title ?? "Akvarel &amp; Cider"}</a></h3></li>`;

const detail = (e: Ev): Detail => ({
  slug: e.slug,
  link: `${PAGE}/${e.slug}/`,
  title: { rendered: e.title ?? "Akvarel &amp; Cider" },
  content: { rendered: "<p>Mal med <strong>akvarel</strong>&nbsp;og nyd en cider.</p>" },
  several_days: "",
  only_show_start_time: "0",
  start_time: "2030-12-10 16:00:00",
  end_time: "2030-12-10 18:00:00",
  tickets_0_price: "120",
  tickets_0_link: "https://tickets.example/1",
  tickets_0_hide_free_label_from_ticket_link: "0",
  ...e.detail,
});

/** The site: the list (all events on one page unless `pages` splits them) and the details of each slug asked for. */
function siteOf(events: Ev[], pages = 1) {
  return (req: Recorded) => {
    const u = new URL(req.url);
    if (u.pathname === "/wp-json/mbm/v2/events") {
      const p = Number(u.searchParams.get("page") ?? "1");
      const per = Math.ceil(events.length / pages) || 1;
      const mine = events.slice((p - 1) * per, p * per);
      return json({ success: true, data: { markup: mine.map(li).join(""), status: p >= pages ? "end" : "notEnd", total: events.length } });
    }
    if (u.pathname === "/wp-json/wp/v2/events") {
      const asked = u.searchParams.getAll("slug[]");
      return json(events.filter((e) => asked.includes(e.slug) && e.detail !== null).map(detail));
    }
    return json({}, 404);
  };
}

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = { from: "2030-12-01", to: "2030-12-31" }) => {
  const f = fakeFetch(handler);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};

describe("reading", () => {
  test("a district, a town or a postal district is no house; a house in a district is", () => {
    for (const d of ["København S", "københavn  nv", "Indre By", "Islands Brygge", "Kastrup", "Klampenborg", "Frederiksberg"]) expect(isDistrict(d)).toBe(true);
    for (const v of ["Brønshøj Vandtårn", "Frederiksberg Centeret", "Broens Skøjtebane", "Nyhavn", "Kongens Nytorv", "Kulturhuset"]) expect(isDistrict(v)).toBe(false);
  });
  test("the slug comes only from an event page on the site", () => {
    expect(slugOf(`${PAGE}/akvarel-cider/`)).toBe("akvarel-cider");
    expect(slugOf("/kalender/begivenhed/akvarel-cider")).toBe("akvarel-cider");
    expect(slugOf("https://other.example/kalender/begivenhed/x/")).toBeNull();
    expect(slugOf("https://migogkbh.dk/kalender/sted/x/")).toBeNull();
    expect(slugOf(null)).toBeNull();
  });
  test("a start is the site's own Copenhagen clock", () => {
    expect(momentOf("2030-12-10 16:00:00")).toEqual({ date: "2030-12-10", time: "16:00" });
    expect(momentOf("2030-02-30 16:00:00")).toBeNull();
    expect(momentOf("")).toBeNull();
    expect(momentOf(null)).toBeNull();
  });
  test("a price is a plain amount", () => {
    expect(priceOf("296")).toBe(296);
    expect(priceOf("99,50")).toBe(99.5);
    expect(priceOf(0)).toBe(0);
    expect(priceOf("Gratis")).toBeNull();
    expect(priceOf(null)).toBeNull();
  });
});

describe("rows", () => {
  const item = (e: Ev): Item => ({ href: `${PAGE}/${e.slug}/`, title: e.title ?? "Akvarel & Cider", places: e.places ?? ["Broens Skøjtebane"], categories: e.categories ?? ["Events"] });

  test("an item and its details are a row with time, place, price, both links and the text", () => {
    const e = { slug: "akvarel-cider" };
    expect(toRow(item(e), detail(e))).toEqual({
      row: {
        id: "akvarel-cider",
        title: "Akvarel & Cider",
        date: "2030-12-10",
        time: "16:00",
        endTime: "18:00",
        venue: "Broens Skøjtebane",
        district: null,
        address: null,
        area: "cph",
        categories: ["Events"],
        priceDKK: 120,
        free: null,
        soldOut: null,
        cancelled: false,
        url: `${PAGE}/akvarel-cider/`,
        ticketUrl: "https://tickets.example/1",
        description: "Mal med akvarel og nyd en cider.",
      },
    });
  });
  test("the house is the first place that is no district; a district alone leaves the venue empty", () => {
    const both = { slug: "a", places: ["Islands Brygge", "Kulturhuset"] };
    expect(toRow(item(both), detail(both))).toMatchObject({ row: { venue: "Kulturhuset", district: "Islands Brygge" } });
    const only = { slug: "b", places: ["København S"] };
    expect(toRow(item(only), detail(only))).toMatchObject({ row: { venue: null, district: "København S" } });
  });
  test("a multi-day run is skipped; an item without details or a start is unreadable", () => {
    const multi = { slug: "m", detail: { several_days: "1" } };
    expect(toRow(item(multi), detail(multi))).toEqual({ skip: "severalDays" });
    expect(toRow(item({ slug: "x" }), undefined)).toEqual({ skip: "unreadable" });
    const noStart = { slug: "y", detail: { start_time: null } };
    expect(toRow(item(noStart), detail(noStart))).toEqual({ skip: "unreadable" });
  });
  test("only a start shown, or an end at the start, is no end", () => {
    const start = { slug: "s", detail: { only_show_start_time: "1" } };
    expect(toRow(item(start), detail(start))).toMatchObject({ row: { time: "16:00", endTime: null } });
    const same = { slug: "t", detail: { end_time: "2030-12-10 16:00:00" } };
    expect(toRow(item(same), detail(same))).toMatchObject({ row: { endTime: null } });
    const night = { slug: "u", detail: { start_time: "2030-12-10 22:00:00", end_time: "2030-12-11 02:00:00" } };
    expect(toRow(item(night), detail(night))).toMatchObject({ row: { date: "2030-12-10", endTime: "02:00" } });
  });
  test("a run over more than a day is multi-day even when the site does not mark it so", () => {
    // a weekend market: Saturday 11:00 to Sunday 16:00, with several_days left empty
    const weekend = { slug: "w", detail: { start_time: "2030-12-14 11:00:00", end_time: "2030-12-15 16:00:00" } };
    expect(toRow(item(weekend), detail(weekend))).toEqual({ skip: "severalDays" });
    const fullDay = { slug: "d", detail: { start_time: "2030-12-14 20:00:00", end_time: "2030-12-15 20:00:00" } };
    expect(toRow(item(fullDay), detail(fullDay))).toMatchObject({ row: { endTime: "20:00" } });
  });
  test("0 kr. is free when the site shows its free label, else no stated price", () => {
    const free = { slug: "f", detail: { tickets_0_price: "0" } };
    expect(toRow(item(free), detail(free))).toMatchObject({ row: { priceDKK: 0, free: true } });
    const hidden = { slug: "h", detail: { tickets_0_price: "0", tickets_0_hide_free_label_from_ticket_link: "1" } };
    expect(toRow(item(hidden), detail(hidden))).toMatchObject({ row: { priceDKK: null, free: null } });
    const none = { slug: "n", detail: { tickets_0_price: null, tickets_0_link: null } };
    expect(toRow(item(none), detail(none))).toMatchObject({ row: { priceDKK: null, free: null, ticketUrl: null } });
  });
  test("a title that says the event is cancelled marks it so", () => {
    const off = { slug: "o", title: "AFLYST: Julekoncert" };
    expect(toRow(item(off), detail(off))).toMatchObject({ row: { cancelled: true } });
  });
});

describe("event list", () => {
  test("asks the calendar's list for the period, then the details of its events by slug", async () => {
    const { calls } = await run(siteOf([{ slug: "a" }, { slug: "b" }]));
    expect(calls.map((c) => c.method)).toEqual(["GET", "GET"]);
    const list = new URL(calls[0]!.url);
    expect(list.origin + list.pathname).toBe("https://migogkbh.dk/wp-json/mbm/v2/events");
    expect(list.searchParams.get("query[date][from]")).toBe("2030-12-01");
    expect(list.searchParams.get("query[date][till]")).toBe("2030-12-31");
    expect(list.searchParams.get("posts_per_page")).toBe("100");
    expect(list.searchParams.get("page")).toBe("1");
    const details = new URL(calls[1]!.url);
    expect(details.pathname).toBe("/wp-json/wp/v2/events");
    expect(details.searchParams.getAll("slug[]")).toEqual(["a", "b"]);
    expect(details.searchParams.get("per_page")).toBe("100");
  });
  test("follows the list's pages until the last one", async () => {
    const { out, calls } = await run(siteOf([{ slug: "a" }, { slug: "b" }, { slug: "c" }], 3));
    expect(calls.filter((c) => c.url.includes("/mbm/v2/events")).map((c) => new URL(c.url).searchParams.get("page"))).toEqual(["1", "2", "3"]);
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["a", "b", "c"]);
    expect(out.complete).toBe(true);
  });
  test("asks for at most 100 slugs at a time", async () => {
    const many = Array.from({ length: 150 }, (_, i) => ({ slug: `e${i}` }));
    const { calls, out } = await run(siteOf(many), { from: "2030-12-01", to: "2030-12-31", limit: 300 });
    expect(calls.filter((c) => c.url.includes("/wp/v2/events")).map((c) => new URL(c.url).searchParams.getAll("slug[]").length)).toEqual([100, 50]);
    expect(out.total).toBe(150);
  });
  test("keeps the period, leaves cancelled events out unless asked, and sorts by start", async () => {
    const events: Ev[] = [
      { slug: "late", detail: { start_time: "2030-12-20 19:00:00", end_time: null } },
      { slug: "off", title: "Aflyst: Banko" },
      { slug: "outside", detail: { start_time: "2031-01-02 19:00:00", end_time: null } },
      { slug: "early", detail: { start_time: "2030-12-02 10:00:00", end_time: null } },
    ];
    const { out } = await run(siteOf(events));
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["early", "late"]);
    const all = await run(siteOf(events), { from: "2030-12-01", to: "2030-12-31", includeCancelled: true });
    expect(all.out.events.map((e: { id: string }) => e.id)).toEqual(["early", "off", "late"]);
  });
  test("counts multi-day runs instead of listing them, and stays complete", async () => {
    const { out } = await run(siteOf([{ slug: "a" }, { slug: "run", detail: { several_days: "1" } }]));
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["a"]);
    expect(out.skipped).toEqual({ severalDays: 1, unreadable: 0 });
    expect(out.complete).toBe(true);
  });
  test("is not complete when a day before today is asked for: nothing says the calendar keeps every past event", async () => {
    const { out } = await run(siteOf([{ slug: "a" }]), { from: "2020-01-01", to: "2030-12-31" });
    expect(out.complete).toBe(false);
  });
  test("is not complete when the paging is cut off, an item cannot be read, or there are more rows than --limit", async () => {
    // a list that says "notEnd" with events on every page, past the pages the command asks for
    const endless = await run((req) => {
      const u = new URL(req.url);
      if (u.pathname === "/wp-json/mbm/v2/events") return json({ success: true, data: { markup: li({ slug: `p${u.searchParams.get("page")}` }), status: "notEnd", total: 999 } });
      return json(u.searchParams.getAll("slug[]").map((slug) => detail({ slug })));
    });
    expect(endless.calls.filter((c) => c.url.includes("/mbm/v2/events"))).toHaveLength(10);
    expect(endless.out.complete).toBe(false);
    const unreadable = await run(siteOf([{ slug: "a" }, { slug: "gone", detail: null }, { slug: "bad", detail: { start_time: "soon" } }]));
    expect(unreadable.out.skipped.unreadable).toBe(2);
    expect(unreadable.out.events).toHaveLength(1);
    expect(unreadable.out.complete).toBe(false);
    const over = await run(siteOf([{ slug: "a" }, { slug: "b" }]), { from: "2030-12-01", to: "2030-12-31", limit: 1 });
    expect(over.out.events).toHaveLength(1);
    expect(over.out.complete).toBe(false);
  });
  test("an empty period is an empty, complete list", async () => {
    const { out } = await run(siteOf([]));
    expect(out).toMatchObject({ total: 0, complete: true, events: [] });
  });
  test("--to before --from is an input error", async () => {
    await expect(run(siteOf([]), { from: "2030-12-10", to: "2030-12-01" })).rejects.toThrow(/--to is before --from/);
  });
  test("the output fits the command's own output schema", async () => {
    const { out } = await run(siteOf([{ slug: "a" }, { slug: "b", places: ["København S"], categories: [], detail: { tickets_0_price: "0", content: null } }]));
    expect(eventList.output!.safeParse(out).success).toBe(true);
  });
});
