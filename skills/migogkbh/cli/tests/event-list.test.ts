import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import getEventPage from "../src/operations/getEventPage";
import { isDistrict, momentOf, priceOf, slugOf, startsIn, toRow, type Detail, type Item, type Page } from "../src/lib/events";
import site from "../src/site";
import { failure, fakeFetch, html, json, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const PAGE = "https://migogkbh.dk/kalender/begivenhed";

/** What an event's page states: its schema.org Event, its title bar's time line and its ticket button's label. */
/** `event` adds to or overrides the schema.org Event's fields; a `time` of null leaves the title bar out. */
type PageOf = { start?: string | null; end?: string | null; price?: string | null; ticketUrl?: string | null; time?: string | null; label?: string | null; event?: Record<string, unknown> };
type Ev = { slug: string; title?: string; starts?: string; places?: string[]; categories?: string[]; detail?: Partial<Detail> | null; page?: PageOf | null };

/** One <li> as the calendar's list writes it. */
const li = (e: Ev) => `
  <li><a href="${PAGE}/${e.slug}/"><picture></picture></a>
  <div class="calendar-details"><time>${(e.starts ?? "10 dec").replace(" ", "<br>")}</time>
    <span>${(e.places ?? ["Broens Skøjtebane"]).map((p) => `<a href="https://migogkbh.dk/kalender/sted/x/" rel="category tag">${p}</a>`).join(" / ")}<br>Kl. 16:00 - 18:00</span></div>
  <h3>${(e.categories ?? ["Events"]).length ? `<span>${(e.categories ?? ["Events"]).map((c) => `<a href="https://migogkbh.dk/kalender/kategori/x/" rel="category tag">${c}</a>`).join(" / ")}</span><br>` : ""}
    <a href="${PAGE}/${e.slug}/">${e.title ?? "Akvarel &amp; Cider"}</a></h3></li>`;

const detail = (e: Ev): Detail => ({
  slug: e.slug,
  link: `${PAGE}/${e.slug}/`,
  title: { rendered: e.title ?? "Akvarel &amp; Cider" },
  content: { rendered: "<p>Mal med <strong>akvarel</strong>&nbsp;og nyd en cider.</p>" },
  ...e.detail,
});

const pageOf = (e: Ev): Required<PageOf> => ({
  start: "2030-12-10 16:00:00",
  end: "2030-12-10 18:00:00",
  price: "120",
  ticketUrl: "https://tickets.example/1?a=1&amp;b=2",
  time: "Kl. 16:00 - 18:00",
  label: "(120 DKK)",
  event: {},
  ...e.page,
});

/** The event's page as Command reads it: what the Contract picks from the HTML below. */
const page = (e: Ev): Page => {
  const p = pageOf(e);
  return {
    ld: { "@graph": [{ "@type": "Event", startDate: p.start!, endDate: p.end, offers: { price: p.price, url: p.ticketUrl } }, { "@type": "Organization" }] },
    when: ["10. december 2030", p.time!],
    ticketLabel: p.label,
  };
};

/** The event's page as the site writes it: schema.org data in one @graph, a title bar, a ticket button. */
const pageHtml = (e: Ev) => {
  const p = pageOf(e);
  const ld = { "@context": "https://schema.org", "@graph": [{ "@type": "Event", name: "x", ...(p.start !== null && { startDate: p.start }), endDate: p.end, offers: { "@type": "Offer", ...(p.price !== null && { price: p.price }), url: p.ticketUrl }, ...p.event }, { "@type": "Organization", name: "MigogKBH" }] };
  return `<html><head><script type="application/ld+json" class="rank-math-schema-pro">${JSON.stringify(ld)}</script></head><body>
    <div class="single container single-event"><div class="articles"><article><h1 class="large-article-headline">x</h1>
    ${p.time === null ? "" : `<div class="title-bar">10. december 2030 <br>${p.time}</div>`}
    <div class="buttons"><a href="${p.ticketUrl}" class="white red" id="ticket-button-1">Billet${p.label === null ? "" : ` <span class="dimming">${p.label}</span>`}</a></div>
    <section class="data"><div class="title-bar">Sted</div></section></article></div></div></body></html>`;
};

/** The site: the list (all events on one page unless `pages` splits them), the details of each slug asked for, and each event's page. */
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
    const slug = /^\/kalender\/begivenhed\/([^/]+)\/$/.exec(u.pathname)?.[1];
    const e = events.find((x) => x.slug === slug);
    if (e && e.page !== null) return html(pageHtml(e));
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
  test("an item starts in the period when the list's first day (no year) is one of its days; an unreadable day may", () => {
    expect(startsIn("18 dec", "2026-12-18", "2026-12-18")).toBe(true);
    expect(startsIn("4 mar", "2026-12-18", "2026-12-20")).toBe(false);
    expect(startsIn("1 jan", "2026-12-28", "2027-01-03")).toBe(true);
    expect(startsIn("8 maj", "2027-05-01", "2027-05-31")).toBe(true);
    expect(startsIn("8 maj", "2027-06-01", "2027-06-30")).toBe(false);
    expect(startsIn(null, "2026-12-18", "2026-12-18")).toBe(true);
    expect(startsIn("I dag", "2026-12-18", "2026-12-18")).toBe(true);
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
  const item = (e: Ev): Item => ({ href: `${PAGE}/${e.slug}/`, title: e.title ?? "Akvarel & Cider", starts: e.starts ?? "10 dec", places: e.places ?? ["Broens Skøjtebane"], categories: e.categories ?? ["Events"] });

  test("an item, its details and its page are a row with time, place, price, both links and the text", () => {
    const e = { slug: "akvarel-cider" };
    expect(toRow(item(e), detail(e), page(e))).toEqual({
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
        ticketUrl: "https://tickets.example/1?a=1&b=2",
        description: "Mal med akvarel og nyd en cider.",
      },
    });
  });
  test("the house is the first place that is no district; a district alone leaves the venue empty", () => {
    const both = { slug: "a", places: ["Islands Brygge", "Kulturhuset"] };
    expect(toRow(item(both), detail(both), page(both))).toMatchObject({ row: { venue: "Kulturhuset", district: "Islands Brygge" } });
    const only = { slug: "b", places: ["København S"] };
    expect(toRow(item(only), detail(only), page(only))).toMatchObject({ row: { venue: null, district: "København S" } });
  });
  test("an item without details, a page or a readable start is unreadable", () => {
    const e = { slug: "x" };
    expect(toRow(item(e), undefined, page(e))).toEqual({ skip: "unreadable" });
    expect(toRow(item(e), detail(e), undefined)).toEqual({ skip: "unreadable" });
    const noEvent: Page = { ...page(e), ld: { "@graph": [{ "@type": "Organization" }] } };
    expect(toRow(item(e), detail(e), noEvent)).toEqual({ skip: "unreadable" });
    const soon = { slug: "y", page: { start: "soon" } };
    expect(toRow(item(soon), detail(soon), page(soon))).toEqual({ skip: "unreadable" });
  });
  test("only a start shown, or an end at the start, is no end", () => {
    // the title bar says "Kl. 12:45" alone, though the schema.org data has an end
    const start = { slug: "s", page: { time: "Kl. 16:00" } };
    expect(toRow(item(start), detail(start), page(start))).toMatchObject({ row: { time: "16:00", endTime: null } });
    const same = { slug: "t", page: { end: "2030-12-10 16:00:00" } };
    expect(toRow(item(same), detail(same), page(same))).toMatchObject({ row: { endTime: null } });
    // "Kl. 17:30 - Hele dagen": the data's end is midnight before the start
    const allDay = { slug: "a", page: { end: "2030-12-10 00:00:00", time: "Kl. 16:00 - Hele dagen" } };
    expect(toRow(item(allDay), detail(allDay), page(allDay))).toMatchObject({ row: { endTime: null } });
    const night = { slug: "u", page: { start: "2030-12-10 22:00:00", end: "2030-12-11 02:00:00", time: "Kl. 22:00 - ons Kl. 02:00" } };
    expect(toRow(item(night), detail(night), page(night))).toMatchObject({ row: { date: "2030-12-10", endTime: "02:00" } });
  });
  test("a run over more than a day is multi-day, also when the page shows only its start", () => {
    // a weekend market: Saturday 11:00 to Sunday 16:00
    const weekend = { slug: "w", page: { start: "2030-12-14 11:00:00", end: "2030-12-15 16:00:00" } };
    expect(toRow(item(weekend), detail(weekend), page(weekend))).toEqual({ skip: "severalDays" });
    // an exhibition until the end of the year, its title bar "Kl. 10:00"
    const show = { slug: "x", page: { start: "2030-03-04 10:00:00", end: "2030-12-31 18:00:00", time: "Kl. 10:00" } };
    expect(toRow(item(show), detail(show), page(show))).toEqual({ skip: "severalDays" });
    const fullDay = { slug: "d", page: { start: "2030-12-14 20:00:00", end: "2030-12-15 20:00:00" } };
    expect(toRow(item(fullDay), detail(fullDay), page(fullDay))).toMatchObject({ row: { endTime: "20:00" } });
  });
  test("0 kr. is free when the ticket button says Gratis, else no stated price", () => {
    const free = { slug: "f", page: { price: "0", label: "(Gratis)" } };
    expect(toRow(item(free), detail(free), page(free))).toMatchObject({ row: { priceDKK: 0, free: true } });
    const hidden = { slug: "h", page: { price: "0", label: null } };
    expect(toRow(item(hidden), detail(hidden), page(hidden))).toMatchObject({ row: { priceDKK: null, free: null } });
    const none = { slug: "n", page: { price: null, ticketUrl: null, label: "(Gratis)" } };
    expect(toRow(item(none), detail(none), page(none))).toMatchObject({ row: { priceDKK: null, free: null, ticketUrl: null } });
  });
  test("a title that says the event is cancelled marks it so", () => {
    const off = { slug: "o", title: "AFLYST: Julekoncert" };
    expect(toRow(item(off), detail(off), page(off))).toMatchObject({ row: { cancelled: true } });
  });
});

describe("event list", () => {
  test("asks the calendar's list for the period, then the details of its events by slug, then each one's page", async () => {
    const { calls } = await run(siteOf([{ slug: "a" }, { slug: "b" }]));
    expect(calls.map((c) => c.method)).toEqual(["GET", "GET", "GET", "GET"]);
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
    expect(calls.slice(2).map((c) => c.url)).toEqual([`${PAGE}/a/`, `${PAGE}/b/`]);
  });
  test("reads only the pages of events that start in the period; the others run over several days", async () => {
    const { out, calls } = await run(siteOf([{ slug: "a" }, { slug: "show", starts: "4 mar" }]), { from: "2030-12-10", to: "2030-12-10" });
    expect(calls.filter((c) => c.url.startsWith(PAGE)).map((c) => c.url)).toEqual([`${PAGE}/a/`]);
    expect(new URL(calls[1]!.url).searchParams.getAll("slug[]")).toEqual(["a"]);
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["a"]);
    expect(out.skipped).toEqual({ severalDays: 1, unreadable: 0 });
    expect(out.complete).toBe(true);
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
      { slug: "late", starts: "20 dec", page: { start: "2030-12-20 19:00:00", end: null } },
      { slug: "off", title: "Aflyst: Banko" },
      { slug: "outside", starts: "2 dec", page: { start: "2031-01-02 19:00:00", end: null } },
      { slug: "early", starts: "2 dec", page: { start: "2030-12-02 10:00:00", end: null } },
    ];
    const { out } = await run(siteOf(events));
    expect(out.events.map((e: { id: string }) => e.id)).toEqual(["early", "late"]);
    const all = await run(siteOf(events), { from: "2030-12-01", to: "2030-12-31", includeCancelled: true });
    expect(all.out.events.map((e: { id: string }) => e.id)).toEqual(["early", "off", "late"]);
  });
  test("counts multi-day runs instead of listing them, and stays complete", async () => {
    const { out } = await run(siteOf([{ slug: "a" }, { slug: "run", page: { end: "2030-12-24 18:00:00" } }]));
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
      if (u.pathname === "/wp-json/wp/v2/events") return json(u.searchParams.getAll("slug[]").map((slug) => detail({ slug })));
      return html(pageHtml({ slug: "p" }));
    });
    expect(endless.calls.filter((c) => c.url.includes("/mbm/v2/events"))).toHaveLength(10);
    expect(endless.out.complete).toBe(false);
    const unreadable = await run(siteOf([{ slug: "a" }, { slug: "gone", detail: null }, { slug: "bad", page: { start: "soon" } }]));
    expect(unreadable.out.skipped.unreadable).toBe(2);
    expect(unreadable.out.events).toHaveLength(1);
    expect(unreadable.out.complete).toBe(false);
    const over = await run(siteOf([{ slug: "a" }, { slug: "b" }]), { from: "2030-12-01", to: "2030-12-31", limit: 1 });
    expect(over.out.events).toHaveLength(1);
    expect(over.out.complete).toBe(false);
  });
  test("every event of the period unreadable is Drift, not an empty list (hoaj/cph-activities#316)", async () => {
    // WordPress's JSON leaves out what the skill read: no event has details any more
    const noDetails = await failure(run(siteOf([{ slug: "a", detail: null }, { slug: "b", detail: null }, { slug: "c", detail: null }])));
    expect(noDetails.kind).toBe("drift");
    expect(noDetails.fingerprint).toBe("cph-activities:migogkbh:event list:output:events:all_unreadable");
    // the pages answer, but no start in them can be read
    const noStart = await failure(run(siteOf([{ slug: "a", page: { start: "soon" } }, { slug: "b", page: { start: "soon" } }])));
    expect(noStart.fingerprint).toBe("cph-activities:migogkbh:event list:output:events:all_unreadable");
    // no page has its schema.org Event: the page's own Drift
    const noEvent = await failure(run(siteOf([{ slug: "a", page: { start: null } }, { slug: "b", page: { start: null } }])));
    expect(noEvent.kind).toBe("drift");
    expect(noEvent.fingerprint).toStartWith("cph-activities:migogkbh:GET /kalender/begivenhed/{id}/:");
    // an Event of another shape is the page's Drift too, never an entry the Contract strips down to its @type
    const otherShape = await failure(run(siteOf([{ slug: "a", page: { event: { offers: [{ "@type": "Offer", price: "10" }] } } }, { slug: "b", page: { event: { startDate: 123 } } }])));
    expect(otherShape.kind).toBe("drift");
    expect(otherShape.fingerprint).toStartWith("cph-activities:migogkbh:GET /kalender/begivenhed/{id}/:zod:ld.@graph");
    // no title bar: the page's Drift, never the schema.org end the site may not show
    const noTitleBar = await failure(run(siteOf([{ slug: "a", page: { time: null } }, { slug: "b", page: { time: null } }])));
    expect(noTitleBar.kind).toBe("drift");
    expect(noTitleBar.fingerprint).toBe("cph-activities:migogkbh:GET /kalender/begivenhed/{id}/:zod:when:invalid_type");
  });
  test("an Event of another shape is never read as one with no start (review of #322)", () => {
    const parse = (ev: Record<string, unknown>) => getEventPage.response.safeParse({ ld: { "@graph": [{ "@type": "Event", startDate: "2030-12-10 16:00:00", ...ev }, { "@type": "Organization" }] }, when: [], ticketLabel: null });
    expect(parse({}).success).toBe(true);
    for (const ev of [{ offers: [{ price: "10" }] }, { startDate: 123 }, { endDate: 5 }, { startDate: undefined }]) expect(parse(ev).success).toBe(false);
  });
  test("one odd event, or one event alone, is counted unreadable, and a site that stops answering is no Drift", async () => {
    const odd = await run(siteOf([{ slug: "a" }, { slug: "b", page: { start: null } }]));
    expect(odd.out).toMatchObject({ total: 1, complete: false, skipped: { unreadable: 1 } });
    const oddShape = await run(siteOf([{ slug: "a" }, { slug: "b", page: { event: { offers: [{ price: "10" }] } } }]));
    expect(oddShape.out).toMatchObject({ total: 1, complete: false, skipped: { unreadable: 1 }, events: [{ id: "a" }] });
    const alone = await run(siteOf([{ slug: "a", page: { start: "soon" } }]));
    expect(alone.out).toMatchObject({ total: 0, complete: false, skipped: { unreadable: 1 } });
    const down = await run((req) => (req.url.startsWith(PAGE) ? new Response("", { status: 503 }) : siteOf([{ slug: "a" }, { slug: "b" }])(req)));
    expect(down.out).toMatchObject({ total: 0, complete: false, skipped: { unreadable: 2 } });
    expect(down.calls.filter((c) => c.url.startsWith(PAGE)).map((c) => c.url).filter((u, i, all) => all.indexOf(u) === i)).toEqual([`${PAGE}/a/`]);
  });
  test("an empty period is an empty, complete list", async () => {
    const { out } = await run(siteOf([]));
    expect(out).toMatchObject({ total: 0, complete: true, events: [] });
  });
  test("--to before --from is an input error", async () => {
    await expect(run(siteOf([]), { from: "2030-12-10", to: "2030-12-01" })).rejects.toThrow(/--to is before --from/);
  });
  test("the output fits the command's own output schema", async () => {
    const { out } = await run(siteOf([{ slug: "a" }, { slug: "b", places: ["København S"], categories: [], detail: { content: null }, page: { price: "0", label: "(Gratis)" } }]));
    expect(eventList.output!.safeParse(out).success).toBe(true);
  });
});

test("a 403 from the host's Imunify360 is a block, never Drift (#417)", async () => {
  const refusal = { message: "Access denied by Imunify360 bot-protection. IPs used for automation should be whitelisted" };
  const e = await failure(run(() => new Response(JSON.stringify(refusal), { status: 403, headers: { "content-type": "application/json" } })));
  expect([e.kind, e.details.blocked]).toEqual(["network", "imunify360"]);
});
