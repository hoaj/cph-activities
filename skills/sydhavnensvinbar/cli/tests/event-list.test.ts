import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import site from "../src/site";
import { dateOf, linesOf, plainTitle, rowsOf, timeOf } from "../src/lib/events";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

type O = { id?: number; title?: string; price?: number; in_stock?: boolean };
type P = { handle?: string; title?: string; text?: string | null; offers?: O[] };
const AT_52 = "<p>En aften med vin &amp; viden</p>\n<p><strong>Sydhavnens Vinbar</strong><br>Borgbjergsvej 52, København SV</p>";
// One product as the shop's oEmbed document writes it.
const product = (p: P = {}) => ({
  product_id: p.handle ?? "planted-quiz",
  title: p.title ?? "Planted quiz – 22. januar 2031 kl. 18",
  description: p.text === undefined ? AT_52 : p.text,
  brand: "Sydhavnens Vinbar",
  offers: (p.offers ?? [{}]).map((o, i) => ({ title: o.title ?? "Default Title", offer_id: o.id ?? 900 + i, sku: null, price: o.price ?? 99, currency_code: "DKK", in_stock: o.in_stock ?? true })),
  thumbnail_url: "https://cdn.example/x.png",
});
const giftCard = product({ handle: "elektronisk-gavekort", title: "Gavekort – vælg selv beløbet", text: "<p>Giv et gavekort</p>", offers: [{ title: "200 kr", price: 200 }, { title: "300 kr", price: 300 }] });
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json+oembed; charset=utf-8" } });
const shop = (products: unknown[]) => () => json({ title: "Arrangementer", products: [...products, giftCard], version: "1.0", type: "link" });

const JANUARY = { from: "2031-01-01", to: "2031-01-31" };
const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown> = JANUARY) => {
  const f = fakeFetch(handler);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
  eventList.output!.parse(out);
  return { out, paths: f.calls.map((r) => new URL(r.url).pathname + new URL(r.url).search) };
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
  test("an event with its day in the title: one row from one plain GET, no gift card", async () => {
    const { out, paths } = await run(shop([product()]));
    expect(paths).toEqual(["/collections/arrangementer.oembed"]);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events[0]).toEqual({
      id: "900",
      title: "Planted quiz",
      date: "2031-01-22",
      time: "18:00",
      venue: "Sydhavnens Vinbar",
      address: "Borgbjergsvej 52, 2450 København SV",
      area: "kbh",
      priceDKK: 99,
      soldOut: false,
      cancelled: false,
      description: "En aften med vin & viden\nSydhavnens Vinbar\nBorgbjergsvej 52, København SV",
      url: "https://sydhavnensvinbar.dk/products/planted-quiz",
      ticketUrl: "https://sydhavnensvinbar.dk/products/planted-quiz?variant=900",
    });
  });

  test("a title without a day takes the one its text names", async () => {
    const text = "<p><strong>22. januar 2031 kl. 18.30</strong></p><p>Vi ses den 22. januar 2031!</p>";
    const { out } = await run(shop([product({ title: "Årets planted quiz!", text })]), JANUARY);
    expect(out.events).toMatchObject([{ date: "2031-01-22", time: "18:30", title: "Årets planted quiz!" }]);
  });

  test("a text that names several days (a deadline, another evening) is unreadable, never a guess", async () => {
    const text = "<p>Tilmelding senest 20. januar 2031</p><p>22. januar 2031 kl. 18</p>";
    expect((await run(shop([product({ title: "Årets planted quiz!", text })]))).out).toMatchObject({ total: 0, unreadable: 1, complete: false });
  });

  test("an event whose title mentions a gift card is still an event", async () => {
    const { out } = await run(shop([product({ title: "Planted quiz 22. januar 2031 – giv det som gavekort" })]));
    expect(out).toMatchObject({ total: 1, complete: true });
  });

  test("a title may say which of the house's places: «hos Cellar4», but not «+ 1 Cellar4»", async () => {
    const at = async (title: string) => (await run(shop([product({ title })]))).out.events[0].venue;
    expect(await at("Planted quiz hos Cellar4 – 22. januar 2031")).toBe("Cellar4");
    expect(await at("Planted strik 22. januar 2031 + 1 Cellar4!")).toBe("Sydhavnens Vinbar");
  });

  test("a seating per option is a row per option, soonest first, each with its own seats left", async () => {
    const offers = [{ id: 3, title: "30/1-2031 kl.13:00" }, { id: 2, title: "29/1-2031 kl.16:30", in_stock: false }, { id: 1, title: "29/1-2031 kl.13:00" }];
    const { out } = await run(shop([product({ title: "Planted Champagnesmagning 29-30/1 - Vælg seating", text: "<p>29. &amp; 30. januar</p><p>Seatings kl. 13.00, 16.30</p>", offers })]));
    expect(out.events.map((e: any) => [e.id, e.date, e.time, e.soldOut, e.title])).toEqual([
      ["1", "2031-01-29", "13:00", false, "Planted Champagnesmagning"],
      ["2", "2031-01-29", "16:30", true, "Planted Champagnesmagning"],
      ["3", "2031-01-30", "13:00", false, "Planted Champagnesmagning"],
    ]);
  });

  test("the start and the place come from the text; an option may name another of the house's places", async () => {
    const text = "<p>Tidspunkt: Kl. 18.00 på de valgte datoer.</p><p>Sted: Minibaren, Borgbjergsvej 54, 2450 København SV.</p><p>Den 23. januar foregår hos Cellar4, ikke i Minibaren.</p>";
    const offers = [{ id: 1, title: "22. jan. 2031" }, { id: 2, title: "23. jan. 2031 CELLAR4!" }];
    const { out } = await run(shop([product({ title: "Planted Strikkeklub -Nye datoer 2031 + 1 Cellar4!", text, offers })]));
    expect(out.events.map((e: any) => [e.date, e.time, e.venue, e.address, e.title])).toEqual([
      ["2031-01-22", "18:00", "Minibaren", "Borgbjergsvej 54, 2450 København SV", "Planted Strikkeklub"],
      ["2031-01-23", "18:00", "Cellar4", "Badstuestræde 4, 1209 København K", "Planted Strikkeklub"],
    ]);
  });

  test("options that are ticket sizes are one showing: sold out only when all are, from the cheapest, linking one with seats", async () => {
    const offers = [{ id: 1, title: "2 personer", price: 198, in_stock: false }, { id: 2, title: "4 personer", price: 396 }];
    const { out } = await run(shop([product({ offers })]));
    expect(out.events).toHaveLength(1);
    expect(out.events[0]).toMatchObject({ soldOut: false, priceDKK: 198, ticketUrl: "https://sydhavnensvinbar.dk/products/planted-quiz?variant=2" });
  });

  test("a cancelled event is left out unless asked for", async () => {
    const products = [product({ title: "AFLYST: Planted quiz – 22. januar 2031 kl. 18" })];
    expect((await run(shop(products))).out.events).toEqual([]);
    expect((await run(shop(products), { ...JANUARY, includeCancelled: true })).out.events[0]).toMatchObject({ cancelled: true });
  });

  test("not complete: an event without a readable day, today in the period, more rows than --limit, a full document", async () => {
    expect((await run(shop([product(), product({ title: "Planted foredrag", text: "<p>Dato følger</p>" })]))).out).toMatchObject({ complete: false, unreadable: 1, total: 1 });
    expect((await run(shop([product()]), { from: "2020-01-01", to: "2031-01-31" })).out.complete).toBe(false);
    const many = await run(shop([product({ offers: [{ id: 1, title: "22/1-2031" }, { id: 2, title: "23/1-2031" }] })]), { ...JANUARY, limit: 1 });
    expect(many.out).toMatchObject({ complete: false, total: 2 });
    expect(many.out.events).toHaveLength(1);
    expect((await run(shop([product(), ...Array(48).fill(giftCard)]))).out).toMatchObject({ complete: false, total: 1 });
  });

  test("a period with no event is empty and complete; a product without a text still gives its row", async () => {
    expect((await run(shop([product()]), { from: "2031-02-01", to: "2031-02-10" })).out).toMatchObject({ total: 0, complete: true, events: [] });
    expect((await run(shop([product({ text: null })]))).out.events[0]).toMatchObject({ description: null, venue: "Sydhavnens Vinbar" });
  });

  test("a document without products, or a product without options, is Drift", async () => {
    expect((await failure(run(() => json({ title: "Arrangementer", products: [] })))).kind).toBe("drift");
    expect((await failure(run(() => json({ products: [{ ...product(), offers: undefined }] })))).kind).toBe("drift");
  });

  test("--to before --from is an input failure", async () => {
    expect((await failure(run(shop([]), { from: "2031-01-10", to: "2031-01-01" }))).kind).toBe("input");
  });
});

const TODAY = "2026-12-17"; // a Thursday

describe("dateOf", () => {
  test("a day with and without a year, by name and by number", () => {
    expect(dateOf("26. januar 2027 kl. 18", TODAY)).toBe("2027-01-26");
    expect(dateOf("29/12 kl.13:00", TODAY)).toBe("2026-12-29");
    expect(dateOf("29/12-26 kl.13", TODAY)).toBe("2026-12-29");
    expect(dateOf("Onsdag 27.jan.", TODAY)).toBe("2027-01-27");
    expect(dateOf("Torsdag 17.juni", TODAY)).toBe("2027-06-17");
    expect(dateOf("Onsdag 17.marts CELLAR4!", TODAY)).toBe("2027-03-17");
  });
  test("a day just gone is this year's, not next year's", () => {
    expect(dateOf("29/12 kl.13:00", "2027-01-10")).toBe("2026-12-29");
  });
  test("a weekday finds its year: an option long gone is past, one far ahead is next year's", () => {
    expect(dateOf("Onsdag 27.jan.", "2027-06-01")).toBe("2027-01-27");
    expect(dateOf("Onsdag 22.sep", TODAY)).toBe("2027-09-22");
    expect(dateOf("Onsdag 17.nov", "2027-01-10")).toBe("2027-11-17");
  });
  test("a day with dots, and a clock glued to the day, which is no year", () => {
    expect(dateOf("29.12.2026", TODAY)).toBe("2026-12-29");
    expect(dateOf("29.12 kl.13", TODAY)).toBe("2026-12-29");
    expect(dateOf("29/12-13:00", TODAY)).toBe("2026-12-29");
    expect(dateOf("kl. 18.30", TODAY)).toBeUndefined();
  });
  test("a weekday that does not fit, no such day, or several days cannot be read", () => {
    expect(dateOf("Onsdag 28.jan", TODAY)).toBeNull();
    expect(dateOf("31. februar 2027", TODAY)).toBeNull();
    expect(dateOf("29-30/12", TODAY)).toBeNull();
    expect(dateOf("29. & 30. december", TODAY)).toBeNull();
    expect(dateOf("29/12 og 30/12", TODAY)).toBeNull();
    for (const t of ["29. til 30. december", "27. eller 28. januar", "29., 30. december", "29. – 30. december"]) expect(dateOf(t, TODAY)).toBeNull();
    expect(dateOf("VinQuiz 2 – 26. januar 2027", TODAY)).toBe("2027-01-26");
  });
  test("other numbers are no day", () => {
    for (const t of ["200 kr", "2 personer", "Hold på 2, 4 eller 6 personer", "3. marked", "Default Title", "Kl. 18-21"]) expect(dateOf(t, TODAY)).toBeUndefined();
    expect(dateOf("1/2 flaske", TODAY, false)).toBeUndefined();
  });
});

describe("timeOf and plainTitle", () => {
  test("the start; none when the text lists several", () => {
    expect(timeOf("Kl. 18.00 på de valgte onsdage")).toBe("18:00");
    expect(timeOf("26. januar 2027 kl. 18")).toBe("18:00");
    expect(timeOf("Seatings begge dage kl. 13.00, 16.30 & 20.00 á 3t")).toBeNull();
    expect(timeOf("cykl 18")).toBeNull();
  });
  test("an option's start without «kl.»", () => {
    const p = { product_id: "x", title: "X", description: null, offers: [{ offer_id: 1, title: "29/12 13:00", price: 1, in_stock: true }] };
    expect(rowsOf(p, TODAY).rows).toMatchObject([{ date: "2026-12-29", time: "13:00" }]);
  });
  test("an option's start glued to its day, or after a dash", () => {
    for (const title of ["29/12-13:00", "29/12 - 13:00", "29.12 kl.13"]) {
      const p = { product_id: "x", title: "X", description: null, offers: [{ offer_id: 1, title, price: 1, in_stock: true }] };
      expect(rowsOf(p, TODAY).rows).toMatchObject([{ date: "2026-12-29", time: "13:00" }]);
    }
  });
  test("the lines of a text in HTML", () => {
    expect(linesOf('<div style="a">\n<p><em>Vin</em> &amp;\n viden</p><ul>\n<li>Æble&#33;</li></ul>2450<br/>København</div>')).toEqual(["Vin & viden", "Æble!", "2450", "København"]);
  });
  test("a title keeps its words and loses emoji, day, clock and the call to choose", () => {
    expect(plainTitle("🍷🎁Ekstra VinQuiz aften - Oplagt julegaveidé – 26. januar 2027 kl. 18")).toBe("Ekstra VinQuiz aften – Oplagt julegaveidé");
    expect(plainTitle("Den årlige luksus Champagnesmagning 29-30/12  - Vælg seating")).toBe("Den årlige luksus Champagnesmagning");
    expect(plainTitle("Minibarens Strikkeklub -Nye datoer onsdag & torsdag 2027 + 1 Cellar4!")).toBe("Minibarens Strikkeklub");
    expect(plainTitle("Årets VinQuiz!  Seriøst Too Good to Pass Up")).toBe("Årets VinQuiz! Seriøst Too Good to Pass Up");
    expect(plainTitle("26. januar")).toBe("26. januar");
    for (const t of ["Planted quiz den 17. december kl. 18", "Planted quiz d. 26. januar 2027", "Planted quiz 26. januar kl. 18-21", "Planted quiz (26. januar)", "Planted quiz fra kl. 13", "Planted quiz torsdag d. 17. december kl. 18.00 - 21.00"]) expect(plainTitle(t)).toBe("Planted quiz");
  });
});
