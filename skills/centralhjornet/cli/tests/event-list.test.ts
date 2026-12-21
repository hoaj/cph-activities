import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import eventList from "../src/commands/event-list";
import { dateOf, hoursOf, plain, priceOf, statusOf, yearOf } from "../src/lib/events";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
// The page writes no year: "today" is ten days before the period, as on the live page in December.
beforeEach(() => {
  home = tempHome();
  setSystemTime(new Date("2030-12-10T12:00:00Z"));
});
afterEach(() => {
  setSystemTime();
  home.cleanup();
});

const html = (body: string, type = "text/html; charset=utf-8") => new Response(body, { headers: { "content-type": type } });
const run = async (body: string, args: Record<string, unknown>, type?: string) => {
  const f = fakeFetch(() => html(body, type));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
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

type B = { id?: number; when?: string[]; title?: string | null; text?: string[] };
// A block of the calendar page, as captured: the date column (with the editor's zero-width spaces), a picture, the text.
const block = (b: B = {}, i = 0) => `<div id="site-container-${b.id ?? 9001 + i}" class="Container Placeholder con-39 " data-snap="1"><div class="row">
  <div class="column step-4-12 step-5-2"><div class="Container Placeholder con-133 "><div class="row"><div class="column step-4-12">
    <div class="Container ModuleElement Textarea AutoResizable con-117 "><div class="Module-1 Textarea">
      ${(b.when ?? ["\u200b\u200bsøndag", "22/12", "kl. 20:00", "der kan reserveres bord kl. 18:00 på <a href=\"mailto:x@example.com\">x@example.com\u200b</a>"]).map((l) => `<p class="custom35">\n\t${l}\n</p>`).join("\n")}
    </div></div></div></div></div></div>
  <div class="column step-4-12 step-5-5"><div class="Container ModuleElement Image con-56 "><img src="/planted.jpg" alt="planted"></div></div>
  <div class="column step-4-12 step-5-5"><div class="Container Placeholder con-133 "><div class="row"><div class="column step-4-12">
    <div class="Container ModuleElement Textarea AutoResizable con-117 "><div class="Module-2 Textarea">
      ${b.title === null ? "" : `<h2>${b.title ?? "PLANTED SHOW"}</h2>`}
      ${(b.text ?? ["\u200bEt plantet dragshow på Store Scene.", "\u200b", "Hvis du ikke ønsker bord, så kigger du bare forbi."]).map((l) => `<p>\n\t${l}\n</p>`).join("\n")}
    </div></div></div></div></div></div>
</div></div>`;
const page = (blocks: B[]) =>
  `<!doctype html><html><body><div id="site-container-44" class="Container ModuleElement ContentField Main con-55 "><div class="row"><div class="column step-4-12">${blocks.map(block).join("")}</div></div></div>
  <div id="site-container-413" class="Container ModuleElement ContentField con-41 ">${block({ id: 105804, when: [], title: "Vi søger nye kollegaer" })}</div></body></html>`;
const PERIOD = { from: "2030-12-20", to: "2031-01-10" };
const LOTTERY = ["alle dage", "20.–24.", "december \u200b", "alle dage kl. 19 undtagen 24. december kl. 23\u200b"];

describe("event list", () => {
  test("reads a block into a row with one load of the calendar page", async () => {
    const { out, calls } = await run(page([{}]), PERIOD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([["GET", "https://www.centralhjornet.dk/kalender.aspx"]]);
    expect(out).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(out.events).toEqual([
      {
        id: "9001-2030-12-22-2000",
        title: "PLANTED SHOW",
        date: "2030-12-22",
        time: "20:00",
        endTime: null,
        venue: "Centralhjørnet",
        address: "Kattesundet 18, 1458 København K",
        area: "cph",
        priceDKK: null,
        free: null,
        priceText: null,
        soldOut: null,
        cancelled: false,
        url: "https://www.centralhjornet.dk/kalender.aspx",
        ticketUrl: null,
        description: "Et plantet dragshow på Store Scene. Hvis du ikke ønsker bord, så kigger du bare forbi.",
      },
    ]);
  });

  test("a range block is a showing a day, at its own hour on the day it names", async () => {
    const { out } = await run(page([{ id: 7, when: LOTTERY, title: "PLANTED PAKKEKALENDER" }]), PERIOD);
    expect(out.events.map((e: any) => [e.id, e.date, e.time])).toEqual([
      ["7-2030-12-20-1900", "2030-12-20", "19:00"],
      ["7-2030-12-21-1900", "2030-12-21", "19:00"],
      ["7-2030-12-22-1900", "2030-12-22", "19:00"],
      ["7-2030-12-23-1900", "2030-12-23", "19:00"],
      ["7-2030-12-24-2300", "2030-12-24", "23:00"],
    ]);
    expect(out).toMatchObject({ complete: true, unreadable: 0 });
  });

  test("two showings on one day are two rows, soonest first; only the period's, the year rolling over into January", async () => {
    const blocks = [
      { id: 1, when: ["mandag", "23/12", "kl. 20:00"] },
      { id: 2, when: ["mandag", "23/12", "kl. 16:00"] },
      { id: 3, when: ["fredag", "13/12", "kl. 20:00"] }, // over, still on the page
      { id: 4, when: ["søndag", "5/1", "kl. 12–16"] },
      { id: 5, when: ["lørdag", "11/1-31", "kl. 12:00"] }, // after the period
    ];
    const { out } = await run(page(blocks), PERIOD);
    expect(out.events.map((e: any) => [e.id, e.time, e.endTime])).toEqual([
      ["2-2030-12-23-1600", "16:00", null],
      ["1-2030-12-23-2000", "20:00", null],
      ["4-2031-01-05-1200", "12:00", "16:00"],
    ]);
  });

  test("a sold-out lunch with its price; a cancelled show only with --include-cancelled", async () => {
    const body = page([
      { id: 1, title: "PLANTED FROKOST – UDSOLGT", text: ["Bestilling sker i baren. Tilmelding er bindende.", "kr. 595,- pr. person inkluderer mad og vin."] },
      { id: 2, title: "AFLYST: PLANTED SHOW", when: ["mandag", "23/12", "kl. 20:00"] },
    ]);
    const { out } = await run(body, PERIOD);
    expect(out.events).toHaveLength(1);
    expect(out.events[0]).toMatchObject({ title: "PLANTED FROKOST", soldOut: true, cancelled: false, priceDKK: 595, free: false, priceText: "kr. 595,- pr. person inkluderer mad og vin." });
    expect((await run(body, { ...PERIOD, includeCancelled: true })).out.events[1]).toMatchObject({ title: "PLANTED SHOW", cancelled: true, soldOut: null });
  });

  test("--query searches the title and the text", async () => {
    const body = page([{ id: 1, title: "A", text: ["Revyviser og Bakkesange"] }, { id: 2, title: "B" }]);
    expect((await run(body, { ...PERIOD, query: "bakkesange REVYVISER" })).out.events.map((e: any) => e.title)).toEqual(["A"]);
  });

  test("not complete: a block that cannot be read, the limit, and a period with today in it", async () => {
    const unreadable = async (b: B) => (await run(page([{}, { id: 2, ...b }]), PERIOD)).out;
    // no readable date: it could be any day
    expect(await unreadable({ when: ["snart", "", "kl. 20:00"] })).toMatchObject({ total: 1, unreadable: 1, complete: false });
    // a weekday that is not the date's is not guessed at
    expect(await unreadable({ when: ["tirsdag", "23/12", "kl. 20:00"] })).toMatchObject({ total: 1, unreadable: 1, complete: false });
    // hours that do not read, a heading that is gone, a range whose rule does not read: their days are known
    expect(await unreadable({ when: ["mandag", "23/12", "kl. sent"] })).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect(await unreadable({ when: ["mandag", "23/12", "kl. 20:00"], title: null })).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect(await unreadable({ when: [...LOTTERY.slice(0, 3), "alle dage kl. 19 undtagen juleaften"] })).toMatchObject({ total: 1, unreadable: 1, complete: false });
    // a line under the date column's own that would change the rows: another exception, another time, a status word
    expect(await unreadable({ when: [...LOTTERY.slice(0, 4), "og 23. december kl. 22"] })).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect(await unreadable({ when: ["mandag", "23/12", "kl. 20:00", "kl. 22:00"] })).toMatchObject({ total: 1, unreadable: 1, complete: false });
    expect(await unreadable({ when: ["mandag", "23/12", "kl. 20:00", "AFLYST!"] })).toMatchObject({ total: 1, unreadable: 1, complete: false });
    // the booking note there is not
    expect(await unreadable({ when: ["mandag", "23/12", "kl. 20:00", "der kan reserveres bord kl. 18:00 på mail@centralhjornet.dk"] })).toMatchObject({ total: 2, unreadable: 0, complete: true });
    // ... and outside the period they say nothing about it
    expect(await unreadable({ when: ["fredag", "13/12", "kl. sent"] })).toMatchObject({ total: 1, unreadable: 0, complete: true });
    expect((await run(page([{}, { id: 2 }]), { ...PERIOD, limit: 1 })).out).toMatchObject({ total: 2, complete: false });
    expect((await run(page([{ when: ["onsdag", "11/12", "kl. 20:00"] }]), { from: "2030-12-10", to: "2030-12-31" })).out).toMatchObject({ total: 1, complete: false });
  });

  test("an empty calendar is an empty list; another answer, a page without the calendar, or blocks none of which read, is Drift", async () => {
    expect((await run(page([]), PERIOD)).out).toMatchObject({ events: [], complete: true });
    expect((await failure(run(JSON.stringify({ blocks: [] }), PERIOD, "application/json"))).kind).toBe("drift");
    expect((await failure(run("<!doctype html><html><body><p>Ny side</p></body></html>", PERIOD))).kind).toBe("drift");
    expect((await failure(run(page([{ when: ["22. december", "kl. 20"] }]), PERIOD))).kind).toBe("drift");
  });

  test("bad input fails before any request", async () => {
    expect((eventList.args as any).safeParse({ from: "2030-02-30" }).success).toBe(false);
    expect((eventList.args as any).safeParse({ limit: 0 }).success).toBe(false);
    expect((await failure(run(page([]), { from: "2030-12-21", to: "2030-12-20" }))).kind).toBe("input");
  });
});

describe("helpers", () => {
  test("a date without a year is the one nearest today, and must fall on its weekday", () => {
    expect(dateOf("søndag", "13/12", "2026-12-20")).toBe("2026-12-13");
    expect(dateOf("torsdag", "7/1", "2026-12-20")).toBe("2027-01-07");
    expect(dateOf("søndag", "10/1-27", "2026-12-20")).toBe("2027-01-10");
    expect(dateOf("lørdag", "10/1-27", "2026-12-20")).toBe(null);
    expect(dateOf("torsdag", "31/2", "2026-12-20")).toBe(null);
    expect(dateOf("alle dage", "13/12", "2026-12-20")).toBe(null);
    expect(yearOf(20, 6, "2026-12-20")).toBe("2027-06-20");
    // 2031-12-23 is a Tuesday, but a year away
    expect(dateOf("tirsdag", "23/12", "2030-12-10")).toBe(null);
  });

  test("hours, prices, text and status words", () => {
    expect(hoursOf("kl. 20:00")).toEqual({ time: "20:00", endTime: null });
    expect(hoursOf("kl. 12–16")).toEqual({ time: "12:00", endTime: "16:00" });
    expect(hoursOf("kl 19")).toEqual({ time: "19:00", endTime: null });
    expect(hoursOf("kl. 25")).toBe(null);
    expect(hoursOf("december")).toBe(null);
    expect(priceOf(["Gratis entré"])).toEqual({ priceDKK: 0, free: true, priceText: "Gratis entré" });
    expect(priceOf(["Gratis for medlemmer"])).toEqual({ priceDKK: null, free: null, priceText: null });
    expect(priceOf(["Billetter 150 kr. i baren."])).toMatchObject({ priceDKK: 150, free: false });
    expect(priceOf(["Det sker ved 19-tiden alle dage."])).toEqual({ priceDKK: null, free: null, priceText: null });
    expect(plain("\u200b\u200b søndag\n ")).toBe("søndag");
    expect(plain("\u200b")).toBe(null);
    expect(statusOf("JULEFROKOST – UDSOLGT")).toEqual({ title: "JULEFROKOST", soldOut: true, cancelled: false });
    expect(statusOf("Udsolgte drømme")).toEqual({ title: "Udsolgte drømme", soldOut: null, cancelled: false });
  });
});
