import { describe, expect, test } from "bun:test";
import type { Day, Event } from "../src/api";
import { createApp } from "../src/app";
import { asset } from "../src/assets";
import { createPages, createShared, isoCopenhagen, landingDays, landingHtml, llmsTxt, ORIGIN, robotsTxt, sitemapXml, sharedHtml, sharedPlaceHtml } from "../src/seo";
import { da } from "../web/i18n";

const event = (over: Partial<Event>): Event => ({
  id: "kulturkbh:1@2026-12-11T19:00", title: "Julekoncert", start: "2026-12-11T19:00", end: "2026-12-11T21:00", placeId: "p1",
  price: { kind: "known", min: 150, max: 250, text: "150-250 kr." }, soldOut: false, description: "Kor og orgel.", home: "https://example.dk/jul", links: [],
  analysis: { category: "koncert", subcategory: null, forKids: false, minAge: null, maxAge: null, adultsOnly: false, free: false, lowestPrice: null, language: "da" },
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
    event({ id: "b@2026-12-11T10:00", title: "Børneteater </script><b>", start: "2026-12-11T10:00", end: null, placeId: "p2", price: { kind: "free", min: 0, max: 0, text: "Gratis" }, analysis: { category: "scene", subcategory: null, forKids: true, minAge: 3, maxAge: null, adultsOnly: false, free: true, lowestPrice: null, language: "da" } }),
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
  const html = landingHtml("i-dag", [day], "da");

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

  test("each event links to its own address on the map; a source's text is escaped", () => {
    expect(html).toContain(`href="/?d=2026-12-11&amp;e=${encodeURIComponent("kulturkbh:1@2026-12-11T19:00")}"`);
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
    const later = ldOf(landingHtml("i-dag", [day], "da", "2026-12-11T12:00"))["@graph"][2].mainEntity[0].acceptedAnswer.text;
    expect(later).toContain("Julekoncert");
    expect(later).not.toContain("Børneteater");
  });

  test("a place's name once, when its address begins with it", () => {
    const named = { ...day, places: [{ ...day.places[0]!, name: "Kanalhuset", address: "Kanalhuset, Overgaden Oven Vandet 62A" }, day.places[1]!] };
    expect(landingHtml("i-dag", [named], "da")).toContain("<span>Kanalhuset, Overgaden Oven Vandet 62A</span>");
  });

  test("the English page says so in its HTML", () => {
    const en = landingHtml("i-dag", [day], "en");
    expect(en).toContain('<html lang="en">');
    expect(en).toContain('<link rel="canonical" href="https://kbh.hvaskerder.dk/i-dag?lang=en">');
    expect(en).toContain("<h1>What&#39;s on in Copenhagen today</h1>");
  });

  test("/gratis lists only what is free", () => {
    const free = landingHtml("gratis", [day], "da");
    expect(free).toContain("Børneteater");
    expect(free).not.toContain("Julekoncert");
  });
});

test("robots.txt, the sitemap and llms.txt", () => {
  expect(robotsTxt()).toContain("Sitemap: https://kbh.hvaskerder.dk/sitemap.xml");
  const map = sitemapXml();
  expect(map.match(/<url>/g)).toHaveLength(11);
  expect(map).toContain("<loc>https://kbh.hvaskerder.dk/weekend?lang=en</loc>");
  expect(llmsTxt()).toContain("(https://kbh.hvaskerder.dk/gratis)");
});

describe("served", () => {
  const now = () => Date.parse("2026-12-11T12:00:00Z");
  const days = (d: string) => (d === "2026-12-11" ? asset(JSON.stringify(day), "application/json", "no-cache") : null);
  const app = createApp({ log: () => {}, days, pages: createPages(days, now), now });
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

  test("only GET and HEAD; without the days, no pages", async () => {
    expect((await get("/i-dag", "POST")).status).toBe(405);
    expect((await get("/i-dag", "HEAD")).status).toBe(200);
    const bare = createApp({ log: () => {}, pages: createPages(undefined, now), now });
    expect((await bare(new Request("http://localhost/i-dag"))).status).toBe(404);
    expect((await bare(new Request("http://localhost/robots.txt"))).status).toBe(200);
  });
});

test("the front page says what it is, names the site and links to the landings by its flags, without a script", async () => {
  const html = await Bun.file(new URL("../web/index.html", import.meta.url)).text();
  expect(ldOf(html)).toMatchObject({ "@type": "WebSite", name: "hvaskerder", url: `${ORIGIN}/`, description: da.description });
  expect(html).toContain(`<meta name="description" content="${da.description}">`);
  // «Gratis» and «For børn» are links to their pages, and those link to all the others
  expect(html).toMatch(/<a href="\/gratis" id="f-free"[^>]*>/);
  expect(html).toMatch(/<a href="\/for-boern" id="f-kids"[^>]*>/);
  // some readers skip what is hidden
  expect(html).toMatch(/<div id="scroll"(?![^>]* hidden)[^>]*>/);
});

describe("a shared event's address", () => {
  const front = () => Bun.file(new URL("../web/index.html", import.meta.url)).text();
  const head = (html: string, re: RegExp) => re.exec(html)?.[1];

  test("has the event's title, its day, time and place in the head, for a link's preview", async () => {
    const html = sharedHtml(await front(), day, "kulturkbh:1@2026-12-11T19:00")!;
    expect(head(html, /<title>([^<]*)<\/title>/)).toBe("Julekoncert · kbh, hva&#39; sker der");
    expect(head(html, /<meta property="og:title" content="([^"]*)"/)).toBe("Julekoncert");
    const told = "Fredag 11. december kl. 19:00 · Vor Frue Kirke";
    expect(head(html, /<meta property="og:description" content="([^"]*)"/)).toBe(told);
    expect(head(html, /<meta name="description" content="([^"]*)"/)).toBe(told);
    expect(head(html, /<meta property="og:url" content="([^"]*)"/)).toBe(`${ORIGIN}/?d=2026-12-11&amp;e=kulturkbh%3A1%402026-12-11T19%3A00`);
  });

  test("escapes what a source wrote, and is none for an event that is not there", async () => {
    const html = sharedHtml(await front(), day, "b@2026-12-11T10:00")!;
    expect(html).toContain('<meta property="og:title" content="Børneteater &lt;/script&gt;&lt;b&gt;">');
    expect(html).not.toContain("</script><b>");
    expect(sharedHtml(await front(), day, "gone")).toBeNull();
  });

  test("served: the page with the event, else the page as it is", async () => {
    const page = asset(await front(), "text/html; charset=utf-8", "no-cache");
    const days = (d: string) => (d === "2026-12-11" ? asset(JSON.stringify(day), "application/json", "no-cache") : null);
    const app = createApp({ log: () => {}, site: { files: new Map([["/", page]]), map: new Map(), headers: { "x-site": "1" } }, days, shared: createShared(page, days) });
    const get = async (path: string) => { const res = await app(new Request(`http://localhost${path}`)); return { html: await res.text(), site: res.headers.get("x-site") }; };
    const shared = await get("/?d=2026-12-11&e=kulturkbh:1@2026-12-11T19:00");
    expect(shared.html).toContain('<meta property="og:title" content="Julekoncert">');
    expect(shared.site).toBe("1");
    for (const path of ["/", "/?d=2026-12-11&e=gone", "/?d=2026-01-01&e=kulturkbh:1@2026-12-11T19:00"]) expect((await get(path)).html).toBe(await front());
  });

  test("a place's has its name and address in the head", async () => {
    const html = sharedPlaceHtml(await front(), day, "p1")!;
    expect(head(html, /<title>([^<]*)<\/title>/)).toBe("Vor Frue Kirke · kbh, hva&#39; sker der");
    expect(head(html, /<meta property="og:title" content="([^"]*)"/)).toBe("Vor Frue Kirke");
    expect(head(html, /<meta property="og:description" content="([^"]*)"/)).toBe("Begivenheder de næste 14 dage · Nørregade 8");
    expect(head(html, /<meta property="og:url" content="([^"]*)"/)).toBe(`${ORIGIN}/?p=p1`);
    expect(head(sharedPlaceHtml(await front(), day, "p2")!, /<meta property="og:description" content="([^"]*)"/)).toBe("Begivenheder de næste 14 dage");
    expect(sharedPlaceHtml(await front(), day, "gone")).toBeNull();
  });

  test("a place's, served: from whichever of the 14 days has it, else the page as it is", async () => {
    const page = asset(await front(), "text/html; charset=utf-8", "no-cache");
    const days = (d: string) => (d === "2026-12-11" ? asset(JSON.stringify(day), "application/json", "no-cache") : null);
    const shared = createShared(page, days, () => Date.parse("2026-12-09T12:00:00Z"));
    const app = createApp({ log: () => {}, site: { files: new Map([["/", page]]), map: new Map(), headers: {} }, days, shared });
    const get = async (path: string) => (await app(new Request(`http://localhost${path}`))).text();
    expect(await get("/?p=p1")).toContain('<meta property="og:title" content="Vor Frue Kirke">');
    expect(await get("/?p=gone")).toBe(await front());
  });
});
