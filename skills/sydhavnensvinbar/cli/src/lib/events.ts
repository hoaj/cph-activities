// Pure helpers that turn a product of the wine bar's shop into its showings. The shop has no calendar:
// an event is a product, and its day is written in the product's options («Onsdag 27.jan.»,
// «29/12 kl.13:00»), its title («… – 26. januar 2027 kl. 18») or its text.

export const ORIGIN = "https://sydhavnensvinbar.dk";

/** The house's own places. `street` is how an event's text gives the address, `name` how an option names the place. */
const PLACES = [
  { venue: "Sydhavnens Vinbar", address: "Borgbjergsvej 52, 2450 København SV", street: /borgbjergsvej\s+52(?!\d)/i, name: /sydhavnens vinbar/i },
  { venue: "Minibaren", address: "Borgbjergsvej 54, 2450 København SV", street: /borgbjergsvej\s+54(?!\d)/i, name: /minibaren/i },
  { venue: "Cellar4", address: "Badstuestræde 4, 1209 København K", street: /badstuestræde\s+4(?!\d)/i, name: /cellar\s*4/i },
] as const;

export type Offer = { offer_id: number; title: string; price: number; in_stock: boolean };
/** A product of the events collection. `product_id` is its handle, `description` its text as HTML. */
export type Product = { product_id: string; title: string; description: string | null; offers: Offer[] };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/** The lines of a text in HTML: split at blocks and `<br>`, tags dropped, entities decoded, empty lines left out. */
export function linesOf(html: string | null): string[] {
  return (html ?? "")
    .replace(/\s+/g, " ")
    .replace(/<(?:br|\/?(?:p|div|h[1-6]|ul|ol|li|table|tr|blockquote))(?:\s[^>]*)?\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (m, dec, hex, name) => (name ? (ENTITIES[name.toLowerCase()] ?? m) : String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16))))
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const MONTH = "jan(?:uar)?|feb(?:ruar)?|mar(?:ts)?|apr(?:il)?|maj|juni?|juli?|aug(?:ust)?|sep(?:t(?:ember)?)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const NAMED = `(?<![\\d.,/])(\\d{1,2})\\.?\\s*(${MONTH})(?!\\p{L})\\.?(?:\\s*(\\d{4})(?!\\d))?`;
const SLASHED = `(?<![\\d/])(\\d{1,2})/(\\d{1,2})(?:[-/](\\d{4}|\\d{2})(?![.:]?\\d))?(?![\\d/])`;
/** «29.12.2026», and «29.12» only before «kl»: alone it may be a clock. */
const DOTTED = "(?<![\\d.:/])(\\d{1,2})\\.(\\d{1,2})(?:\\.(\\d{4}|\\d{2})(?!\\d)|\\.?(?=\\s*kl(?!\\p{L})))";
/** «29.» of «29. & 30. december», «29» of «29-30/12»: a day before the one that carries the month. */
const LEAD = "(?<!\\d)\\d{1,2}(?:\\.?[-–]|\\.\\s*[-–,]\\s*|\\.?\\s*(?:&|\\+|og|til|eller)\\s*)";
const WEEKDAYS = ["søn", "man", "tir", "ons", "tor", "fre", "lør"];
const WEEKDAY = "(søn|man|tirs?|ons|tors?|fre|lør)(?:dag)?";
const CLOCK = "(?<!\\p{L})kl\\.?\\s*(\\d{1,2})(?:[.:](\\d{2}))?(?!\\d)";

type Day = { day: number; month: number; year: number | null; weekday: number | null; several: boolean };

/** The days a text names; `numbers`: also those without a month's name («29/12»). `several`: it names a day before this one without a month («29-30/12»), which is not in the list. */
function daysIn(text: string, numbers: boolean): Day[] {
  const days: Day[] = [];
  for (const [re, named] of [[NAMED, true], ...(numbers ? ([[SLASHED, false], [DOTTED, false]] as const) : [])] as const) {
    for (const m of text.matchAll(new RegExp(re, "giu"))) {
      const before = text.slice(0, m.index);
      const w = new RegExp(`(?<!\\p{L})${WEEKDAY}\\.?\\s*(?:d\\.|den)?\\s*$`, "iu").exec(before)?.[1];
      days.push({
        day: Number(m[1]),
        month: named ? MONTHS.indexOf(m[2]!.toLowerCase().slice(0, 3)) + 1 : Number(m[2]),
        year: m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : null,
        weekday: w ? WEEKDAYS.indexOf(w.toLowerCase().slice(0, 3)) : null,
        several: new RegExp(`${LEAD}$`, "iu").test(before),
      });
    }
  }
  return days;
}

const DAY_MS = 86_400_000;
/**
 * The day as YYYY-MM-DD. Without a year, a weekday tells it: the one year from seven months back to a
 * year ahead where the day falls on it. With neither, the day is from three months back to nine months
 * ahead, so a day just gone is not read as next year's. Null when there is no such day.
 */
function resolve(d: Day, today: string): string | null {
  const now = Date.parse(`${today}T12:00:00Z`);
  const near = (from: number, to: number) => (iso: string) => {
    const days = (Date.parse(`${iso}T12:00:00Z`) - now) / DAY_MS;
    return days >= from && days <= to;
  };
  const year = Number(today.slice(0, 4));
  const isos = (d.year ? [d.year] : [year - 1, year, year + 1])
    .map((y) => `${y}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`)
    .filter(isRealDate)
    .filter((iso) => d.weekday === null || new Date(`${iso}T12:00:00Z`).getUTCDay() === d.weekday);
  if (d.year) return isos[0] ?? null;
  return isos.find(d.weekday === null ? near(-90, 275) : near(-210, 365)) ?? null;
}

/** The one day a text names; undefined when it names none, null when it names several or one that cannot be read. */
export function dateOf(text: string, today: string, numbers = true): string | null | undefined {
  const days = daysIn(text, numbers);
  if (!days.length) return undefined;
  if (days.some((d) => d.several)) return null;
  const isos = new Set(days.map((d) => resolve(d, today)));
  return isos.size === 1 ? [...isos][0]! : null;
}

/** The collection also sells gift cards: they name no day. */
export const isGiftCard = (p: Product, today: string): boolean =>
  /gavekort/i.test(`${p.title} ${p.product_id}`) && [p.title, ...p.offers.map((o) => o.title)].every((t) => dateOf(t, today) === undefined);

const clock = (h: string, m = "00"): string | null => (Number(h) < 24 && Number(m) < 60 ? `${h.padStart(2, "0")}:${m}` : null);

/** The start in «kl. 18», «kl.13:00», «Kl. 18.00 på de valgte onsdage»; null when the text lists several («kl. 13.00, 16.30 & 20.00»). */
export function timeOf(text: string): string | null {
  const m = new RegExp(CLOCK, "iu").exec(text);
  if (!m || /^\s*(?:,|&|og|eller)\s*(?:kl\.?\s*)?\d{1,2}[.:]\d{2}/i.test(text.slice(m.index + m[0].length))) return null;
  return clock(m[1]!, m[2]);
}

/** An option's start may stand without «kl.»: «29/12 13:00». */
function optionTime(text: string): string | null {
  const m = /(?<![\d.:/])(\d{1,2})[.:](\d{2})(?!\d)/.exec(text.replace(new RegExp(`${SLASHED}|${DOTTED}`, "giu"), " "));
  return timeOf(text) ?? (m ? clock(m[1]!, m[2]) : null);
}

/** The title without emoji, and without the day, the clock and «Vælg seating», which the row gives on its own. */
export function plainTitle(title: string): string {
  const day = new RegExp(`(?:(?<!\\p{L})${WEEKDAY}\\.?\\s+)?(?:(?<!\\p{L})(?:d\\.|den)\\s*)?(?:${LEAD})?(?:${NAMED}|${SLASHED}|${DOTTED})`, "giu");
  const hours = new RegExp(`(?:(?<!\\p{L})fra\\s+)?${CLOCK}(?:[-–]\\d{1,2}(?:[.:]\\d{2})?)?`, "giu");
  const parts = title
    .replace(/[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, " ")
    .split(/\s+[-–—]\s*|[–—]\s+/u)
    .filter((part) => !/^\s*(?:vælg|nye? dato)/iu.test(part))
    .map((part) => part.replace(day, " ").replace(hours, " ").replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").replace(/^[\s,;:&+]+|[\s,;:&+]+$/g, ""))
    .filter((part) => /\p{L}/u.test(part));
  return parts.join(" – ") || title.trim();
}

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  venue: string;
  address: string;
  area: "kbh";
  priceDKK: number;
  soldOut: boolean;
  cancelled: boolean;
  description: string | null;
  url: string;
  ticketUrl: string;
};

/** The start in the first line that gives a clock. */
const firstTime = (lines: readonly string[]): string | null => {
  const line = lines.find((l) => new RegExp(CLOCK, "iu").test(l));
  return line === undefined ? null : timeOf(line);
};

/** A product's showings as rows, and how many of its options name no day that can be read. */
export function rowsOf(p: Product, today: string): { rows: Row[]; unreadable: number } {
  const lines = linesOf(p.description);
  const text = lines.join("\n");
  const titleDay = dateOf(p.title, today);
  // The text may hold fractions («1/2 flaske»), so a day there must name its month. One that names several
  // days (a deadline, another evening) does not say which is the event's.
  const ownDay = titleDay === undefined ? dateOf(text, today, false) : titleDay;
  // The place the title names («hos Cellar4»), else the address that comes first in the text, the wine bar's own when it gives none.
  const at = (re: RegExp) => text.search(re) + 1 || Infinity;
  const titlePlace = PLACES.find((pl) => new RegExp(`(?<!\\p{L})(?:hos|i|på)\\s+(?:${pl.name.source})`, "iu").test(p.title));
  const ownPlace = titlePlace ?? PLACES.reduce<(typeof PLACES)[number]>((a, b) => (at(b.street) < at(a.street) ? b : a), PLACES[0]);

  let unreadable = 0;
  // Options that share a day, a start and a place are one showing: «2 personer» and «4 personer».
  const showings = new Map<string, { date: string; time: string | null; place: (typeof PLACES)[number]; offers: Offer[] }>();
  for (const o of p.offers) {
    const named = dateOf(o.title, today);
    const date = named === undefined ? ownDay : named;
    if (!date) {
      unreadable++;
      continue;
    }
    const time = optionTime(o.title) ?? timeOf(p.title) ?? firstTime(lines);
    const place = PLACES.find((pl) => pl.name.test(o.title)) ?? ownPlace;
    const key = `${date} ${time} ${place.venue}`;
    const same = showings.get(key);
    if (same) same.offers.push(o);
    else showings.set(key, { date, time, place, offers: [o] });
  }

  const url = `${ORIGIN}/products/${encodeURIComponent(p.product_id)}`;
  const rows = [...showings.values()].map(({ date, time, place, offers }): Row => {
    const open = offers.find((o) => o.in_stock);
    return {
      id: String(offers[0]!.offer_id),
      title: plainTitle(p.title),
      date,
      time,
      venue: place.venue,
      address: place.address,
      area: "kbh",
      priceDKK: Math.min(...offers.map((o) => o.price)),
      soldOut: !open,
      cancelled: /(?<!\p{L})aflys(?:t|es)(?!\p{L})/iu.test([p.title, ...offers.map((o) => o.title)].join("\n")),
      description: text || null,
      url,
      ticketUrl: `${url}?variant=${(open ?? offers[0]!).offer_id}`,
    };
  });
  return { rows, unreadable };
}
