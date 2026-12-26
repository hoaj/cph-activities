import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import eventList from "../src/commands/event-list";
import { addDays, cardDay, copenhagenOf, endOf, idOf, isIn, meetingPoint, minutesOf, placeOf, slugOf, toRow, type Card, type Page } from "../src/lib/activities";
import { Client } from "../src/runtime/call";
import { Failure } from "../src/runtime/envelope";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome, type Recorded } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
/** A card's day as the site writes it: "Sat 19 Dec · 10:00". */
const shown = (date: string, time = "10:00") => {
  const d = new Date(`${date}T12:00:00Z`);
  const wd = d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
  const md = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${wd} ${md} · ${time}`;
};

type CardSpec = { slug: string; title?: string; day: string; place?: string; organiser?: string };
const card = ({ slug, title = "Social Run", day, place = "Copenhagen", organiser = "Test Runners" }: CardSpec) =>
  `<a class="card explore-card" href="/activities/${slug}"><div class="explore-card-inner"><div class="explore-card-top"><div class="explore-card-pills"><span class="pill pill--lime">Running</span><span class="pill pill--outline">Social</span></div></div>` +
  `<h3 class="h4">${title}</h3><div class="explore-meta body-sm t-secondary"><div><svg></svg><span>${day}</span></div><div><svg></svg><span>${place}</span></div><div><span>5 km · 30 min · 6 min/km</span></div></div>` +
  `<div class="explore-card-foot"><span class="body-sm">${organiser}</span><span class="extra body-sm">50 max</span></div></div></a>`;
const listing = (cards: string[], count = cards.length) =>
  `<!doctype html><html><head><script type="application/ld+json">{"@type":"WebPage","name":"Activities"}</script></head><body><main id="main-content"><div class="container"><div class="page-header"><h1>Activities</h1><p>${count} upcoming activities available</p></div><section><div class="three-cols">${cards.join("")}</div></section></div></main></body></html>`;
const event = (o: Record<string, unknown> = {}) => ({
  "@context": "https://schema.org",
  "@type": "SportsEvent",
  name: "Social Run",
  startDate: "2030-06-01T08:00:00+00:00",
  eventStatus: "https://schema.org/EventScheduled",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "DKK", availability: "https://schema.org/InStock" },
  description: "Join us for a social 5K.\n\n📍 Mokkariet, Jagtvej 72\n⏰ 10:00",
  organizer: { "@type": "SportsOrganization", name: "Test Runners", url: "https://explore.cykom.com/communities/1" },
  location: { "@type": "Place", name: "Copenhagen", address: { "@type": "PostalAddress", addressLocality: "Copenhagen" } },
  maximumAttendeeCapacity: 50,
  duration: "PT30M",
  sport: "running",
  ...o,
});
const activityPage = (ev: Record<string, unknown>) =>
  `<!doctype html><html><head><script type="application/ld+json">{"@type":"WebPage","description":"In Copenhagen"}</script><script type="application/ld+json">${JSON.stringify(ev)}</script><script type="application/ld+json">{"@type":"BreadcrumbList"}</script></head><body><main id="main-content"><h1>${ev.name}</h1></main></body></html>`;
const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } });

/** An instant at `time` Copenhagen time on `date` (winter or summer). */
const instant = (date: string, time: string) => {
  for (const offset of ["+01:00", "+02:00"]) {
    const iso = new Date(`${date}T${time}:00${offset}`).toISOString();
    if (copenhagenOf(iso)?.time === time) return iso;
  }
  throw new Error("no such instant");
};

const run = async (handler: (req: Recorded) => Response, args: Record<string, unknown>) => {
  const f = fakeFetch(handler);
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  const out = (await eventList.run((eventList.args as any).parse(args), { call: (op: any, vars: any) => c.call(op, vars), session: { ids: {} }, note: () => {} } as any)) as any;
  return { out, paths: f.calls.map((r) => new URL(r.url).pathname) };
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
/** The site: the listing, and each activity's page from `pages` by slug. */
const siteOf = (cards: string[], pages: Record<string, Response | (() => Response)>, count?: number) => (r: Recorded) => {
  const path = new URL(r.url).pathname;
  if (path === "/activities") return html(listing(cards, count));
  const p = pages[path.replace("/activities/", "")];
  return p ? (typeof p === "function" ? p() : p.clone()) : html("not found", 404);
};

describe("parsing", () => {
  test("slug and id: only an activity's own link; the number stays when the title changes", () => {
    expect(slugOf("/activities/mokkarunners-sunday-run-coffee-3237")).toBe("mokkarunners-sunday-run-coffee-3237");
    expect(slugOf("https://explore.cykom.com/activities/tck-copenhagen-run-3193")).toBe("tck-copenhagen-run-3193");
    expect(slugOf("/activities/location/copenhagen")).toBeNull();
    expect(slugOf("/activities/location")).toBeNull();
    expect(slugOf("/communities/106")).toBeNull();
    expect(slugOf(null)).toBeNull();
    expect(idOf("tck-copenhagen-run-3193")).toBe("3193");
    expect(idOf("no-number")).toBe("no-number");
  });
  test("a card's day: today, tomorrow, or a day and month whose weekday picks the year", () => {
    expect(cardDay("Today at 19:00", "2030-12-30")).toBe("2030-12-30");
    expect(cardDay("Tomorrow at 07:00", "2030-12-31")).toBe("2031-01-01");
    expect(cardDay("Sat 21 Dec · 10:00", "2030-12-16")).toBe("2030-12-21");
    // after New Year the card has no year: Wed 13 Jan is 2027's from late 2026
    expect(cardDay("Wed 13 Jan · 19:00", "2026-12-16")).toBe("2027-01-13");
    // a weekday that fits neither year is no day
    expect(cardDay("Mon 21 Dec · 10:00", "2030-12-16")).toBeNull();
    expect(cardDay("Ongoing", "2030-12-16")).toBeNull();
    expect(cardDay(null, "2030-12-16")).toBeNull();
  });
  test("Copenhagen: the city in either language, a postcode with it, Frederiksberg and the districts; not the suburbs", () => {
    for (const p of ["Copenhagen", "København", "2150 København", "1653 København", "Frederiksberg", "Vesterbro/Kongens Enghave", "Nørrebro", "Amager Vest", "Amager", "Islands Brygge", "Ørestaden", "Refshaleøen", "Nordvest", "Sundby", "Kbh", "2200 N", "2500 Valby"]) expect(isIn("kbh", p)).toBe(true);
    for (const p of ["Lyngby", "Gentofte Municipality", "Hadsund", "Oslo", "Kastrup", "Amagerbrogade", "2801 Alaskan Wy", "3300 Rickenbacker Cswy", "2800 Kongens Lyngby", null]) expect(isIn("kbh", p)).toBe(false);
  });
  test("a card's place is the line after its day that is no distance or pace; null when there is none", () => {
    expect(placeOf(["Sat 19 Dec · 10:00", "Copenhagen", "5 km · 30 min · 6 min/km"])).toBe("Copenhagen");
    expect(placeOf(["Sat 19 Dec · 10:00", "5 km · 30 min · 6 min/km"])).toBeNull();
    expect(placeOf(["Sat 19 Dec · 10:00"])).toBeNull();
  });
  test("meeting point: a pin line's name and address; an address alone; a name alone; nothing else is guessed", () => {
    expect(meetingPoint("Run!\n\n📍 Mokkariet, Jagtvej 72\n⏰ 10:00")).toEqual({ venue: "Mokkariet", address: "Jagtvej 72" });
    expect(meetingPoint("📍 Steam, Gråbrødretorv 9, Copenhagen")).toEqual({ venue: "Steam", address: "Gråbrødretorv 9, Copenhagen" });
    expect(meetingPoint("📍 Dag Hammarskjölds Allé 31, 2100 Østerbro")).toEqual({ venue: null, address: "Dag Hammarskjölds Allé 31, 2100 Østerbro" });
    expect(meetingPoint("📍 Start: Dronning Louises Bro.")).toEqual({ venue: "Dronning Louises Bro", address: null });
    expect(meetingPoint("Praktisk:\nMødested: Analog Sauna, Færgehavnsvej 35")).toEqual({ venue: "Analog Sauna", address: "Færgehavnsvej 35" });
    expect(meetingPoint("📍 TBA")).toBeNull();
    expect(meetingPoint("📍 , Jagtvej 72")).toEqual({ venue: null, address: "Jagtvej 72" });
    expect(meetingPoint("Join us every Thursday. We meet at Café Segalls and head out for a 6 km run.")).toEqual({ venue: "Café Segalls", address: null });
    expect(meetingPoint("Join us at Mokkariet for a social 5K through Nørrebro")).toEqual({ venue: "Mokkariet", address: null });
    expect(meetingPoint("Vi mødes foran Mad & Kaffe kl. 7")).toEqual({ venue: "Mad & Kaffe", address: null });
    expect(meetingPoint("📍 Mokkariet, Jagtvej 72\nWe meet at Café Segalls")).toEqual({ venue: "Mokkariet", address: "Jagtvej 72" });
    for (const vague of ["We'll meet at 8:00 at the lakes", "meet at the café", "Join us at Copenhagen's lakes", "We meet at Copenhagen"]) expect([vague, meetingPoint(vague)]).toEqual([vague, null]);
    expect(meetingPoint(null)).toBeNull();
  });
  test("times: UTC start read in Copenhagen time, winter and summer; the end from the duration on the same day", () => {
    expect(copenhagenOf("2026-12-17T06:00:00+00:00")).toEqual({ date: "2026-12-17", time: "07:00" });
    expect(copenhagenOf("2027-06-30T22:30:00+00:00")).toEqual({ date: "2027-07-01", time: "00:30" });
    expect(copenhagenOf("soon")).toBeNull();
    expect(minutesOf("PT2H20M")).toBe(140);
    expect(minutesOf("PT35M")).toBe(35);
    expect(minutesOf("PT")).toBeNull();
    expect(minutesOf(null)).toBeNull();
    expect(endOf("07:00", 35)).toBe("07:35");
    expect(endOf("23:00", 120)).toBeNull();
    expect(endOf(null, 30)).toBeNull();
  });
  test("a row: free, capacity, organiser, meeting point; without a pin line the organiser is the venue", () => {
    const c: Card = { href: "/activities/social-run-12", title: "Social Run", meta: ["Sat 1 Jun · 10:00", "Copenhagen"], pills: ["Running", "Social"], organiser: "Card Org" };
    expect(toRow("social-run-12", event() as Page, c, "kbh")).toEqual({
      id: "12",
      title: "Social Run",
      date: "2030-06-01",
      time: "10:00",
      endTime: "10:30",
      venue: "Mokkariet",
      address: "Jagtvej 72",
      area: "kbh",
      place: "Copenhagen",
      organiser: "Test Runners",
      categories: ["Running", "Social"],
      sport: "running",
      free: true,
      priceDKK: 0,
      capacity: 50,
      status: "EventScheduled",
      soldOut: false,
      cancelled: false,
      url: "https://explore.cykom.com/activities/social-run-12",
      ticketUrl: null,
      description: "Join us for a social 5K.\n\n📍 Mokkariet, Jagtvej 72\n⏰ 10:00",
    });
    const bare = toRow("x-1", event({ description: "Weekly run.", organizer: undefined, maximumAttendeeCapacity: undefined, offers: { availability: "https://schema.org/SoldOut" }, eventStatus: "https://schema.org/EventCancelled" }) as Page, c, "kbh")!;
    expect(toRow("x-1", event({ maximumAttendeeCapacity: 0 }) as Page, c, "kbh")!.capacity).toBeNull();
    expect(toRow("x-1", event({ maximumAttendeeCapacity: 12.5 }) as Page, c, "kbh")!.capacity).toBeNull();
    expect(bare).toMatchObject({ venue: "Card Org", address: null, organiser: "Card Org", capacity: null, soldOut: true, cancelled: true, free: true, priceDKK: null });
  });
});

describe("event list", () => {
  const day = addDays(today, 5);
  const cards = [
    card({ slug: "near-run-1", title: "Near Run", day: shown(day) }),
    card({ slug: "late-run-2", title: "Late Run", day: shown(addDays(today, 9)) }),
    card({ slug: "lyngby-run-3", title: "Lyngby Run", day: shown(day), place: "Lyngby" }),
    card({ slug: "nordhavn-sauna-4", title: "Run & Sauna", day: shown(day, "19:00"), place: "2150 København" }),
  ];
  const pages = {
    "near-run-1": html(activityPage(event({ name: "Near Run", startDate: instant(day, "10:00") }))),
    "late-run-2": html(activityPage(event({ name: "Late Run", startDate: instant(addDays(today, 9), "10:00") }))),
    "lyngby-run-3": html(activityPage(event({ name: "Lyngby Run", startDate: instant(day, "10:00") }))),
    "nordhavn-sauna-4": html(activityPage(event({ "@type": "Event", name: "Run & Sauna", sport: "other", startDate: instant(day, "19:00"), description: "📍 Analog Sauna, Færgehavnsvej 35, 2150 Nordhavn" }))),
  };

  test("reads the list once and only the pages of Copenhagen activities near the day; complete for a later day", async () => {
    const { out, paths } = await run(siteOf(cards, pages), { from: day });
    expect(paths).toEqual(["/activities", "/activities/near-run-1", "/activities/nordhavn-sauna-4"]);
    expect(out.complete).toBe(true);
    expect(out.unreadable).toBe(0);
    expect(out.events.map((e: any) => [e.id, e.title, e.date, e.time, e.venue, e.address])).toEqual([
      ["1", "Near Run", day, "10:00", "Mokkariet", "Jagtvej 72"],
      ["4", "Run & Sauna", day, "19:00", "Analog Sauna", "Færgehavnsvej 35, 2150 Nordhavn"],
    ]);
    expect(eventList.output!.safeParse(out).success).toBe(true);
  });

  test("--city: another city's activities alone, by town or postcode; no other page is read", async () => {
    const more = [...cards, card({ slug: "harbour-run-8", title: "Harbour Run", day: shown(day), place: "Svendborg" }), card({ slug: "island-run-9", day: shown(day), place: "5700 Sv" }), card({ slug: "odense-run-10", day: shown(day), place: "5000 Odense" })];
    const page = (name: string) => html(activityPage(event({ name, startDate: instant(day, "10:00") })));
    const { out, paths } = await run(siteOf(more, { "harbour-run-8": page("Harbour Run"), "island-run-9": page("Island Run") }), { from: day, city: "svendborg" });
    expect(paths).toEqual(["/activities", "/activities/harbour-run-8", "/activities/island-run-9"]);
    expect(out.events.map((e: any) => [e.title, e.area])).toEqual([["Harbour Run", "svendborg"], ["Island Run", "svendborg"]]);
  });

  test("a card day off by one still reads the page, and the page's own start decides the day", async () => {
    const moved = { ...pages, "near-run-1": html(activityPage(event({ name: "Near Run", startDate: instant(addDays(day, 1), "00:30") }))) };
    const { out } = await run(siteOf(cards, moved), { from: day });
    expect(out.events.map((e: any) => e.title)).toEqual(["Run & Sauna"]);
  });

  test("a card whose day cannot be read is read from its page", async () => {
    const odd = [card({ slug: "odd-run-5", title: "Odd Run", day: "Ongoing" })];
    const { out, paths } = await run(siteOf(odd, { "odd-run-5": html(activityPage(event({ name: "Odd Run", startDate: instant(day, "08:00") }))) }), { from: day });
    expect(paths).toEqual(["/activities", "/activities/odd-run-5"]);
    expect(out.events.map((e: any) => e.title)).toEqual(["Odd Run"]);
  });

  test("a card with no place line is read, and kept when its page's place is in Copenhagen", async () => {
    const bare = (slug: string, title: string) =>
      card({ slug, title, day: shown(day) }).replace(/<div><svg><\/svg><span>Copenhagen<\/span><\/div>/, "");
    const noPlace = [bare("here-6", "Here Run"), bare("there-7", "There Run")];
    const morePages = {
      "here-6": html(activityPage(event({ name: "Here Run", startDate: instant(day, "08:00") }))),
      "there-7": html(activityPage(event({ name: "There Run", startDate: instant(day, "09:00"), location: { name: "Oslo", address: { addressLocality: "Oslo" } } }))),
    };
    const { out, paths } = await run(siteOf(noPlace, morePages), { from: day });
    expect(paths).toEqual(["/activities", "/activities/here-6", "/activities/there-7"]);
    expect(out.events.map((e: any) => e.title)).toEqual(["Here Run"]);
    expect(out.complete).toBe(true);
  });

  test("a card with no place whose page names none known is unreadable: not complete", async () => {
    const odd = [card({ slug: "odd-8", day: shown(day) }).replace(/<div><svg><\/svg><span>Copenhagen<\/span><\/div>/, "")];
    const { out } = await run(siteOf(odd, { "odd-8": html(activityPage(event({ startDate: instant(day, "08:00"), location: null }))) }), { from: day });
    expect(out.events).toEqual([]);
    expect(out.unreadable).toBe(1);
    expect(out.complete).toBe(false);
  });

  test("a period with today in it is not complete: started activities leave the list", async () => {
    const { out } = await run(siteOf(cards, pages), { from: today, to: addDays(today, 13) });
    expect(out.events.map((e: any) => e.title)).toEqual(["Near Run", "Run & Sauna", "Late Run"]);
    expect(out.complete).toBe(false);
  });

  test("not complete when the header counts more activities than the cards show", async () => {
    const { out } = await run(siteOf(cards, pages, cards.length + 1), { from: day });
    expect(out.complete).toBe(false);
  });

  test("not complete when a page cannot be read; the site not answering stops the reading", async () => {
    const down = { ...pages, "near-run-1": () => html("busy", 503) };
    const { out, paths } = await run(siteOf(cards, down), { from: day });
    expect(out.complete).toBe(false);
    // the runtime tries the page again, then the run sends nothing more
    expect(paths.filter((p) => p !== "/activities/near-run-1")).toEqual(["/activities"]);
  });

  test("not complete with more rows than --limit", async () => {
    const { out } = await run(siteOf(cards, pages), { from: day, limit: 1 });
    expect(out.events).toHaveLength(1);
    expect(out.total).toBe(2);
    expect(out.complete).toBe(false);
  });

  test("cancelled activities only with --include-cancelled", async () => {
    const cancelled = { ...pages, "near-run-1": html(activityPage(event({ name: "Near Run", startDate: instant(day, "10:00"), eventStatus: "https://schema.org/EventCancelled" }))) };
    expect((await run(siteOf(cards, cancelled), { from: day })).out.events.map((e: any) => e.title)).toEqual(["Run & Sauna"]);
    const all = (await run(siteOf(cards, cancelled), { from: day, includeCancelled: true })).out.events;
    expect(all.map((e: any) => [e.title, e.cancelled])).toEqual([["Near Run", true], ["Run & Sauna", false]]);
  });

  test("a header that counts activities with no card found is Drift", async () => {
    const e = await failure(run(siteOf([], {}, 12), { from: day }));
    expect(e.kind).toBe("drift");
  });

  test("pages that all lack their Event are Drift", async () => {
    const broken = Object.fromEntries(Object.keys(pages).map((k) => [k, html("<html><body><main id='main-content'></main></body></html>")]));
    const e = await failure(run(siteOf(cards, broken), { from: day }));
    expect(e.kind).toBe("drift");
  });

  test("--to before --from is an input error", async () => {
    const e = await failure(run(siteOf(cards, pages), { from: day, to: addDays(day, -1) }));
    expect(e.kind).toBe("input");
  });
});
