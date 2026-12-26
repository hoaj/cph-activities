import { describe, expect, test } from "bun:test";
import KBH from "../cities/kbh";
import type { Day, Event } from "../src/api";
import { createApp } from "../src/app";
import { asset } from "../src/assets";
import { CATEGORIES, createPages, createShared, eventHtml, eventPagePath, isoCopenhagen, landingDays, landingHtml, llmsTxt, robotsTxt, sitemapXml, sharedHtml, sharedPlaceHtml, withLang } from "../src/seo";
import { filled } from "../src/site";
import { da } from "../web/i18n";

const ORIGIN = "https://kbh.hvaskerder.dk";
const event = (over: Partial<Event>): Event => ({
  id: "kulturkbh:1@2026-12-11T19:00", title: "Julekoncert", start: "2026-12-11T19:00", end: "2026-12-11T21:00", placeId: "p1",
  price: { kind: "known", min: 150, max: 250, text: "150-250 kr." }, soldOut: false, description: "Kor og orgel.", home: "https://example.dk/jul", links: [],
  analysis: { category: "koncert", subcategory: null, forKids: false, minAge: null, maxAge: null, adultsOnly: false, free: false, lowestPrice: null },
  ...over,
});

const day: Day = {
  day: "2026-12-11",
  collectedAt: [],
  places: [
    { id: "p1", name: "Vor Frue Kirke", address: "Nørregade 8", point: { lat: 55.679, lng: 12.573 }, area: null },
    { id: "p2", name: "Hovedbiblioteket", address: null, point: null, area: null },
  ],
  events: [
    event({}),
    event({ id: "b@2026-12-11T10:00", title: "Børneteater </script><b>", start: "2026-12-11T10:00", end: null, placeId: "p2", price: { kind: "free", min: 0, max: 0, text: "Gratis" }, analysis: { category: "scene", subcategory: null, forKids: true, minAge: 3, maxAge: null, adultsOnly: false, free: true, lowestPrice: null } }),
    event({ id: "c@", title: "Udstilling hele dagen", start: null, end: null, placeId: "p2" }),
  ],
};

const ldOf = (html: string) => JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)![1]!);

describe("the days of a page", () => {
  test("today and tomorrow", () => {
    expect(landingDays("i-dag", "2026-12-09")).toEqual(["2026-12-09"]);
    expect(landingDays("i-morgen", "2026-12-09")).toEqual(["2026-12-10"]);
  });
  test("the coming weekend: from a Wednesday, a Saturday and a Sunday", () => {
    expect(landingDays("weekend", "2026-12-09")).toEqual(["2026-12-12", "2026-12-13"]);
    expect(landingDays("weekend", "2026-12-12")).toEqual(["2026-12-12", "2026-12-13"]);
    expect(landingDays("weekend", "2026-12-13")).toEqual(["2026-12-13"]);
  });
  test("free and for children: the next 7 days", () => {
    expect(landingDays("gratis", "2026-12-09")).toHaveLength(7);
    expect(landingDays("for-boern", "2026-12-09").at(-1)).toBe("2026-12-15");
  });
});

test("Copenhagen's time with its offset, winter and summer", () => {
  expect(isoCopenhagen("2026-12-11T19:00")).toBe("2026-12-11T19:00:00+01:00");
  expect(isoCopenhagen("2026-07-01T09:30")).toBe("2026-07-01T09:30:00+02:00");
});

describe("a page", () => {
  const html = landingHtml(KBH, "i-dag", [day], "da");

  test("canonical to itself, with the pair named by hreflang", () => {
    expect(html).toContain('<html lang="da">');
    expect(html).toContain('<link rel="canonical" href="https://kbh.hvaskerder.dk/i-dag">');
    expect(html).toContain('<link rel="alternate" hreflang="en" href="https://kbh.hvaskerder.dk/i-dag?lang=en">');
    expect(html).toContain('<link rel="alternate" hreflang="x-default" href="https://kbh.hvaskerder.dk/i-dag">');
    expect(html).toContain("<h1>Hvad sker der i København i dag</h1>");
  });

  test("by start, what has no time last", () => {
    expect([...html.matchAll(/<time[^>]*>([^<]*)<\/time>/g)].map((m) => m[1])).toEqual(["10:00", "19:00–21:00", "Hele dagen"]);
  });

  test("each event links to its own page; a source's text is escaped", () => {
    expect(html).toContain(`href="${eventPagePath(day.events[0]!)}"`);
    expect(html).toContain("Børneteater &lt;/script&gt;&lt;b&gt;");
    expect(html).not.toContain("<b>");
    // in the JSON-LD block every "<" is written \u003c, so a title cannot end or upset it
    expect(html).toContain("Børneteater \\u003c/script>\\u003cb>");
  });

  test("schema.org Event for each event with a start and a place, and the questions as FAQPage", () => {
    const graph = ldOf(html)["@graph"];
    const list = graph.find((g: { "@type": string }) => g["@type"] === "ItemList");
    expect(list.itemListElement.map((i: { item: { name: string } }) => i.item.name)).toEqual(["Børneteater </script><b>", "Julekoncert"]);
    const concert = list.itemListElement[1].item;
    expect(concert.startDate).toBe("2026-12-11T19:00:00+01:00");
    expect(concert.location.address.streetAddress).toBe("Nørregade 8");
    expect(concert.location.geo).toEqual({ "@type": "GeoCoordinates", latitude: 55.679, longitude: 12.573 });
    expect(concert.offers).toMatchObject({ price: 150, priceCurrency: "DKK", availability: "https://schema.org/InStock" });
    expect(list.itemListElement[0].item.isAccessibleForFree).toBe(true);
    const faq = graph.find((g: { "@type": string }) => g["@type"] === "FAQPage");
    expect(faq.mainEntity.map((q: { name: string }) => q.name)).toEqual([
      "Hvad sker der i København i dag?", "Er der gratis arrangementer i København i dag?", "Hvad kan man lave med børn i København i dag?",
    ]);
    expect(faq.mainEntity[1].acceptedAnswer.text).toContain("Ja, 1 er gratis.");
  });

  test("the answers name what is still to come", () => {
    const later = ldOf(landingHtml(KBH, "i-dag", [day], "da", "2026-12-11T12:00"))["@graph"][2].mainEntity[0].acceptedAnswer.text;
    expect(later).toContain("Julekoncert");
    expect(later).not.toContain("Børneteater");
  });

  test("a place's name once, when its address begins with it", () => {
    const named = { ...day, places: [{ ...day.places[0]!, name: "Kanalhuset", address: "Kanalhuset, Overgaden Oven Vandet 62A" }, day.places[1]!] };
    expect(landingHtml(KBH, "i-dag", [named], "da")).toContain("<span>Kanalhuset, Overgaden Oven Vandet 62A</span>");
  });

  test("the English page says so in its HTML", () => {
    const en = landingHtml(KBH, "i-dag", [day], "en");
    expect(en).toContain('<html lang="en">');
    expect(en).toContain('<link rel="canonical" href="https://kbh.hvaskerder.dk/i-dag?lang=en">');
    expect(en).toContain("<h1>What&#39;s on in Copenhagen today</h1>");
  });

  test("/gratis lists only what is free", () => {
    const free = landingHtml(KBH, "gratis", [day], "da");
    expect(free).toContain("Børneteater");
    expect(free).not.toContain("Julekoncert");
  });
});

test("English is asked for after what an address already asks for", () => {
  expect(withLang("/i-dag", "en")).toBe("/i-dag?lang=en");
  expect(withLang("/?d=2026-12-11&e=x", "en")).toBe("/?d=2026-12-11&e=x&lang=en");
  expect(withLang("/?d=2026-12-11", "da")).toBe("/?d=2026-12-11");
});

describe("an event's own page", () => {
  const [concert] = day.events as [Event];
  const place = day.places[0]!;
  const again = event({ id: "kulturkbh:2@2026-12-12T15:00", title: "JULEKONCERT", start: "2026-12-12T15:00", end: null });
  const html = eventHtml(KBH, [{ day: "2026-12-11", event: concert, place }, { day: "2026-12-12", event: again, place }], "da", CATEGORIES);

  test("one address for a title at a place, whatever the day; another place's is another", () => {
    expect(eventPagePath(concert)).toMatch(/^\/begivenhed\/julekoncert-[0-9a-f]{8}$/);
    expect(eventPagePath(again)).toBe(eventPagePath(concert));
    expect(eventPagePath({ ...concert, placeId: "p2" })).not.toBe(eventPagePath(concert));
    expect(eventPagePath({ ...concert, title: "Sankt Hans på Ærø, café!" })).toContain("/sankt-hans-paa-aeroe-cafe-");
  });

  test("its title, dates, place and price, the way to the map and to its category", () => {
    expect(html).toContain("<title>Julekoncert, Vor Frue Kirke · hvaskerder</title>");
    expect(html).toContain('content="Fredag 11. december kl. 19:00 · Vor Frue Kirke, Nørregade 8 · 150-250 kr. Kor og orgel."');
    expect(html).toContain(`<link rel="canonical" href="${ORIGIN}${eventPagePath(concert)}">`);
    expect(html).toContain(`href="/?d=2026-12-12&amp;e=${encodeURIComponent(again.id)}"`);
    expect(html).toContain('<a href="/koncerter">Koncerter i København</a>');
    expect(ldOf(html)["@graph"].map((e: { startDate: string }) => e.startDate)).toEqual(["2026-12-11T19:00:00+01:00", "2026-12-12T15:00:00+01:00"]);
  });

  test("in English, with links that work", () => {
    const en = eventHtml(KBH, [{ day: "2026-12-11", event: concert, place }], "en", CATEGORIES);
    expect(en).toContain(`e=${encodeURIComponent(concert.id)}&amp;lang=en"`);
    expect(en).toContain('<a href="/koncerter?lang=en">Concerts in Copenhagen</a>');
  });

  test("a source's text is escaped", () => {
    const bad = eventHtml(KBH, [{ day: "2026-12-11", event: event({ title: "</script><b>", description: "<img src=x>", links: [{ source: "kulturkbh", url: 'https://example.dk/?a="><b>' }] }), place }], "da");
    expect(bad).not.toContain("<b>");
    expect(bad).not.toContain("<img src=x>");
  });
});

describe("a category's page", () => {
  const page = (path: string) => landingHtml(KBH, CATEGORIES.find((c) => c.path === path)!, [day], "da", "2026-12-11T12:00", CATEGORIES);

  test("lists its events alone, and answers for today", () => {
    const html = page("koncerter");
    expect(html).toContain("<h1>Koncerter i København</h1>");
    expect(html).toContain("Julekoncert");
    expect(html).not.toContain("Børneteater");
    expect(html).toContain("<dt>Hvad er der af koncerter i København i dag?</dt><dd>2 i dag. Fx Julekoncert kl. 19:00 på Vor Frue Kirke.</dd>");
    expect(html).not.toContain("noindex");
  });

  test("with nothing on, it is kept out of the search results", () => {
    expect(page("julemarkeder")).toContain('<meta name="robots" content="noindex">');
  });

  test("each is at its own path, of a category and a kind there is", () => {
    expect(new Set(CATEGORIES.map((c) => c.path)).size).toBe(CATEGORIES.length);
    for (const c of CATEGORIES) {
      expect(Object.keys(da.categories)).toContain(c.category);
      if (c.sub) expect(Object.keys(da.subcategories[c.category]!)).toContain(c.sub);
    }
  });
});

test("robots.txt, the sitemap and llms.txt", () => {
  expect(robotsTxt(KBH)).toContain("Sitemap: https://kbh.hvaskerder.dk/sitemap.xml");
  const map = sitemapXml(KBH);
  expect(map.match(/<url>/g)).toHaveLength(11);
  expect(map).toContain("<loc>https://kbh.hvaskerder.dk/weekend?lang=en</loc>");
  expect(llmsTxt(KBH)).toContain("(https://kbh.hvaskerder.dk/gratis)");
});

describe("served", () => {
  const now = () => Date.parse("2026-12-11T12:00:00Z");
  const days = (d: string) => (d === "2026-12-11" ? asset(JSON.stringify(day), "application/json", "no-cache") : null);
  const app = createApp({ log: () => {}, cities: { kbh: { days, pages: createPages(KBH, days, now) } }, now });
  const get = (path: string, method = "GET") => app(new Request(`http://localhost${path}`, { method }));

  test("a page, in each language, with its own Content-Security-Policy", async () => {
    const res = await get("/i-dag");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = await res.text();
    expect(html).toContain("Julekoncert");
    // the theme chosen on the map page is this page's too: its script may run
    expect(res.headers.get("content-security-policy")).toContain(`'sha256-${new Bun.CryptoHasher("sha256").update(html.match(/<script>(.*?)<\/script>/)![1]!).digest("base64")}'`);
    expect(await (await get("/i-dag?lang=en")).text()).toContain('<html lang="en">');
  });

  test("the crawlers' files", async () => {
    expect(await (await get("/robots.txt")).text()).toContain("Sitemap:");
    expect((await get("/sitemap.xml")).headers.get("content-type")).toBe("application/xml; charset=utf-8");
    expect((await get("/llms.txt")).status).toBe(200);
  });

  test("an event's page and a category's; the sitemap and llms.txt name those there are", async () => {
    const own = eventPagePath(day.events[0]!);
    expect((await get(own)).status).toBe(200);
    expect(await (await get("/koncerter")).text()).toContain(`href="${own}"`);
    expect(await (await get("/i-dag")).text()).toContain('href="/koncerter"');
    const map = await (await get("/sitemap.xml")).text();
    expect(map).toContain(`<loc>${ORIGIN}${own}</loc>`);
    expect(map).toContain(`<loc>${ORIGIN}/koncerter</loc>`);
    expect(map).not.toContain("julemarkeder");
    expect(await (await get("/llms.txt")).text()).toContain(`${ORIGIN}/koncerter`);
  });

  test("an event that is over is a 404 that shows the way on", async () => {
    const res = await get("/begivenhed/sommerfest-12345678");
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain("Begivenheden er slut");
    expect(html).toContain('href="/i-dag"');
    const again = await app(new Request("http://localhost/begivenhed/sommerfest-12345678", { headers: { "if-none-match": asset(html, "", "").etag } }));
    expect(again.status).toBe(404);
    expect(await again.text()).toBe(html);
  });

  test("an event's address under its place's other id is the event's page", async () => {
    const res = await get("/begivenhed/julekoncert-12345678");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(`<link rel="canonical" href="${ORIGIN}${eventPagePath(day.events[0]!)}">`);
  });

  test("an event without a time has all its dates, though its id is the same on each", () => {
    const market = event({ id: "visitorservice:77@", title: "Marked", start: null, end: null });
    const three = (d: string) => (["2026-12-11", "2026-12-12", "2026-12-13"].includes(d) ? asset(JSON.stringify({ ...day, day: d, events: [market] }), "application/json", "no-cache") : null);
    const html = new TextDecoder().decode(createPages(KBH, three, now)(eventPagePath(market), "da")!.page.body);
    expect(html.match(/<time>Hele dagen<\/time>/g)).toHaveLength(3);
  });

  test("only GET and HEAD; without the days, no pages", async () => {
    expect((await get("/i-dag", "POST")).status).toBe(405);
    expect((await get("/i-dag", "HEAD")).status).toBe(200);
    const bare = createApp({ log: () => {}, cities: { kbh: { pages: createPages(KBH, undefined, now) } }, now });
    expect((await bare(new Request("http://localhost/i-dag"))).status).toBe(404);
    expect((await bare(new Request("http://localhost/robots.txt"))).status).toBe(200);
  });
});

/** Copenhagen's front page, as it is served. */
const front = async (): Promise<string> => filled(await Bun.file(new URL("../web/index.html", import.meta.url)).text(), KBH, "{}");

test("the front page says what it is, names the site and links to the landings by its flags, without a script", async () => {
  const html = await front();
  expect(ldOf(html)).toMatchObject({ "@type": "WebSite", name: "hvaskerder", url: `${ORIGIN}/`, description: da.description(KBH.words.da) });
  expect(html).toContain(`<meta name="description" content="${da.description(KBH.words.da)}">`);
  // «Gratis» and «For børn» are links to their pages, and those link to all the others
  expect(html).toMatch(/<a href="\/gratis" id="f-free"[^>]*>/);
  expect(html).toMatch(/<a href="\/for-boern" id="f-kids"[^>]*>/);
  // some readers skip what is hidden
  expect(html).toMatch(/<div id="scroll"(?![^>]* hidden)[^>]*>/);
});

describe("a shared event's address", () => {
  const head = (html: string, re: RegExp) => re.exec(html)?.[1];

  test("has the event's title, its day, time and place in the head, for a link's preview", async () => {
    const html = sharedHtml(KBH, await front(), day, "kulturkbh:1@2026-12-11T19:00")!;
    expect(head(html, /<title>([^<]*)<\/title>/)).toBe("Julekoncert · kbh, hva&#39; sker der");
    expect(head(html, /<meta property="og:title" content="([^"]*)"/)).toBe("Julekoncert");
    const told = "Fredag 11. december kl. 19:00 · Vor Frue Kirke";
    expect(head(html, /<meta property="og:description" content="([^"]*)"/)).toBe(told);
    expect(head(html, /<meta name="description" content="([^"]*)"/)).toBe(told);
    expect(head(html, /<meta property="og:url" content="([^"]*)"/)).toBe(`${ORIGIN}/?d=2026-12-11&amp;e=kulturkbh%3A1%402026-12-11T19%3A00`);
    expect(head(html, /<link rel="canonical" href="([^"]*)"/)).toBe(ORIGIN + eventPagePath(day.events[0]!));
  });

  test("escapes what a source wrote, and is none for an event that is not there", async () => {
    const html = sharedHtml(KBH, await front(), day, "b@2026-12-11T10:00")!;
    expect(html).toContain('<meta property="og:title" content="Børneteater &lt;/script&gt;&lt;b&gt;">');
    expect(html).not.toContain("</script><b>");
    expect(sharedHtml(KBH, await front(), day, "gone")).toBeNull();
  });

  test("served: the page with the event, else the page as it is", async () => {
    const page = asset(await front(), "text/html; charset=utf-8", "no-cache");
    const days = (d: string) => (d === "2026-12-11" ? asset(JSON.stringify(day), "application/json", "no-cache") : null);
    const app = createApp({ log: () => {}, site: { pages: { kbh: page, svendborg: page }, files: new Map(), map: new Map(), headers: { "x-site": "1" } }, cities: { kbh: { days, shared: createShared(KBH, page, days) } } });
    const get = async (path: string) => { const res = await app(new Request(`http://localhost${path}`)); return { html: await res.text(), site: res.headers.get("x-site") }; };
    const shared = await get("/?d=2026-12-11&e=kulturkbh:1@2026-12-11T19:00");
    expect(shared.html).toContain('<meta property="og:title" content="Julekoncert">');
    expect(shared.site).toBe("1");
    for (const path of ["/", "/?d=2026-12-11&e=gone", "/?d=2026-01-01&e=kulturkbh:1@2026-12-11T19:00"]) expect((await get(path)).html).toBe(await front());
  });

  test("a place's has its name and address in the head", async () => {
    const html = sharedPlaceHtml(KBH, await front(), day, "p1")!;
    expect(head(html, /<title>([^<]*)<\/title>/)).toBe("Vor Frue Kirke · kbh, hva&#39; sker der");
    expect(head(html, /<meta property="og:title" content="([^"]*)"/)).toBe("Vor Frue Kirke");
    expect(head(html, /<meta property="og:description" content="([^"]*)"/)).toBe("Begivenheder de næste 14 dage · Nørregade 8");
    expect(head(html, /<meta property="og:url" content="([^"]*)"/)).toBe(`${ORIGIN}/?p=p1`);
    expect(head(sharedPlaceHtml(KBH, await front(), day, "p2")!, /<meta property="og:description" content="([^"]*)"/)).toBe("Begivenheder de næste 14 dage");
    expect(sharedPlaceHtml(KBH, await front(), day, "gone")).toBeNull();
  });

  test("a place's, served: from whichever of the 14 days has it, else the page as it is", async () => {
    const page = asset(await front(), "text/html; charset=utf-8", "no-cache");
    const days = (d: string) => (d === "2026-12-11" ? asset(JSON.stringify(day), "application/json", "no-cache") : null);
    const shared = createShared(KBH, page, days, () => Date.parse("2026-12-09T12:00:00Z"));
    const app = createApp({ log: () => {}, site: { pages: { kbh: page, svendborg: page }, files: new Map(), map: new Map(), headers: {} }, cities: { kbh: { days, shared } } });
    const get = async (path: string) => (await app(new Request(`http://localhost${path}`))).text();
    expect(await get("/?p=p1")).toContain('<meta property="og:title" content="Vor Frue Kirke">');
    expect(await get("/?p=gone")).toBe(await front());
  });
});
