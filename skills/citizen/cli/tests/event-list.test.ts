import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import site from "../src/site";
import { dateOf } from "../src/lib/events";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type C = { id?: string; date?: string | null; title?: string; when?: string; price?: string | null; book?: string; disabled?: boolean; experience?: string; noLink?: boolean };
// One card as citizencph.dk writes it (Understory's storefront), the long utility classes left out.
const card = (c: C) => {
  const exp = c.experience ?? "fb172264252990ae99255139341101ba";
  const id = c.id ?? "2bc0acbc-d492-46ad-b4d8-b5b06d16727e";
  const from = c.date === null ? "" : `&amp;from=${c.date ?? "2030-12-16"}`;
  return `<li class="d_flex min-w_[0]"><article class="pos_relative d_flex"><a class="pos_absolute" href="/experience/${exp}" data-discover="true"><span class="sr_true">Se ${c.title ?? "Cocktails &amp; Comedy - Dansk"}</span></a>
<div class="w_full"><img alt="" src="/_vercel/image?w=1080"/></div>
<div class="d_flex flex-d_column"><div class="d_flex flex-d_column gap_micro"><h3 class="textStyle_subheadline-small Text lc_2">${c.title ?? "Cocktails &amp; Comedy - Dansk"}</h3><div class="d_flex flex-d_column gap_tiny"><span class="textStyle_body-small-regular Text">${c.when ?? "man. den 16. december 2030<!-- --> · 18.00 – 21.00"}</span></div></div>
<div class="d_flex flex-d_row"><span class="pointer-events_none"><span aria-disabled="false" class="Badge"><span data-testid="icon"><svg></svg></span><span>København</span></span></span>${c.price === null ? "" : `<p class="textStyle_body-large-bold Text">Fra <span class="Text"><span>${c.price ?? "75&nbsp;kr."}</span></span></p>`}</div>
<div class="pos_relative z_[2]">${
    c.noLink
      ? `<span class="Button__main" aria-disabled="true"><span class="Button__content">${c.book ?? "Udsolgt"}</span></span>`
      : `<a class="Button__main" aria-disabled="${c.disabled ? "true" : "false"}" href="/upcoming-events/book?experienceId=${exp}&amp;eventId=${id}${from}" data-discover="true"><span class="Button__content">${c.book ?? "Book"}</span></a>`
  }</div></div></article></li>`;
};
const page = (cards: string[]) =>
  `<!doctype html><html><body><h1>Kommende oplevelser</h1><div class=""><ol class="li-s_none m_none p_none d_grid">${cards.join("")}</ol></div><section><p>Køb gavekort</p></section></body></html>`;
const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });
// The page's last showing, so a period before it can be complete.
const later = card({ id: "later", date: "2031-06-30", title: "Later" });

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = { from: "2030-12-01", to: "2030-12-31" }) => {
  const f = fakeFetch(handler);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  eventList.output!.parse(out);
  return { out, calls: f.calls };
};
const failure = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof Failure) return e;
    throw e;
  }
  throw new Error("expected a Failure");
};

describe("event list", () => {
  test("reads a card into a row with one plain GET of the upcoming-events page", async () => {
    const { out, calls } = await run(() => html(page([card({}), later])));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method ?? "GET").toBe("GET");
    expect(new URL(calls[0]!.url).href).toBe("https://citizencph.dk/upcoming-events");
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events[0]).toEqual({
      id: "2bc0acbc-d492-46ad-b4d8-b5b06d16727e",
      title: "Cocktails & Comedy - Dansk",
      date: "2030-12-16",
      time: "18:00",
      venue: "Citizen",
      address: "Valkendorfsgade 22, 1151 København K",
      area: "kbh",
      priceDKK: 75,
      priceText: "Fra 75 kr.",
      soldOut: false,
      cancelled: false,
      description: null,
      url: "https://citizencph.dk/experience/fb172264252990ae99255139341101ba",
      ticketUrl:
        "https://citizencph.dk/upcoming-events/book?experienceId=fb172264252990ae99255139341101ba&eventId=2bc0acbc-d492-46ad-b4d8-b5b06d16727e&from=2030-12-16",
    });
  });

  test("a showing past midnight takes its start; a price of a thousand or more keeps every digit", async () => {
    const { out } = await run(() =>
      html(page([card({ id: "nye", date: "2030-12-31", title: "NYTÅRSAFTEN x Citizen", when: "31. dec. 21.00 – 1. jan. 04.00", price: "1.295&nbsp;kr." }), later])),
    );
    expect(out.events[0]).toMatchObject({ id: "nye", date: "2030-12-31", time: "21:00", priceDKK: 1295, priceText: "Fra 1.295 kr." });
  });

  test("two showings on one day are two rows, soonest first, and only the asked period is kept", async () => {
    const { out } = await run(
      () =>
        html(
          page([
            card({ id: "b", date: "2030-12-20", when: "fre. den 20. december 2030 · 21.00 – 22.30" }),
            card({ id: "a", date: "2030-12-20", when: "fre. den 20. december 2030 · 19.00 – 20.30" }),
            card({ id: "c", date: "2031-01-02" }),
            card({ id: "x", date: "2030-12-16" }),
            later,
          ]),
        ),
      { from: "2030-12-17", to: "2030-12-31" },
    );
    expect(out.events.map((e: { id: string; time: string }) => [e.id, e.time])).toEqual([["a", "19:00"], ["b", "21:00"]]);
    expect(out.complete).toBe(true);
  });

  test("a disabled or «Udsolgt» Book button is sold out; a card without a price still gives a row", async () => {
    const { out } = await run(() => html(page([card({ id: "a", disabled: true }), card({ id: "b", book: "Udsolgt" }), card({ id: "c", price: null }), later])));
    expect(out.events.map((e: { soldOut: boolean }) => e.soldOut)).toEqual([true, true, false]);
    expect(out.events[2]).toMatchObject({ priceDKK: null, priceText: null });
  });

  test("a showing without a Book link (sold out) still gives a row, from its date line and show page", async () => {
    const { out } = await run(() =>
      html(page([card({ noLink: true, when: "tirs. den 17. december 2030<!-- --> · 19.00 – 21.00" }), card({ noLink: true, book: "Sold out", experience: "ed73", when: "tors. den 19. december 2030 · 19.00 – 21.45" }), later])),
    );
    expect(out).toMatchObject({ total: 2, complete: true, unreadable: 0 });
    expect(out.events[0]).toMatchObject({
      id: "fb172264252990ae99255139341101ba:2030-12-17:1900",
      date: "2030-12-17",
      time: "19:00",
      soldOut: true,
      url: "https://citizencph.dk/experience/fb172264252990ae99255139341101ba",
      ticketUrl: null,
    });
    expect(out.events[1]).toMatchObject({ id: "ed73:2030-12-19:1900", soldOut: true });
  });

  test("a card whose date can be read neither from a link nor from its date line is unreadable", async () => {
    const { out } = await run(() => html(page([card({ noLink: true, when: "snart" }), later])));
    expect(out).toMatchObject({ total: 0, complete: false, unreadable: 1 });
  });

  test("an empty list is no Drift, but not complete: the page cannot tell an empty day from one past its list", async () => {
    const { out } = await run(() => html(page([])));
    expect(out).toMatchObject({ total: 0, complete: false, unreadable: 0, events: [] });
  });

  test("complete is false when a card cannot be read, the period takes in today, passes the last showing, or rows pass --limit", async () => {
    expect((await run(() => html(page([card({}), card({ id: "bad", date: null, when: "snart" }), later])))).out).toMatchObject({ complete: false, unreadable: 1, total: 1 });
    expect((await run(() => html(page([card({}), later])), { from: "2020-01-01", to: "2030-12-31" })).out.complete).toBe(false);
    expect((await run(() => html(page([card({})])))).out).toMatchObject({ complete: false, total: 1 });
    const many = await run(() => html(page([card({ id: "a" }), card({ id: "b" }), later])), { from: "2030-12-01", to: "2030-12-31", limit: 1 });
    expect(many.out).toMatchObject({ complete: false, total: 2 });
    expect(many.out.events).toHaveLength(1);
  });

  test("a page without the list is Drift", async () => {
    const e = await failure(run(() => html("<!doctype html><html><body><p>Ny side</p></body></html>")));
    expect(e.kind).toBe("drift");
  });

  test("--to before --from is an input failure", async () => {
    const e = await failure(run(() => html(page([])), { from: "2030-12-10", to: "2030-12-01" }));
    expect(e.kind).toBe("input");
  });
});

describe("dateOf", () => {
  test("reads the day with or without a year; without one, the next such day from today", () => {
    expect(dateOf("ons. den 16. december 2026 · 18.00 – 21.00", "2026-12-16")).toBe("2026-12-16");
    expect(dateOf("31. dec. 21.00 – 1. jan. 04.00", "2026-12-16")).toBe("2026-12-31");
    expect(dateOf("4. jan. 18.00 – 21.00", "2026-12-16")).toBe("2027-01-04");
    expect(dateOf("15. dec. 22.00 – 16. dec. 02.00", "2026-12-16")).toBe("2026-12-15");
    expect(dateOf("snart", "2026-12-16")).toBeNull();
    expect(dateOf("31. februar 2027", "2026-12-16")).toBeNull();
  });
});
