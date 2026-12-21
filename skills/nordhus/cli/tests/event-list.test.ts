import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventList from "../src/commands/event-list";
import { dateOf, dayOf, priceOf, slugOf, statusOf, timeOf } from "../src/lib/events";
import site from "../src/site";
import { failure, fakeFetch, html, json, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type Card = { slug?: string; tags?: string[]; cats?: string[]; title?: string; subtitle?: string };
// One card of the events list, as the theme's admin-ajax answer carries it (the ticket link in a comment, as captured).
const card = (c: Card = {}) => `
	<div class="event-item relative overflow-hidden">
		<img src="https://nordhus.dk/wp-content/uploads/planted.jpg" alt="">
		<a href="https://nordhus.dk/event/${c.slug ?? "planted-koncert"}/" class="absolute inset-0 z-20">
		<div class="overlay-content">
			<div class="event-tags flex gap-2.5 mb-10">${(c.tags ?? ["torsdag", "14.01.2027", "19:30", "175 DKK"]).map((t) => `<span class="py-1.5 text-xs">${t}</span>`).join("")}</div>
			<div class="event-item-bottom flex flex-col gap-3">
				<div class="event-cats flex gap-2.5">${(c.cats ?? ["KONCERT"]).map((t) => `<span class="text-xs">${t}</span>`).join("")}</div>
				<h1 class="event-title text-white uppercase">${c.title ?? "Planted Kvartet"}</h1>
				<p class="hidden sm:block text-white text-base">${c.subtitle ?? "VINTERJAZZ I NORDHUS"}</p>
				<div class="event-cta"><!-- <a class="btn" href="https://nordhus.billetten.dk/index/eventdetails/eventno/1">Book</a> --><span class="btn">læs mere</span></div>
			</div>
		</div>
		</a>
	</div>`;
const list = (cards: string[], next = 0) => json({ data: cards.join(""), nextPageNumber: next }, 200, { "content-type": "text/html; charset=UTF-8" });

type Page = { id?: number; info?: string[]; excerpt?: string; detail?: string; cta?: [string, string][] };
// The event's own page, as captured: the card's tags again, the start and price, the programme, the text, the buttons.
const page = (p: Page = {}) => `<!doctype html><html><head><link rel='shortlink' href='https://nordhus.dk/?p=${p.id ?? 70001}' /></head><body>
<div class="event-single-container-wrapper"><div class="event-content-container-wrapper">
	<h1 class="event-title">Planted Kvartet</h1>
	<div class="hidden sm:block event-detail wysiwyg"><h3>${p.detail ?? "Planted jazz &amp; mere"}</h3><p>Glæd dig.</p></div>
</div>
<div class="basis-1/2"><div class="event-content-container sm:sticky">
	<div class="event-top-container">
		<div class="event-tags"><span>torsdag</span><span>14.01.2027</span><span>19:30</span></div>
		<div class="event-info">${(p.info ?? ["Koncertstart<strong>19:30</strong>", "pris<strong>175 DKK</strong>"]).map((i) => `<span class="uppercase">${i}</span>`).join("")}</div>
		<div class="event-excerpt">${p.excerpt ?? "<p>PROGRAM</p><p>18.00: Langbordsmiddag (tilkøbes)</p>"}</div>
	</div>
	<div class="event-cta">${(p.cta ?? [["https://nordhus.billetten.dk/index/eventdetails/eventno/9001", "KØB BILLETTER"]]).map(([h, t]) => `<a class="btn primary" href="${h}">${t}</a>`).join("")}</div>
</div><div class="block sm:hidden event-detail wysiwyg"><h3>${p.detail ?? "Planted jazz &amp; mere"}</h3></div></div>
</div></body></html>`;

/** Answers the list's pages in turn and each event page by its slug. */
const run = async (pages: Response[] | (() => Response), args: Record<string, unknown>, eventPages: Record<string, string> = {}) => {
  const lists = Array.isArray(pages) ? [...pages] : null;
  const f = fakeFetch((r) => {
    if (r.method === "POST") return lists ? (lists.shift() ?? list([])) : (pages as () => Response)();
    const slug = /\/event\/([^/]+)\//.exec(r.url)?.[1] ?? "";
    return html(eventPages[slug] ?? page());
  });
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  return { out, calls: f.calls };
};
const PERIOD = { from: "2027-01-01", to: "2027-01-31" };

describe("event list", () => {
  test("reads a card and its page into a row: one POST for the list, one GET for the page, with the honest user-agent", async () => {
    const { out, calls } = await run([list([card()])], PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ["POST", "https://nordhus.dk/wp-admin/admin-ajax.php"],
      ["GET", "https://nordhus.dk/event/planted-koncert/"],
    ]);
    expect(calls[0]!.headers["content-type"]).toContain("application/x-www-form-urlencoded");
    expect(String(calls[0]!.body ?? "")).toContain("action=get_events_html");
    expect(calls.every((c) => c.headers["user-agent"] === "cph-activities (+https://github.com/hoaj/cph-activities)")).toBe(true);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "70001",
        title: "Planted Kvartet",
        categories: ["KONCERT"],
        date: "2027-01-14",
        time: "19:30",
        endTime: null,
        venue: "Nordhus",
        address: "Århusgade 124A, 2150 Nordhavn",
        area: "cph",
        priceDKK: 175,
        free: false,
        priceText: "175 DKK",
        soldOut: null,
        cancelled: false,
        url: "https://nordhus.dk/event/planted-koncert/",
        ticketUrl: "https://nordhus.billetten.dk/index/eventdetails/eventno/9001",
        description: "VINTERJAZZ I NORDHUS\nPlanted jazz & mere\nGlæd dig.\nPROGRAM\n18.00: Langbordsmiddag (tilkøbes)",
      },
    ]);
  });

  test("two showings of one event are two posts, two rows, soonest first; only the period's pages are read", async () => {
    const cards = [
      card({ slug: "planted-b", tags: ["onsdag", "27.01.2027", "19:00"] }),
      card({ slug: "planted-a", tags: ["onsdag", "13.01.2027", "19:00"] }),
      card({ slug: "planted-feb", tags: ["onsdag", "24.02.2027", "19:00"] }),
    ];
    const { out, calls } = await run([list(cards)], PERIOD, { "planted-a": page({ id: 1 }), "planted-b": page({ id: 2 }) });
    expect(out.events.map((e: any) => [e.id, e.date, e.url])).toEqual([
      ["1", "2027-01-13", "https://nordhus.dk/event/planted-a/"],
      ["2", "2027-01-27", "https://nordhus.dk/event/planted-b/"],
    ]);
    expect(calls.filter((c) => c.method === "GET")).toHaveLength(2);
  });

  test("pages on until a page ends after the period, and stops there", async () => {
    const p1 = list([card({ slug: "a", tags: ["13.01.2027", "19:00"] })], 2);
    const p2 = list([card({ slug: "b", tags: ["30.01.2027", "19:00"] }), card({ slug: "c", tags: ["03.02.2027", "19:00"] })], 3);
    const p3 = list([card({ slug: "d", tags: ["20.01.2027", "19:00"] })], 0);
    const { out, calls } = await run([p1, p2, p3], PERIOD);
    expect(calls.filter((c) => c.method === "POST").map((c) => String(c.body))).toEqual(["action=get_events_html&paged=1", "action=get_events_html&paged=2"]);
    expect(out.events.map((e: any) => e.date)).toEqual(["2027-01-13", "2027-01-30"]);
    expect(out.complete).toBe(true);
  });

  test("a sold-out concert; a cancelled one only with --include-cancelled", async () => {
    const cards = [card({ slug: "sold", title: "UDSOLGT – Planted Trio" }), card({ slug: "off", title: "Planted Duo (AFLYST)", tags: ["15.01.2027", "20:00"] })];
    const { out } = await run([list(cards)], PERIOD);
    expect(out.events).toHaveLength(1);
    expect(out.events[0]).toMatchObject({ title: "Planted Trio", soldOut: true, cancelled: false });
    const all = await run([list(cards)], { ...PERIOD, includeCancelled: true });
    expect(all.out.events[1]).toMatchObject({ title: "Planted Duo", cancelled: true });
  });

  test("sold out by a tag or the page's button", async () => {
    const { out } = await run([list([card({ slug: "x", tags: ["14.01.2027", "19:30", "UDSOLGT"] }), card({ slug: "y", tags: ["15.01.2027", "19:30"] })])], PERIOD, {
      y: page({ id: 2, cta: [["https://nordhus.billetten.dk/index/eventdetails/eventno/9002", "UDSOLGT"]] }),
    });
    expect(out.events.map((e: any) => e.soldOut)).toEqual([true, true]);
  });

  test("prices: free for all, a talk's ticket elsewhere, the dinner's button passed over, a bare number", async () => {
    const pages = {
      free: page({ id: 1, info: ["<strong>19:30</strong>", "<strong>gratis</strong>"], cta: [["https://nordhus.billetten.dk/index/eventdetails/eventno/1", "HENT GRATIS BILLET"]] }),
      talk: page({ id: 2, info: ["Start<strong>20:00</strong>", "pris<strong>200 DKK</strong>"], cta: [["https://www.fof.dk/planted", "KØB BILLET TIL TALK"], ["https://nordhus.billetten.dk/index/eventdetails/eventno/141485", "KØB LANGBORDSMIDDAG"]] }),
      walk: page({ id: 3, info: ["Start<strong>17:00</strong>", "<strong>gratis</strong>"], cta: [["https://nordhus.billetten.dk/index/eventdetails/eventno/141485", "KØB BILLETTER TIL LANGBORDSMIDDAG"]] }),
      funk: page({ id: 4, info: ["Koncertstart<strong>20:00</strong>"], cta: [] }),
    };
    const cards = [
      card({ slug: "free", tags: ["12.01.2027", "19:30", "GRATIS"] }),
      card({ slug: "talk", tags: ["13.01.2027", "20:00", "200 DKK"] }),
      card({ slug: "walk", tags: ["14.01.2027", "17:00"] }),
      card({ slug: "funk", tags: ["15.01.2027", "20:00", "295"] }),
    ];
    const { out } = await run([list(cards)], PERIOD, pages);
    expect(out.events.map((e: any) => [e.priceDKK, e.free, e.priceText, e.ticketUrl])).toEqual([
      [0, true, "gratis", "https://nordhus.billetten.dk/index/eventdetails/eventno/1"],
      [200, false, "200 DKK", "https://www.fof.dk/planted"],
      [0, true, "gratis", null],
      [295, false, "295", null],
    ]);
  });

  test("an evening only for members is left out", async () => {
    const { out } = await run([list([card({ slug: "m" }), card({ slug: "n", tags: ["15.01.2027", "19:00"] })])], PERIOD, {
      m: page({ id: 1, detail: "Generalforsamling – kun for medlemmer" }),
      n: page({ id: 2, detail: "10 % rabat for medlemmer af Planted" }),
    });
    expect(out.events.map((e: any) => e.id)).toEqual(["2"]);
  });

  test("one evening of a course sold as a whole is left out, a workshop on several dates is not", async () => {
    const { out } = await run([list([card({ slug: "a" }), card({ slug: "b" }), card({ slug: "c", tags: ["15.01.2027", "19:00"] })])], PERIOD, {
      a: page({ id: 1, detail: "Deltag i denne række på tre workshops" }),
      b: page({ id: 2, detail: "PRIS: 250 kr. for garn og 3 gange workshop." }),
      c: page({ id: 3, detail: "Broderiworkshop. DATOER: 23. februar, 31. marts og 28. april" }),
    });
    expect(out.events.map((e: any) => e.id)).toEqual(["3"]);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
  });

  test("the long-table dinner, a standing offer with no date, is no row and no gap", async () => {
    const { out, calls } = await run([list([card({ slug: "faellesmiddag", tags: [], title: "Langbordsmiddag" }), card()])], PERIOD);
    expect(out.events.map((e: any) => e.title)).toEqual(["Planted Kvartet"]);
    expect(out).toMatchObject({ complete: true, unreadable: 0 });
    expect(calls.some((c) => c.url.includes("faellesmiddag"))).toBe(false);
  });

  test("--query searches the title, the category and the text", async () => {
    const { out } = await run([list([card({ slug: "a", cats: ["TALK"], title: "A" }), card({ slug: "b", title: "B" })])], { ...PERIOD, query: "talk  JAZZ" });
    expect(out.events.map((e: any) => e.title)).toEqual(["A"]);
  });

  test("not complete: an unreadable card in the period, the limit, a period with today in it, paging that does not end", async () => {
    expect((await run([list([card(), card({ slug: "x", tags: ["14.01", "19:00"] })])], PERIOD)).out).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect((await run([list([card(), card({ slug: "x", title: "" })])], PERIOD)).out).toMatchObject({ unreadable: 1, complete: false });
    // a card outside the period says nothing about it
    expect((await run([list([card(), card({ slug: "x", title: "", tags: ["03.03.2027"] })])], PERIOD)).out).toMatchObject({ unreadable: 0, complete: true });
    const two = await run([list([card({ slug: "a" }), card({ slug: "b" })])], { ...PERIOD, limit: 1 });
    expect(two.out).toMatchObject({ total: 2, complete: false });
    expect(two.out.events).toHaveLength(1);
    expect(two.calls.filter((c) => c.method === "GET")).toHaveLength(1);
    expect((await run([list([card()])], { to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
    let n = 0;
    const endless = await run(() => list([card({ slug: `e${n}`, tags: [`0${(n % 9) + 1}.01.2027`] })], ++n + 1), PERIOD);
    expect(endless.out.complete).toBe(false);
    expect(endless.calls.filter((c) => c.method === "POST")).toHaveLength(10);
  });

  test("an empty list is an empty list; an answer of another shape, or cards none of which can be read, are Drift", async () => {
    expect((await run([list([])], PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run([json({ html: "<div></div>" })], PERIOD))).kind).toBe("drift");
    expect((await failure(run([json({ data: 3, nextPageNumber: 0 })], PERIOD))).kind).toBe("drift");
    expect((await failure(run([list([card({ title: "" }), card({ slug: "b", title: "" })])], PERIOD))).kind).toBe("drift");
    // an event page without its tags is a changed page
    expect((await failure(run([list([card()])], PERIOD, { "planted-koncert": "<!doctype html><html><body><div class='event-content-container'></div></body></html>" }))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2027-02-30" }).success).toBe(false);
    expect((await failure(run(() => { throw new Error("no request may be sent"); }, { from: "2027-01-02", to: "2027-01-01" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("dates, times, days of a card's tags and the page's link", () => {
    expect([dateOf("3.1.2027"), dateOf("30.02.2027"), dateOf("14.01"), dateOf(null)]).toEqual(["2027-01-03", null, null, null]);
    expect([timeOf("19:30"), timeOf("9:05"), timeOf("14.01"), timeOf("25:00"), timeOf("GRATIS")]).toEqual(["19:30", "09:05", null, null, null]);
    expect(dayOf(["onsdag", "13.01.2027", "19:00"])).toBe("2027-01-13");
    expect(dayOf([])).toBe(null);
    expect(dayOf(["13.-15.01.2027"])).toBe("unreadable");
    expect(slugOf("https://nordhus.dk/event/sinne-eeg/")).toBe("sinne-eeg");
    expect(slugOf("https://nordhus.billetten.dk/index/eventdetails/eventno/1")).toBe(null);
  });

  test("a price: the ticket's, and free only for what is open to all", () => {
    expect(priceOf("175 DKK")).toEqual({ priceDKK: 175, free: false, priceText: "175 DKK" });
    expect(priceOf("pris125 DKK")).toEqual({ priceDKK: 125, free: false, priceText: "125 DKK" });
    expect(priceOf("GRATIS")).toEqual({ priceDKK: 0, free: true, priceText: "GRATIS" });
    expect(priceOf("Gratis med entré")).toEqual({ priceDKK: null, free: null, priceText: "Gratis med entré" });
    expect(priceOf("1.250 kr.")).toMatchObject({ priceDKK: 1250, free: false });
    expect(priceOf(null)).toEqual({ priceDKK: null, free: null, priceText: null });
  });

  test("status words", () => {
    expect(statusOf("UDSOLGT: Planted")).toEqual({ title: "Planted", soldOut: true, cancelled: false });
    expect(statusOf("Planted – AFLYST")).toEqual({ title: "Planted", soldOut: null, cancelled: true });
    expect(statusOf("Udsolgte drømme")).toEqual({ title: "Udsolgte drømme", soldOut: null, cancelled: false });
  });
});
