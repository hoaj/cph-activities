/**
 * What search engines and AI answers read, made on the server from the days (the page itself is built in the browser,
 * so a crawler that runs no script sees no events in it): five pages by day and audience, one for each of CATEGORIES,
 * one for each event, robots.txt, sitemap.xml and llms.txt. Each page lists its events with schema.org Event data, and a few questions answered from the same numbers. Danish at its own
 * path, English at `?lang=en`, each canonical to itself, the pair named by hreflang (the pattern of boligher.dk).
 */
import { addDays, copenhagen, DAYS, days as daysFrom, weekendOf } from "./clock";
import { today } from "./collect/schedule";
import { asset, type Asset } from "./assets";
import type { Day, Event, Place, ServedAnalysis } from "./api";
import { originOf, type City } from "../cities";
import { da, en, type CityWords, type Lang } from "../web/i18n";
import { THEME_CSP, THEME_SCRIPT } from "./theme";

export type LandingId = "i-dag" | "i-morgen" | "weekend" | "gratis" | "for-boern";
export const LANDINGS: LandingId[] = ["i-dag", "i-morgen", "weekend", "gratis", "for-boern"];

/** How many days /gratis and /for-boern look ahead. */
const WEEK = 7;

type Category = ServedAnalysis["category"];
/** A page for one category or one of its kinds, at the words people search for. `what`: its events in a question. */
export interface CategoryPage {
  path: string;
  category: Category;
  sub?: string;
  /** Fewer than the 14 where they are many. */
  days?: number;
  da: { kind: string; what: string };
  en: { kind: string; what: string };
}
const cat = (path: string, kind: string, da: [string, string], en: [string, string], days?: number): CategoryPage => {
  const [category, sub] = kind.split("/") as [Category, string?];
  return { path, category, ...(sub && { sub }), ...(days && { days }), da: { kind: da[0], what: da[1] }, en: { kind: en[0], what: en[1] } };
};
export const CATEGORIES: CategoryPage[] = [
  cat("koncerter", "koncert", ["Koncerter", "koncerter"], ["Concerts", "concerts"]),
  cat("jazz", "koncert/jazz", ["Jazz, blues og soul", "jazz"], ["Jazz, blues and soul", "jazz concerts"]),
  cat("klassisk-musik", "koncert/klassisk", ["Klassisk musik og korkoncerter", "klassisk musik"], ["Classical music and choirs", "classical concerts"]),
  cat("klub-og-fest", "klub", ["Klubaftener og fester", "klubaftener og fester"], ["Club nights and parties", "club nights and parties"]),
  cat("scene", "scene", ["Teater, stand-up og foredrag", "forestillinger og foredrag"], ["Theatre, stand-up and talks", "shows and talks"]),
  cat("teater", "scene/teater", ["Teater", "teater"], ["Theatre", "plays"]),
  cat("stand-up", "scene/comedy", ["Stand-up og comedy", "stand-up"], ["Stand-up and comedy", "comedy shows"]),
  cat("opera-og-ballet", "scene/opera", ["Opera, ballet og musicals", "opera, ballet og musicals"], ["Opera, ballet and musicals", "operas, ballets or musicals"]),
  cat("foredrag", "scene/foredrag", ["Foredrag og oplæsninger", "foredrag"], ["Talks and readings", "talks"]),
  cat("udstillinger", "kunst/udstilling", ["Udstillinger", "udstillinger"], ["Exhibitions", "exhibitions"]),
  cat("byvandringer", "kunst/byvandring", ["Byvandringer", "byvandringer"], ["City walks", "city walks"]),
  cat("markeder", "marked", ["Markeder", "markeder"], ["Markets", "markets"]),
  cat("loppemarkeder", "marked/loppe", ["Loppemarkeder", "loppemarkeder"], ["Flea markets", "flea markets"]),
  cat("julemarkeder", "marked/jul", ["Julemarkeder", "julemarkeder"], ["Christmas markets", "Christmas markets"]),
  cat("mad-og-drikke", "mad", ["Madoplevelser og smagninger", "madoplevelser"], ["Food events and tastings", "food events"]),
  cat("faellesspisning", "mad/faellesspisning", ["Fællesspisning", "fællesspisning"], ["Shared dinners", "shared dinners"]),
  cat("workshops", "workshop", ["Workshops og kreative kurser", "workshops"], ["Workshops and crafts", "workshops"]),
  cat("saunagus", "wellness/sauna", ["Saunagus og vinterbad", "saunagus"], ["Sauna and winter bathing", "sauna sessions"], WEEK),
  cat("yoga", "wellness/yoga", ["Yoga og pilates", "yoga og pilates"], ["Yoga and pilates", "yoga or pilates classes"]),
  cat("sport", "sport", ["Løb, dans og sport", "løb, dans og sport"], ["Running, dance and sport", "sports events"]),
  cat("quiz", "spil/quiz", ["Quiz og bingo", "quiz og bingo"], ["Quiz and bingo", "quizzes"]),
];
/** "Koncerter i København" */
const titleOf = (c: CategoryPage, city: City, lang: Lang): string => `${c[lang].kind} ${city.words[lang].at}`;
const isLanding = (id: LandingId | CategoryPage): id is LandingId => typeof id === "string";
const inCategory = (c: CategoryPage, e: Event): boolean => e.analysis?.category === c.category && (!c.sub || e.analysis.subcategory === c.sub);

const words = {
  da: (c: CityWords) => ({
    "i-dag": { short: "I dag" },
    "i-morgen": { short: "I morgen" },
    weekend: { short: "Weekenden" },
    gratis: { short: "Gratis" },
    "for-boern": { short: "For børn" },
    lead: (n: number, when: string) => `${n} ${n === 1 ? "begivenhed" : "begivenheder"} ${c.around} ${when}: koncerter, teater, udstillinger, markeder, foredrag og meget mere, samlet fra byens kalendere og opdateret hele dagen.`,
    leadFree: (n: number) => `${n} gratis ${n === 1 ? "begivenhed" : "begivenheder"} ${c.around} de næste ${WEEK} dage, samlet fra byens kalendere og opdateret hele dagen.`,
    leadKids: (n: number) => `${n} ${n === 1 ? "begivenhed" : "begivenheder"} for børn ${c.around} de næste ${WEEK} dage, samlet fra byens kalendere og opdateret hele dagen.`,
    whenToday: "i dag", whenTomorrow: "i morgen", whenWeekend: "i weekenden",
    map: "Se det hele på kortet",
    onMap: "Vis på kortet",
    organiser: "Arrangørens side",
    noTime: "Hele dagen",
    free: "Gratis", soldOut: "Udsolgt",
    none: "Ingen begivenheder her endnu.",
    faq: "Spørgsmål og svar",
    qWhat: (when: string) => `Hvad sker der ${c.at} ${when}?`,
    aWhat: (n: number, top: string, examples: string) => `${n} ${n === 1 ? "begivenhed" : "begivenheder"}${top ? `, bl.a. ${top}` : ""}.${examples ? ` Fx ${examples}.` : ""}`,
    qFree: (when: string) => `Er der gratis arrangementer ${c.at} ${when}?`,
    aFree: (n: number, examples: string) => (n ? `Ja, ${n} er gratis.${examples ? ` Fx ${examples}.` : ""}` : "Ingen af dem er gratis."),
    qKids: (when: string) => `Hvad kan man lave med børn ${c.at} ${when}?`,
    aKids: (n: number, examples: string) => (n ? `${n} er for børn.${examples ? ` Fx ${examples}.` : ""}` : "Ingen af dem er for børn."),
    at: (time: string, place: string) => `kl. ${time} ${place ? `på ${place}` : ""}`.trim(),
    nextDays: `de næste ${WEEK} dage`,
    leadCategory: (kind: string, n: number, days: number) => `${kind} ${c.around}: ${n} ${n === 1 ? "begivenhed" : "begivenheder"} de næste ${days} dage, samlet fra byens kalendere og opdateret hele dagen.`,
    qCategory: (what: string) => `Hvad er der af ${what} ${c.at} i dag?`,
    aCategory: (n: number, examples: string, next: string) => (n ? `${n} i dag.${examples ? ` Fx ${examples}.` : ""}` : `Ingen i dag.${next ? ` Den næste er ${next}.` : ""}`),
    qCategoryFree: "Er noget af det gratis?",
    categories: "Kategorier",
    when: "Hvornår",
    price: "Pris",
    more: (host: string) => `Læs mere på ${host}`,
    gone: "Begivenheden er slut",
    goneLead: `Den er ikke blandt de næste 14 dages begivenheder. Se, hvad der ellers sker ${c.at}.`,
    llms: `Begivenheder ${c.around} i dag og de næste 13 dage, samlet fra byens kalendere (spillesteder, teatre, museer, biblioteker, kirker, markeder, Facebook-sider og flere) og opdateret hele dagen. Hver begivenhed står én gang, med tid, sted, pris og kategori. Gratis, uden login.`,
  }),
  en: (c: CityWords) => ({
    "i-dag": { short: "Today" },
    "i-morgen": { short: "Tomorrow" },
    weekend: { short: "Weekend" },
    gratis: { short: "Free" },
    "for-boern": { short: "For kids" },
    lead: (n: number, when: string) => `${n} ${n === 1 ? "event" : "events"} ${c.around} ${when}: concerts, theatre, exhibitions, markets, talks and more, gathered from the city's calendars and updated all day.`,
    leadFree: (n: number) => `${n} free ${n === 1 ? "event" : "events"} ${c.around} in the next ${WEEK} days, gathered from the city's calendars and updated all day.`,
    leadKids: (n: number) => `${n} ${n === 1 ? "event" : "events"} for children ${c.around} in the next ${WEEK} days, gathered from the city's calendars and updated all day.`,
    whenToday: "today", whenTomorrow: "tomorrow", whenWeekend: "this weekend",
    map: "See it all on the map",
    onMap: "Show on the map",
    organiser: "Organiser's page",
    noTime: "All day",
    free: "Free", soldOut: "Sold out",
    none: "No events here yet.",
    faq: "Questions and answers",
    qWhat: (when: string) => `What's on ${c.at} ${when}?`,
    aWhat: (n: number, top: string, examples: string) => `${n} ${n === 1 ? "event" : "events"}${top ? `, including ${top}` : ""}.${examples ? ` For example ${examples}.` : ""}`,
    qFree: (when: string) => `Are there free events ${c.at} ${when}?`,
    aFree: (n: number, examples: string) => (n ? `Yes, ${n} are free.${examples ? ` For example ${examples}.` : ""}` : "None of them are free."),
    qKids: (when: string) => `What can you do with kids ${c.at} ${when}?`,
    aKids: (n: number, examples: string) => (n ? `${n} are for children.${examples ? ` For example ${examples}.` : ""}` : "None of them are for children."),
    at: (time: string, place: string) => `at ${time}${place ? ` at ${place}` : ""}`,
    nextDays: `in the next ${WEEK} days`,
    leadCategory: (kind: string, n: number, days: number) => `${kind} ${c.around}: ${n} ${n === 1 ? "event" : "events"} in the next ${days} days, gathered from the city's calendars and updated all day.`,
    qCategory: (what: string) => `Are there any ${what} ${c.at} today?`,
    aCategory: (n: number, examples: string, next: string) => (n ? `Yes, ${n} today.${examples ? ` For example ${examples}.` : ""}` : `None today.${next ? ` The next is ${next}.` : ""}`),
    qCategoryFree: "Are any of them free?",
    categories: "Categories",
    when: "When",
    price: "Price",
    more: (host: string) => `Read more at ${host}`,
    gone: "The event is over",
    goneLead: `It is not among the events of the next 14 days. See what else is on ${c.at}.`,
    llms: `Events ${c.around} today and the next 13 days, gathered from the city's calendars (venues, theatres, museums, libraries, churches, markets, Facebook pages and more) and updated all day. Each event appears once, with its time, place, price and category. Free, no login.`,
  }),
};

const labels = { da, en };

/** `/i-dag` in Danish, `/i-dag?lang=en` in English; after what the address already asks for, `/?d=...&lang=en`. */
export const withLang = (path: string, lang: Lang): string => (lang === "en" ? `${path}${path.includes("?") ? "&" : "?"}lang=en` : path);

export const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The dates a landing shows, from today's. */
export function landingDays(id: LandingId, first: string): string[] {
  if (id === "i-dag") return [first];
  if (id === "i-morgen") return [addDays(first, 1)];
  if (id === "gratis" || id === "for-boern") return daysFrom(first, WEEK);
  return weekendOf(first);
}

const keep = (id: LandingId | CategoryPage) => (e: Event): boolean =>
  !isLanding(id) ? inCategory(id, e) : id === "gratis" ? e.price.kind === "free" || e.analysis?.free === true : id === "for-boern" ? e.analysis?.forKids === true : true;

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

const EVENTS = "/begivenhed/";
/** An event's own page. The same title at the same place is one page with all its dates, so what is on every day or every week has one address that lasts. */
export function eventPagePath(e: Event): string {
  const title = e.title.toLowerCase().trim();
  const slug = title.replaceAll("æ", "ae").replaceAll("ø", "oe").replaceAll("å", "aa").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-+|-+$/g, "");
  const code = new Bun.CryptoHasher("sha256").update(`${title}|${e.placeId ?? ""}`).digest("hex").slice(0, 8);
  return `${EVENTS}${slug ? `${slug}-` : ""}${code}`;
}

function eventLd(city: City, e: Event, place: Place | undefined, lang: Lang): unknown | null {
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
      address: { "@type": "PostalAddress", streetAddress: place.address ?? place.name, addressLocality: city.words.da.name, addressCountry: "DK" },
      ...(place.point && { geo: { "@type": "GeoCoordinates", latitude: place.point.lat, longitude: place.point.lng } }),
    },
    ...(e.description && { description: e.description }),
    url: `${originOf(city)}${withLang(eventPagePath(e), lang)}`,
    ...(free && { isAccessibleForFree: true }),
    ...(offer && { offers: offer }),
  };
}

type Words = ReturnType<typeof words.da>;
const wordsOf = (city: City, lang: Lang): Words => words[lang](city.words[lang]);

type Shown = { day: string; event: Event; place: Place | undefined };

/** A few events to name in an answer: the first with a time from `from` on ("2026-12-11T13:05"), at different places. */
function examples(w: Words, shown: Shown[], from: string, n = 3): string {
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

function faq(city: City, id: LandingId | CategoryPage, shown: Shown[], lang: Lang, from: string): { q: string; a: string }[] {
  const w = wordsOf(city, lang);
  if (!isLanding(id)) {
    const today = shown.filter((s) => s.day === from.slice(0, 10));
    const next = shown.find((s) => s.event.start && s.day > from.slice(0, 10));
    const free = shown.filter((s) => keep("gratis")(s.event));
    return [
      { q: w.qCategory(id[lang].what), a: w.aCategory(today.length, examples(w, today, from), next ? `${next.event.title}, ${dateText(next.day, lang)} ${w.at(time(next.event.start)!, next.place?.name ?? "")}` : "") },
      { q: w.qCategoryFree, a: w.aFree(free.length, examples(w, free, from)) },
    ];
  }
  if (id === "gratis" || id === "for-boern") {
    const a = id === "gratis" ? w.aFree(shown.length, examples(w, shown, from)) : w.aKids(shown.length, examples(w, shown, from));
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
    { q: w.qWhat(when), a: w.aWhat(shown.length, top, examples(w, shown, from)) },
    { q: w.qFree(when), a: w.aFree(free.length, examples(w, free, from)) },
    { q: w.qKids(when), a: w.aKids(kids.length, examples(w, kids, from)) },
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
.cta + nav { margin-top: 32px; }
dl dt { margin-top: 16px; color: var(--ink); font-weight: 600; }
dl dd { margin: 4px 0 0; }`;

function document(city: City, p: { title: string; description: string; path: string; lang: Lang; ld: unknown; main: string; noindex?: boolean }): string {
  const origin = originOf(city);
  const url = `${origin}${withLang(p.path, p.lang)}`;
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
${p.noindex ? '<meta name="robots" content="noindex">\n' : ""}<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="da" href="${origin}${p.path}">
<link rel="alternate" hreflang="en" href="${origin}${withLang(p.path, "en")}">
<link rel="alternate" hreflang="x-default" href="${origin}${p.path}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="hvaskerder">
<meta property="og:locale" content="${p.lang === "en" ? "en_GB" : "da_DK"}">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${escapeHtml(p.title)}">
<meta property="og:description" content="${escapeHtml(p.description)}">
<meta property="og:image" content="${origin}/og.png?v=1">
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

const navHtml = (city: City, lang: Lang, id?: LandingId | CategoryPage) =>
  `<nav aria-label="hvaskerder"><ul>${LANDINGS.map((l) => `<li><a href="${withLang(`/${l}`, lang)}"${l === id ? ' aria-current="page"' : ""}>${wordsOf(city, lang)[l].short}</a></li>`).join("")}</ul></nav>`;

/** The links to the categories that have something on, at the foot of every page. */
const categoriesHtml = (city: City, categories: CategoryPage[], lang: Lang, id?: LandingId | CategoryPage) =>
  categories.length
    ? `<nav aria-label="${wordsOf(city, lang).categories}">
<h2>${wordsOf(city, lang).categories}</h2>
<ul>${categories.map((c) => `<li><a href="${withLang(`/${c.path}`, lang)}"${c === id ? ' aria-current="page"' : ""}>${escapeHtml(c[lang].kind)}</a></li>`).join("")}</ul>
</nav>`
    : "";

/** An event's price in words; null when nobody says it. */
const priceText = (w: Words, e: Event): string | null =>
  e.soldOut ? w.soldOut : e.price.kind === "free" || e.analysis?.free ? w.free : e.price.text;

/** A place's name and address; a source's address often begins with the place's name. */
const placeText = (p: Place): string => (p.address?.startsWith(p.name) ? p.address : [p.name, p.address].filter(Boolean).join(", "));

const timeText = (w: Words, e: Event): string => {
  const end = time(e.end);
  return e.start ? `${time(e.start)}${end ? `–${end}` : ""}` : w.noTime;
};

/** A landing's or a category's page from its days; a day that is not there (none of the 14) is left out. Its answers name events from `from` on. `categories`: those to link to. */
export function landingHtml(city: City, id: LandingId | CategoryPage, days: Day[], lang: Lang, from = "", categories: CategoryPage[] = []): string {
  const w = wordsOf(city, lang);
  const cats = labels[lang].categories as Record<string, string>;
  const path = `/${isLanding(id) ? id : id.path}`;
  const shownByDay = days.map((d) => {
    const places = new Map(d.places.map((p) => [p.id, p]));
    // by start; what has no time last
    const events = d.events.filter(keep(id)).sort((a, b) => (!a.start ? 1 : !b.start ? -1 : a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    return { day: d.day, shown: events.map((event): Shown => ({ day: d.day, event, place: event.placeId ? placeAs(event, places.get(event.placeId)) : undefined })) };
  });
  const shown = shownByDay.flatMap((d) => d.shown);
  const when = id === "i-dag" ? `${w.whenToday}, ${dateText(days[0]?.day ?? "", lang)}` : id === "i-morgen" ? `${w.whenTomorrow}, ${dateText(days[0]?.day ?? "", lang)}` : w.whenWeekend;
  const lead = !isLanding(id) ? w.leadCategory(id[lang].kind, shown.length, days.length) : id === "gratis" ? w.leadFree(shown.length) : id === "for-boern" ? w.leadKids(shown.length) : w.lead(shown.length, days.length ? when : "");
  const title = isLanding(id) ? labels[lang].landings[id](city.words[lang]) : titleOf(id, city, lang);
  const questions = faq(city, id, shown, lang, from);
  const item = (s: Shown) => {
    const e = s.event;
    const facts = [e.analysis ? cats[e.analysis.category] : null, priceText(w, e)].filter(Boolean).map((t) => escapeHtml(t!)).join(" · ");
    const place = s.place ? escapeHtml(placeText(s.place)) : "";
    return `<li class="event"><time${e.start ? ` datetime="${e.start}"` : ""}>${timeText(w, e)}</time><a class="title" href="${withLang(eventPagePath(e), lang)}">${escapeHtml(e.title)}</a>${place ? `<span>${place}</span>` : ""}${facts ? `<span>${facts}</span>` : ""}</li>`;
  };
  const sections = shownByDay
    .filter((d) => d.shown.length || days.length === 1)
    .map((d) => `<section>\n<h2>${escapeHtml(dateText(d.day, lang))}</h2>\n${d.shown.length ? `<ol>\n${d.shown.map(item).join("\n")}\n</ol>` : `<p>${w.none}</p>`}\n</section>`)
    .join("\n");
  const main = `<h1>${escapeHtml(title)}</h1>
<p class="lead">${escapeHtml(lead)}</p>
${navHtml(city, lang, id)}
${sections || `<p>${w.none}</p>`}
<a class="cta" href="${withLang("/", lang)}">${w.map}</a>
<section>
<h2>${w.faq}</h2>
<dl>
${questions.map((q) => `<dt>${escapeHtml(q.q)}</dt><dd>${escapeHtml(q.a)}</dd>`).join("\n")}
</dl>
</section>
${categoriesHtml(city, categories, lang, id)}`;
  const events = shown.map((s) => eventLd(city, s.event, s.place, lang)).filter(Boolean);
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": `${originOf(city)}${withLang(path, lang)}`, name: title, description: lead, inLanguage: lang, isPartOf: { "@type": "WebSite", name: "hvaskerder", url: `${originOf(city)}/` } },
      { "@type": "ItemList", numberOfItems: events.length, itemListElement: events.map((item, i) => ({ "@type": "ListItem", position: i + 1, item })) },
      { "@type": "FAQPage", mainEntity: questions.map((q) => ({ "@type": "Question", name: q.q, acceptedAnswer: { "@type": "Answer", text: q.a } })) },
    ],
  };
  // a category with nothing on, as Christmas markets in summer, is not for the search results until it has
  return document(city, { title, description: lead, path, lang, ld, main, noindex: !isLanding(id) && !shown.length });
}

/** An event's own page: its dates among the 14 days (`shown`, the first first), its place, price and text, and the way to it on the map. */
export function eventHtml(city: City, shown: Shown[], lang: Lang, categories: CategoryPage[] = []): string {
  const w = wordsOf(city, lang);
  const { day, event: e, place } = shown[0]!;
  const date = (s: Shown) => `${dateText(s.day, lang)}${s.event.start ? ` ${w.at(time(s.event.start)!, "")}` : ""}`;
  const text = (e.description ?? "").replace(/\s+/g, " ").trim();
  const told = [date(shown[0]!).replace(/^./, (c) => c.toUpperCase()), place && placeText(place), priceText(w, e)].filter(Boolean).join(" · ");
  const hosts = e.links.map((l) => `<li><a href="${escapeHtml(l.url)}" rel="noopener">${escapeHtml(w.more(new URL(l.url).hostname.replace(/^www\./, "")))}</a></li>`).join("");
  const price = priceText(w, e);
  // the narrowest page it is on: the kind's before the category's
  const own = categories.filter((c) => inCategory(c, e)).sort((a, b) => Number(!!b.sub) - Number(!!a.sub))[0];
  const main = `<h1>${escapeHtml(e.title)}</h1>
<p class="lead">${escapeHtml(told)}</p>
${text ? `<p>${escapeHtml(text)}</p>` : ""}
${own ? `<p><a href="${withLang(`/${own.path}`, lang)}">${escapeHtml(titleOf(own, city, lang))}</a></p>` : ""}
<h2>${w.when}</h2>
<ul>
${shown.map((s) => `<li><a href="${escapeHtml(withLang(eventPath(s.day, s.event), lang))}">${escapeHtml(dateText(s.day, lang))}</a>, <time${s.event.start ? ` datetime="${s.event.start}"` : ""}>${timeText(w, s.event)}</time></li>`).join("\n")}
</ul>
${place ? `<h2>${labels[lang].where}</h2>\n<p>${escapeHtml(placeText(place))}</p>` : ""}
${price ? `<h2>${w.price}</h2>\n<p>${escapeHtml(price)}</p>` : ""}
${hosts ? `<ul>${hosts}</ul>` : ""}
<a class="cta" href="${escapeHtml(withLang(eventPath(day, e), lang))}">${w.onMap}</a>
${navHtml(city, lang)}
${categoriesHtml(city, categories, lang)}`;
  const description = text ? `${told.replace(/\.$/, "")}. ${text}` : told;
  return document(city, {
    title: [e.title, place?.name].filter(Boolean).join(", "),
    description: description.length > 200 ? `${description.slice(0, 199).trimEnd()}…` : description,
    path: eventPagePath(e),
    lang,
    ld: { "@context": "https://schema.org", "@graph": shown.map((s) => eventLd(city, s.event, s.place, lang)).filter(Boolean) },
    main,
  });
}

/** For an event's address that is none of the 14 days' any more: a search engine's link outlives the event. */
const goneHtml = (city: City, path: string, lang: Lang, categories: CategoryPage[]) => {
  const w = wordsOf(city, lang);
  return document(city, { title: w.gone, description: w.goneLead, path, lang, ld: {}, noindex: true, main: `<h1>${w.gone}</h1>\n<p class="lead">${w.goneLead}</p>\n${navHtml(city, lang)}\n${categoriesHtml(city, categories, lang)}` });
};

export function robotsTxt(city: City): string {
  return ["User-agent: *", "Allow: /", "", `Sitemap: ${originOf(city)}/sitemap.xml`, ""].join("\n");
}

/** The front page, and each landing, category with something on and event's page (`more`, their paths), in both languages, each naming the pair. */
export function sitemapXml(city: City, more: string[] = []): string {
  const origin = originOf(city);
  const alternates = (p: string) =>
    (["da", "en", "x-default"] as const).map((h) => `<xhtml:link rel="alternate" hreflang="${h}" href="${origin}${escapeHtml(withLang(p, h === "en" ? "en" : "da"))}"/>`).join("");
  const entry = (loc: string, extra = "") => `  <url><loc>${origin}${escapeHtml(loc)}</loc><changefreq>hourly</changefreq>${extra}</url>`;
  const urls = [entry("/"), ...[...LANDINGS.map((l) => `/${l}`), ...more].flatMap((p) => [entry(p, alternates(p)), entry(withLang(p, "en"), alternates(p))])];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
}

/** The llms.txt convention (llmstxt.org): what the site is and where its readable pages are, for an agent deciding what to fetch. */
export function llmsTxt(city: City, categories: CategoryPage[] = []): string {
  const origin = originOf(city), divided = city.areas.features.length > 1;
  const page = (l: LandingId) => `- [${da.landings[l](city.words.da)}](${origin}/${l}) ([English](${origin}/${l}?lang=en): ${en.landings[l](city.words.en)})`;
  return [
    "# hvaskerder",
    "",
    `> ${wordsOf(city, "da").llms}`,
    "",
    `> ${wordsOf(city, "en").llms}`,
    "",
    "## Sider / Pages",
    "",
    ...LANDINGS.map(page),
    ...categories.map((c) => `- [${titleOf(c, city, "da")}](${origin}/${c.path}) ([English](${origin}/${c.path}?lang=en): ${titleOf(c, city, "en")})`),
    "",
    "## Kortet / The map",
    "",
    `- [hvaskerder](${origin}/): kortet med alle begivenheder, ${divided ? "filtre for dag, tid, kategori, gratis, for børn, for voksne og bydel" : "filtre for dag, tid, kategori, gratis, for børn og for voksne"} / the map with every event, filtered by day, time, category, free, for kids${divided ? ", for adults and area" : " and for adults"}`,
    "",
  ].join("\n");
}

/** The page itself for a shared event, ?d=<day>&e=<id>, with the event's title, its day, time and place in the head, for the preview a chat app shows of the link; null when it is not there. */
export function sharedHtml(city: City, html: string, day: Day, id: string): string | null {
  const e = day.events.find((x) => x.id === id);
  if (!e) return null;
  const place = e.venue ?? day.places.find((p) => p.id === e.placeId)?.name;
  const when = dateText(day.day, "da").replace(/^./, (c) => c.toUpperCase()) + (e.start ? ` kl. ${time(e.start)}` : "");
  // the event's own page is the one for a search engine
  return withHead(city, html, e.title, [when, place].filter(Boolean).join(" · "), eventPath(day.day, e))
    .replace(/(<link rel="canonical" href=")[^"]*/, (_, m: string) => m + originOf(city) + eventPagePath(e));
}

/** The same for a shared place, ?p=<id>: its name, and its address; null when it is not among the day's. */
export function sharedPlaceHtml(city: City, html: string, day: Day, id: string): string | null {
  const p = day.places.find((x) => x.id === id);
  if (!p) return null;
  return withHead(city, html, p.name || p.address || da.place, [`Begivenheder de næste ${DAYS} dage`, p.name && p.address].filter(Boolean).join(" · "), `/?p=${encodeURIComponent(p.id)}`);
}

function withHead(city: City, html: string, ...head: [title: string, description: string, path: string]): string {
  const [title, description, url] = [head[0], head[1], originOf(city) + head[2]].map(escapeHtml);
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title} · ${escapeHtml(da.title(city.words.da))}</title>`)
    .replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*/g, (_, m: string) => m + description)
    .replace(/(<meta property="og:title" content=")[^"]*/, (_, m: string) => m + title)
    .replace(/(<meta property="og:url" content=")[^"]*/, (_, m: string) => m + url);
}

/** `page`: the page as it is sent; `days`: a day as the page gets it (src/api). A day is read once for each of its versions. */
export function createShared(city: City, page: Asset, days: (day: string) => Asset | null, now: () => number = Date.now) {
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
      out = day && sharedHtml(city, html, day, e);
    } else if (p) {
      // the first of the 14 days it has something on
      for (const at of daysFrom(today(now()))) {
        const day = dayAt(at);
        if ((out = day && sharedPlaceHtml(city, html, day, p))) break;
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

/** All 14 days read, for the pages that need them all: an event's, a category's, the sitemap and llms.txt. */
interface Read {
  at: number;
  days: Day[];
  /** By the address of each event's page: its dates. */
  events: Map<string, Shown[]>;
  /** Those with something on. */
  categories: CategoryPage[];
  /** What has been made from it, by address and language. */
  made: Map<string, Asset>;
}
/** Reading all 14 takes a second or so when the store has changed: they are read again after this, or after a minute for an event that is not there. */
const READ_MS = 10 * 60_000;
const MISS_MS = 60_000;

const HTML = "text/html; charset=utf-8";
type Page = { page: Asset; headers: Record<string, string>; status?: number };

/** `days`: a day as the page gets it (src/api), null when it is none of the 14; without it there are no landings. */
export function createPages(city: City, days: ((day: string) => Asset | null) | undefined, now: () => number = Date.now) {
  const parse = (a: Asset) => JSON.parse(new TextDecoder().decode(a.body)) as Day;
  const robots = asset(robotsTxt(city), "text/plain; charset=utf-8", "public, max-age=3600");
  const kept = new Map<string, { etags: string; page: Asset }>();
  let last: Read | null = null;
  const read = (maxAge = READ_MS): Read => {
    // on a new day at once: yesterday's are over
    if (last && now() - last.at < maxAge && (!last.days.length || last.days[0]!.day >= today(now()))) return last;
    const all = days ? daysFrom(today(now())).map(days).filter((a): a is Asset => a !== null).map(parse) : [];
    const events = new Map<string, Shown[]>();
    for (const d of all) {
      const places = new Map(d.places.map((p) => [p.id, p]));
      for (const event of d.events) {
        const path = eventPagePath(event);
        const shown = events.get(path) ?? [];
        // one that goes on over midnight or for days is among each of their events under one id; one without a time has the same id on each of its dates
        if (!event.start || !shown.some((s) => s.event.id === event.id)) shown.push({ day: d.day, event, place: event.placeId ? placeAs(event, places.get(event.placeId)) : undefined });
        events.set(path, shown);
      }
    }
    for (const shown of events.values()) shown.sort((a, b) => (a.day + (a.event.start ?? "")).localeCompare(b.day + (b.event.start ?? "")));
    const categories = CATEGORIES.filter((c) => all.slice(0, c.days).some((d) => d.events.some((e) => inCategory(c, e))));
    return (last = { at: now(), days: all, events, categories, made: new Map() });
  };
  const from = (r: Read, key: string, make: () => Asset): Asset => {
    const have = r.made.get(key) ?? make();
    r.made.set(key, have);
    return have;
  };
  /** The page at `path`, with the headers it is sent with; null when there is none. */
  return (path: string, lang: Lang): Page | null => {
    if (path === "/robots.txt") return { page: robots, headers: {} };
    if (path === "/sitemap.xml") {
      const r = read();
      return { page: from(r, path, () => asset(sitemapXml(city, [...r.categories.map((c) => `/${c.path}`), ...r.events.keys()]), "application/xml; charset=utf-8", "public, max-age=3600")), headers: {} };
    }
    if (path === "/llms.txt") {
      const r = read();
      return { page: from(r, path, () => asset(llmsTxt(city, r.categories), "text/markdown; charset=utf-8", "public, max-age=3600")), headers: {} };
    }
    if (!days) return null;
    if (path.startsWith(EVENTS)) {
      let r = read();
      if (!r.events.has(path)) r = read(MISS_MS);
      // a place's id may be another on another day (its name, its address): the only page with the same title is the event's
      const same = r.events.has(path) ? [] : [...r.events.keys()].filter((p) => p.slice(0, -8) === path.slice(0, -8));
      const shown = r.events.get(path) ?? (same.length === 1 ? r.events.get(same[0]!) : undefined);
      if (!shown) return { page: asset(goneHtml(city, EVENTS, lang, r.categories), HTML, "no-cache"), headers: PAGE_HEADERS, status: 404 };
      // made each time: there are some 2,000 of them, each soon made
      return { page: asset(eventHtml(city, shown, lang, r.categories), HTML, "public, max-age=300"), headers: PAGE_HEADERS };
    }
    const category = CATEGORIES.find((c) => path === `/${c.path}`);
    if (category) {
      const r = read();
      return { page: from(r, `${path} ${lang}`, () => asset(landingHtml(city, category, r.days.slice(0, category.days), lang, copenhagen(now()), r.categories), HTML, "public, max-age=300")), headers: PAGE_HEADERS };
    }
    const id = LANDINGS.find((l) => path === `/${l}`);
    if (!id) return null;
    const sent = landingDays(id, today(now())).map(days).filter((a): a is Asset => a !== null);
    const { categories } = read();
    const etags = [...sent.map((a) => a.etag), ...categories.map((c) => c.path)].join(" ");
    const key = `${id} ${lang}`;
    const have = kept.get(key);
    if (have?.etags === etags) return { page: have.page, headers: PAGE_HEADERS };
    const page = asset(landingHtml(city, id, sent.map(parse), lang, copenhagen(now()), categories), HTML, "public, max-age=300");
    kept.set(key, { etags, page });
    return { page, headers: PAGE_HEADERS };
  };
}
