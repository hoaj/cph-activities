/**
 * What search engines and AI answers read: five pages made on the server from the days (the page itself is built in
 * the browser, so a crawler that runs no script sees no events in it), robots.txt, sitemap.xml and llms.txt. Each page
 * lists its events with schema.org Event data, and a few questions answered from the same numbers. Danish at its own
 * path, English at `?lang=en`, each canonical to itself, the pair named by hreflang (the pattern of boligher.dk).
 */
import { addDays, copenhagen, DAYS, days as daysFrom, weekendOf } from "./clock";
import { today } from "./collect/schedule";
import { asset, type Asset } from "./assets";
import type { Day, Event, Place } from "./api";
import { da, en, type Lang } from "../web/i18n";
import { THEME_CSP, THEME_SCRIPT } from "./theme";

export const ORIGIN = "https://kbh.hvaskerder.dk";

export type LandingId = "i-dag" | "i-morgen" | "weekend" | "gratis" | "for-boern";
export const LANDINGS: LandingId[] = ["i-dag", "i-morgen", "weekend", "gratis", "for-boern"];

/** How many days /gratis and /for-boern look ahead. */
const WEEK = 7;

const words = {
  da: {
    "i-dag": { short: "I dag" },
    "i-morgen": { short: "I morgen" },
    weekend: { short: "Weekenden" },
    gratis: { short: "Gratis" },
    "for-boern": { short: "For børn" },
    lead: (n: number, when: string) => `${n} ${n === 1 ? "begivenhed" : "begivenheder"} i København og på Frederiksberg ${when}: koncerter, teater, udstillinger, markeder, foredrag og meget mere, samlet fra byens kalendere og opdateret hele dagen.`,
    leadFree: (n: number) => `${n} gratis ${n === 1 ? "begivenhed" : "begivenheder"} i København og på Frederiksberg de næste ${WEEK} dage, samlet fra byens kalendere og opdateret hele dagen.`,
    leadKids: (n: number) => `${n} ${n === 1 ? "begivenhed" : "begivenheder"} for børn i København og på Frederiksberg de næste ${WEEK} dage, samlet fra byens kalendere og opdateret hele dagen.`,
    whenToday: "i dag", whenTomorrow: "i morgen", whenWeekend: "i weekenden",
    map: "Se det hele på kortet",
    onMap: "Vis på kortet",
    organiser: "Arrangørens side",
    noTime: "Hele dagen",
    free: "Gratis", soldOut: "Udsolgt",
    none: "Ingen begivenheder her endnu.",
    faq: "Spørgsmål og svar",
    qWhat: (when: string) => `Hvad sker der i København ${when}?`,
    aWhat: (n: number, top: string, examples: string) => `${n} ${n === 1 ? "begivenhed" : "begivenheder"}${top ? `, bl.a. ${top}` : ""}.${examples ? ` Fx ${examples}.` : ""}`,
    qFree: (when: string) => `Er der gratis arrangementer i København ${when}?`,
    aFree: (n: number, examples: string) => (n ? `Ja, ${n} er gratis.${examples ? ` Fx ${examples}.` : ""}` : "Ingen af dem er gratis."),
    qKids: (when: string) => `Hvad kan man lave med børn i København ${when}?`,
    aKids: (n: number, examples: string) => (n ? `${n} er for børn.${examples ? ` Fx ${examples}.` : ""}` : "Ingen af dem er for børn."),
    at: (time: string, place: string) => `kl. ${time} ${place ? `på ${place}` : ""}`.trim(),
    nextDays: `de næste ${WEEK} dage`,
    llms: "Begivenheder i København og på Frederiksberg i dag og de næste 13 dage, samlet fra byens kalendere (spillesteder, teatre, museer, biblioteker, kirker, markeder, Facebook-sider og flere) og opdateret hele dagen. Hver begivenhed står én gang, med tid, sted, pris og kategori. Gratis, uden login.",
  },
  en: {
    "i-dag": { short: "Today" },
    "i-morgen": { short: "Tomorrow" },
    weekend: { short: "Weekend" },
    gratis: { short: "Free" },
    "for-boern": { short: "For kids" },
    lead: (n: number, when: string) => `${n} ${n === 1 ? "event" : "events"} in Copenhagen and Frederiksberg ${when}: concerts, theatre, exhibitions, markets, talks and more, gathered from the city's calendars and updated all day.`,
    leadFree: (n: number) => `${n} free ${n === 1 ? "event" : "events"} in Copenhagen and Frederiksberg in the next ${WEEK} days, gathered from the city's calendars and updated all day.`,
    leadKids: (n: number) => `${n} ${n === 1 ? "event" : "events"} for children in Copenhagen and Frederiksberg in the next ${WEEK} days, gathered from the city's calendars and updated all day.`,
    whenToday: "today", whenTomorrow: "tomorrow", whenWeekend: "this weekend",
    map: "See it all on the map",
    onMap: "Show on the map",
    organiser: "Organiser's page",
    noTime: "All day",
    free: "Free", soldOut: "Sold out",
    none: "No events here yet.",
    faq: "Questions and answers",
    qWhat: (when: string) => `What's on in Copenhagen ${when}?`,
    aWhat: (n: number, top: string, examples: string) => `${n} ${n === 1 ? "event" : "events"}${top ? `, including ${top}` : ""}.${examples ? ` For example ${examples}.` : ""}`,
    qFree: (when: string) => `Are there free events in Copenhagen ${when}?`,
    aFree: (n: number, examples: string) => (n ? `Yes, ${n} are free.${examples ? ` For example ${examples}.` : ""}` : "None of them are free."),
    qKids: (when: string) => `What can you do with kids in Copenhagen ${when}?`,
    aKids: (n: number, examples: string) => (n ? `${n} are for children.${examples ? ` For example ${examples}.` : ""}` : "None of them are for children."),
    at: (time: string, place: string) => `at ${time}${place ? ` at ${place}` : ""}`,
    nextDays: `in the next ${WEEK} days`,
    llms: "Events in Copenhagen and Frederiksberg today and the next 13 days, gathered from the city's calendars (venues, theatres, museums, libraries, churches, markets, Facebook pages and more) and updated all day. Each event appears once, with its time, place, price and category. Free, no login.",
  },
};

const labels = { da, en };

/** `/i-dag` in Danish, `/i-dag?lang=en` in English. */
export const withLang = (path: string, lang: Lang): string => (lang === "en" ? `${path}?lang=en` : path);

export const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The dates a landing shows, from today's. */
export function landingDays(id: LandingId, first: string): string[] {
  if (id === "i-dag") return [first];
  if (id === "i-morgen") return [addDays(first, 1)];
  if (id === "gratis" || id === "for-boern") return daysFrom(first, WEEK);
  return weekendOf(first);
}

const keep = (id: LandingId) => (e: Event): boolean =>
  id === "gratis" ? e.price.kind === "free" || e.analysis?.free === true : id === "for-boern" ? e.analysis?.forKids === true : true;

/** "fredag 11. december" */
const dateText = (day: string, lang: Lang) =>
  new Intl.DateTimeFormat(labels[lang].locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

const time = (at: string | null) => (at ? at.slice(11, 16) : null);

/** "2026-12-11T19:00" in Copenhagen -> "2026-12-11T19:00:00+01:00". */
export function isoCopenhagen(local: string): string {
  const asUtc = Date.parse(`${local}:00Z`);
  const parts = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(asUtc));
  const hours = Math.round((Date.parse(`${parts.replace(" ", "T")}:00Z`) - asUtc) / 3_600_000);
  return `${local}:00+${String(hours).padStart(2, "0")}:00`;
}

/** Where an event opens on the map. */
/** An event's place under the event's own name, as the page shows it (#309). */
const placeAs = (e: Event, p: Place | undefined): Place | undefined => (p && e.venue ? { ...p, name: e.venue } : p);
const eventPath = (day: string, e: Event) => `/?d=${day}&e=${encodeURIComponent(e.id)}`;

function eventLd(day: string, e: Event, place: Place | undefined): unknown | null {
  // Google requires a start and a place
  if (!e.start || !place) return null;
  const free = e.price.kind === "free" || e.analysis?.free === true;
  const offer = free
    ? { "@type": "Offer", price: 0, priceCurrency: "DKK" }
    : e.price.kind === "known" && e.price.min != null
      ? { "@type": "Offer", price: e.price.min, priceCurrency: "DKK", availability: `https://schema.org/${e.soldOut ? "SoldOut" : "InStock"}`, ...(e.home && { url: e.home }) }
      : null;
  return {
    "@type": "Event",
    name: e.title,
    startDate: isoCopenhagen(e.start),
    ...(e.end && { endDate: isoCopenhagen(e.end) }),
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: place.name,
      address: { "@type": "PostalAddress", streetAddress: place.address ?? place.name, addressLocality: "København", addressCountry: "DK" },
      ...(place.point && { geo: { "@type": "GeoCoordinates", latitude: place.point.lat, longitude: place.point.lng } }),
    },
    ...(e.description && { description: e.description }),
    url: `${ORIGIN}${eventPath(day, e)}`,
    ...(free && { isAccessibleForFree: true }),
    ...(offer && { offers: offer }),
  };
}

type Shown = { day: string; event: Event; place: Place | undefined };

/** A few events to name in an answer: the first with a time from `from` on ("2026-12-11T13:05"), at different places. */
function examples(shown: Shown[], lang: Lang, from: string, n = 3): string {
  const w = words[lang];
  const seen = new Set<string>();
  const picked: string[] = [];
  for (const s of shown) {
    if (picked.length === n) break;
    if (!s.event.start || s.event.start < from || seen.has(s.place?.id ?? "")) continue;
    seen.add(s.place?.id ?? "");
    picked.push(`${s.event.title} ${w.at(time(s.event.start)!, s.place?.name ?? "")}`);
  }
  return picked.join(", ");
}

function faq(id: LandingId, shown: Shown[], lang: Lang, from: string): { q: string; a: string }[] {
  const w = words[lang];
  if (id === "gratis" || id === "for-boern") {
    const a = id === "gratis" ? w.aFree(shown.length, examples(shown, lang, from)) : w.aKids(shown.length, examples(shown, lang, from));
    return [{ q: id === "gratis" ? w.qFree(w.nextDays) : w.qKids(w.nextDays), a }];
  }
  const when = id === "i-dag" ? w.whenToday : id === "i-morgen" ? w.whenTomorrow : w.whenWeekend;
  const counts = new Map<string, number>();
  for (const s of shown) if (s.event.analysis) counts.set(s.event.analysis.category, (counts.get(s.event.analysis.category) ?? 0) + 1);
  const cats = labels[lang].categories as Record<string, string>;
  const top = [...counts].filter(([c]) => c !== "andet").sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, n]) => `${cats[c]!.toLowerCase()} (${n})`).join(", ");
  const free = shown.filter((s) => keep("gratis")(s.event));
  const kids = shown.filter((s) => keep("for-boern")(s.event));
  return [
    { q: w.qWhat(when), a: w.aWhat(shown.length, top, examples(shown, lang, from)) },
    { q: w.qFree(when), a: w.aFree(free.length, examples(free, lang, from)) },
    { q: w.qKids(when), a: w.aKids(kids.length, examples(kids, lang, from)) },
  ];
}

const CSS = `@font-face { font-family: Inter; font-weight: 100 900; font-display: swap; src: url("/fonts/inter.woff2") format("woff2"); }
@font-face { font-family: "Space Grotesk"; font-weight: 300 700; font-display: swap; src: url("/fonts/space-grotesk.woff2") format("woff2"); }
/* the map page's colours (web/style.css), dark too when that page is */
:root { --bg: #fff; --text: #334155; --ink: #0f172a; --mute: #5b6779; --line: #e3e6ee; --soft: #f3f5f8; --brand: #16142b; color-scheme: light; }
:root[data-theme="dark"] { --bg: #14131f; --text: #d0cdde; --ink: #f4f2fb; --mute: #a5a2ba; --line: #3d3a56; --soft: #2f2d44; --brand: #f1eefb; color-scheme: dark; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.5 Inter, system-ui, sans-serif; }
a { color: var(--brand); }
header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--line); }
header a.home { display: inline-flex; align-items: center; gap: 10px; color: var(--ink); font: 700 20px/1 "Space Grotesk", sans-serif; text-decoration: none; }
header a.lang { min-width: 44px; min-height: 44px; display: grid; place-items: center; border-radius: 99px; background: var(--soft); color: var(--ink); font-weight: 600; text-decoration: none; }
main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; }
h1 { margin: 0 0 8px; color: var(--ink); font: 700 32px/1.15 "Space Grotesk", sans-serif; }
h2 { margin: 32px 0 8px; color: var(--ink); font: 700 22px/1.2 "Space Grotesk", sans-serif; }
p.lead { margin: 0 0 16px; color: var(--mute); }
nav ul { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 8px; padding: 0; list-style: none; }
nav a { display: inline-block; padding: 8px 14px; border-radius: 99px; background: var(--soft); color: var(--ink); text-decoration: none; font-weight: 600; font-size: 15px; }
nav a[aria-current] { background: var(--brand); color: var(--bg); }
ol { margin: 0; padding: 0; list-style: none; }
li.event { display: grid; grid-template-columns: 64px minmax(0, 1fr); gap: 2px 12px; padding: 12px 0; border-bottom: 1px solid var(--line); }
li.event time { grid-row: span 3; color: var(--ink); font-weight: 700; }
li.event a.title { color: var(--ink); font-weight: 600; text-decoration: none; overflow-wrap: anywhere; }
li.event a.title:hover { text-decoration: underline; }
li.event span { color: var(--mute); font-size: 14px; }
.cta { display: inline-block; margin-top: 24px; font-weight: 600; }
dl dt { margin-top: 16px; color: var(--ink); font-weight: 600; }
dl dd { margin: 4px 0 0; }`;

function document(p: { title: string; description: string; path: string; lang: Lang; ld: unknown; main: string }): string {
  const url = `${ORIGIN}${withLang(p.path, p.lang)}`;
  // "</" or "<!--" inside a script element ends or upsets it, whatever its type; a source's title may hold either
  const ld = JSON.stringify(p.ld).replaceAll("<", "\\u003c");
  const other = p.lang === "da" ? "en" : "da";
  return `<!doctype html>
<html lang="${p.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(p.title)} · hvaskerder</title>
<meta name="description" content="${escapeHtml(p.description)}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="da" href="${ORIGIN}${p.path}">
<link rel="alternate" hreflang="en" href="${ORIGIN}${withLang(p.path, "en")}">
<link rel="alternate" hreflang="x-default" href="${ORIGIN}${p.path}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="hvaskerder">
<meta property="og:locale" content="${p.lang === "en" ? "en_GB" : "da_DK"}">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${escapeHtml(p.title)}">
<meta property="og:description" content="${escapeHtml(p.description)}">
<meta property="og:image" content="${ORIGIN}/og.png?v=1">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="hva’skerder">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#ffffff">
${THEME_SCRIPT}
<link rel="icon" href="/favicon.ico?v=pin" sizes="64x64">
<link rel="icon" href="/icon.svg?v=pin" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-192.png?v=pin">
<style>${CSS}</style>
<script type="application/ld+json">${ld}</script>
</head>
<body>
<header><a class="home" href="/"><img src="/icon.svg?v=pin" width="32" height="32" alt="">hvaskerder</a><a class="lang" href="${withLang(p.path, other)}" hreflang="${other}" lang="${other}">${other.toUpperCase()}</a></header>
<main>
${p.main}
</main>
</body>
</html>
`;
}

/** A landing's page from its days; a day that is not there (none of the 14) is left out. Its answers name events from `from` on. */
export function landingHtml(id: LandingId, days: Day[], lang: Lang, from = ""): string {
  const w = words[lang];
  const cats = labels[lang].categories as Record<string, string>;
  const path = `/${id}`;
  const shownByDay = days.map((d) => {
    const places = new Map(d.places.map((p) => [p.id, p]));
    // by start; what has no time last
    const events = d.events.filter(keep(id)).sort((a, b) => (!a.start ? 1 : !b.start ? -1 : a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    return { day: d.day, shown: events.map((event): Shown => ({ day: d.day, event, place: event.placeId ? placeAs(event, places.get(event.placeId)) : undefined })) };
  });
  const shown = shownByDay.flatMap((d) => d.shown);
  const when = id === "i-dag" ? `${w.whenToday}, ${dateText(days[0]?.day ?? "", lang)}` : id === "i-morgen" ? `${w.whenTomorrow}, ${dateText(days[0]?.day ?? "", lang)}` : w.whenWeekend;
  const lead = id === "gratis" ? w.leadFree(shown.length) : id === "for-boern" ? w.leadKids(shown.length) : w.lead(shown.length, days.length ? when : "");
  const title = labels[lang].landings[id];
  const questions = faq(id, shown, lang, from);
  const item = (s: Shown) => {
    const e = s.event;
    const facts = [
      e.analysis ? cats[e.analysis.category] : null,
      e.soldOut ? w.soldOut : e.price.kind === "free" || e.analysis?.free ? w.free : e.price.text,
    ].filter(Boolean).map((t) => escapeHtml(t!)).join(" · ");
    // a source's address often begins with the place's name
    const place = s.place ? escapeHtml(s.place.address?.startsWith(s.place.name) ? s.place.address : [s.place.name, s.place.address].filter(Boolean).join(", ")) : "";
    const end = time(e.end);
    return `<li class="event"><time${e.start ? ` datetime="${e.start}"` : ""}>${e.start ? `${time(e.start)}${end ? `–${end}` : ""}` : w.noTime}</time><a class="title" href="${escapeHtml(withLang(eventPath(s.day, e), lang))}">${escapeHtml(e.title)}</a>${place ? `<span>${place}</span>` : ""}${facts ? `<span>${facts}</span>` : ""}</li>`;
  };
  const sections = shownByDay
    .filter((d) => d.shown.length || days.length === 1)
    .map((d) => `<section>\n<h2>${escapeHtml(dateText(d.day, lang))}</h2>\n${d.shown.length ? `<ol>\n${d.shown.map(item).join("\n")}\n</ol>` : `<p>${w.none}</p>`}\n</section>`)
    .join("\n");
  const nav = `<nav aria-label="hvaskerder"><ul>${LANDINGS.map((l) => `<li><a href="${withLang(`/${l}`, lang)}"${l === id ? ' aria-current="page"' : ""}>${w[l].short}</a></li>`).join("")}</ul></nav>`;
  const main = `<h1>${escapeHtml(title)}</h1>
<p class="lead">${escapeHtml(lead)}</p>
${nav}
${sections || `<p>${w.none}</p>`}
<a class="cta" href="${withLang("/", lang)}">${w.map}</a>
<section>
<h2>${w.faq}</h2>
<dl>
${questions.map((q) => `<dt>${escapeHtml(q.q)}</dt><dd>${escapeHtml(q.a)}</dd>`).join("\n")}
</dl>
</section>`;
  const events = shown.map((s) => eventLd(s.day, s.event, s.place)).filter(Boolean);
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": `${ORIGIN}${withLang(path, lang)}`, name: title, description: lead, inLanguage: lang, isPartOf: { "@type": "WebSite", name: "hvaskerder", url: `${ORIGIN}/` } },
      { "@type": "ItemList", numberOfItems: events.length, itemListElement: events.map((item, i) => ({ "@type": "ListItem", position: i + 1, item })) },
      { "@type": "FAQPage", mainEntity: questions.map((q) => ({ "@type": "Question", name: q.q, acceptedAnswer: { "@type": "Answer", text: q.a } })) },
    ],
  };
  return document({ title, description: lead, path, lang, ld, main });
}

export function robotsTxt(): string {
  return ["User-agent: *", "Allow: /", "", `Sitemap: ${ORIGIN}/sitemap.xml`, ""].join("\n");
}

/** The front page, and each landing in both languages, each naming the pair. */
export function sitemapXml(): string {
  const alternates = (p: string) =>
    (["da", "en", "x-default"] as const).map((h) => `<xhtml:link rel="alternate" hreflang="${h}" href="${ORIGIN}${escapeHtml(withLang(p, h === "en" ? "en" : "da"))}"/>`).join("");
  const entry = (loc: string, extra = "") => `  <url><loc>${ORIGIN}${escapeHtml(loc)}</loc><changefreq>hourly</changefreq>${extra}</url>`;
  const urls = [entry("/"), ...LANDINGS.map((l) => `/${l}`).flatMap((p) => [entry(p, alternates(p)), entry(withLang(p, "en"), alternates(p))])];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
}

/** The llms.txt convention (llmstxt.org): what the site is and where its readable pages are, for an agent deciding what to fetch. */
export function llmsTxt(): string {
  const page = (l: LandingId) => `- [${da.landings[l]}](${ORIGIN}/${l}) ([English](${ORIGIN}/${l}?lang=en): ${en.landings[l]})`;
  return [
    "# hvaskerder",
    "",
    `> ${words.da.llms}`,
    "",
    `> ${words.en.llms}`,
    "",
    "## Sider / Pages",
    "",
    ...LANDINGS.map(page),
    "",
    "## Kortet / The map",
    "",
    `- [hvaskerder](${ORIGIN}/): kortet med alle begivenheder, filtre for dag, tid, kategori, gratis, for børn, for voksne og bydel / the map with every event, filtered by day, time, category, free, for kids, for adults and area`,
    "",
  ].join("\n");
}

/** The page itself for a shared event, ?d=<day>&e=<id>, with the event's title, its day, time and place in the head, for the preview a chat app shows of the link; null when it is not there. */
export function sharedHtml(html: string, day: Day, id: string): string | null {
  const e = day.events.find((x) => x.id === id);
  if (!e) return null;
  const place = e.venue ?? day.places.find((p) => p.id === e.placeId)?.name;
  const when = dateText(day.day, "da").replace(/^./, (c) => c.toUpperCase()) + (e.start ? ` kl. ${time(e.start)}` : "");
  return withHead(html, e.title, [when, place].filter(Boolean).join(" · "), eventPath(day.day, e));
}

/** The same for a shared place, ?p=<id>: its name, and its address; null when it is not among the day's. */
export function sharedPlaceHtml(html: string, day: Day, id: string): string | null {
  const p = day.places.find((x) => x.id === id);
  if (!p) return null;
  return withHead(html, p.name || p.address || da.place, [`Begivenheder de næste ${DAYS} dage`, p.name && p.address].filter(Boolean).join(" · "), `/?p=${encodeURIComponent(p.id)}`);
}

function withHead(html: string, ...head: [title: string, description: string, path: string]): string {
  const [title, description, url] = [head[0], head[1], ORIGIN + head[2]].map(escapeHtml);
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title} · kbh, hva&#39; sker der</title>`)
    .replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*/g, (_, m: string) => m + description)
    .replace(/(<meta property="og:title" content=")[^"]*/, (_, m: string) => m + title)
    .replace(/(<meta property="og:url" content=")[^"]*/, (_, m: string) => m + url);
}

/** `page`: the page as it is sent; `days`: a day as the page gets it (src/api). A day is read once for each of its versions. */
export function createShared(page: Asset, days: (day: string) => Asset | null, now: () => number = Date.now) {
  const html = new TextDecoder().decode(page.body);
  const read = new Map<string, { etag: string; day: Day }>();
  const dayAt = (d: string): Day | null => {
    const sent = days(d);
    if (!sent) return null;
    let have = read.get(d);
    if (have?.etag !== sent.etag) {
      // only the 14 days are asked for: what is older is let go
      if (read.size > 20) read.clear();
      read.set(d, (have = { etag: sent.etag, day: JSON.parse(new TextDecoder().decode(sent.body)) as Day }));
    }
    return have.day;
  };
  return (params: URLSearchParams): Asset | null => {
    const [d, e, p] = ["d", "e", "p"].map((k) => params.get(k));
    let out: string | null = null;
    if (d && e) {
      const day = dayAt(d);
      out = day && sharedHtml(html, day, e);
    } else if (p) {
      // the first of the 14 days it has something on
      for (const at of daysFrom(today(now()))) {
        const day = dayAt(at);
        if ((out = day && sharedPlaceHtml(html, day, p))) break;
      }
    }
    return out === null ? null : asset(out, page.type, page.cache);
  };
}

const PAGE_HEADERS = {
  "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; script-src ${THEME_CSP} https://static.cloudflareinsights.com; connect-src https://cloudflareinsights.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
};

/** `days`: a day as the page gets it (src/api), null when it is none of the 14; without it there are no landings. */
export function createPages(days: ((day: string) => Asset | null) | undefined, now: () => number = Date.now) {
  const fixed = new Map<string, Asset>([
    ["/robots.txt", asset(robotsTxt(), "text/plain; charset=utf-8", "public, max-age=3600")],
    ["/sitemap.xml", asset(sitemapXml(), "application/xml; charset=utf-8", "public, max-age=3600")],
    ["/llms.txt", asset(llmsTxt(), "text/markdown; charset=utf-8", "public, max-age=3600")],
  ]);
  const kept = new Map<string, { etags: string; page: Asset }>();
  /** The page at `path`, with the headers it is sent with; null when there is none. */
  return (path: string, lang: Lang): { page: Asset; headers: Record<string, string> } | null => {
    const file = fixed.get(path);
    if (file) return { page: file, headers: {} };
    const id = LANDINGS.find((l) => path === `/${l}`);
    if (!id || !days) return null;
    const sent = landingDays(id, today(now())).map(days).filter((a): a is Asset => a !== null);
    const etags = sent.map((a) => a.etag).join(" ");
    const key = `${id} ${lang}`;
    const have = kept.get(key);
    if (have?.etags === etags) return { page: have.page, headers: PAGE_HEADERS };
    const parsed = sent.map((a) => JSON.parse(new TextDecoder().decode(a.body)) as Day);
    const page = asset(landingHtml(id, parsed, lang, copenhagen(now())), "text/html; charset=utf-8", "public, max-age=300");
    kept.set(key, { etags, page });
    return { page, headers: PAGE_HEADERS };
  };
}
