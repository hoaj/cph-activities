// Pure helpers that turn an event in Grundtvigsk Forum's calendar, and its own page, into the command's row.

export const ORIGIN = "https://grundtvigskforum.dk";
export const VENUE = "Vartov";
export const ADDRESS = "Farvergade 27, 1463 København K";

type Text = string | null | undefined;
/** An event in the list: a day and a month, no year. */
export type Item = { url: string; title: string; day: string | null };
/** An event's own page. */
export type Page = {
  title: string;
  day: string;
  hours: string | null;
  place: string[] | null;
  ticketLabel: string | null;
  ticketUrl: string | null;
  texts: { lines: string[] }[];
  links: { label: string | null; href: string }[];
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string | null;
  area: "kbh";
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const DAY_MS = 24 * 3600_000;
const plus = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);
const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** The last part of an event page's address, decoded: the event's id. Null for any other address. */
export function slugOf(url: Text): string | null {
  const slug = /^https:\/\/grundtvigskforum\.dk\/kalender\/([^/?#]+)\/?$/.exec(url ?? "")?.[1];
  try {
    return slug ? decodeURIComponent(slug) : null;
  } catch {
    return null;
  }
}

/** `13/1` as the first such date from `after` on; null for anything else. */
function nextDate(day: Text, after: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})(?!\d)/.exec(day?.trim() ?? "");
  if (!m) return null;
  const year = Number(after.slice(0, 4));
  // 29/2 may be years away
  for (let y = year; y <= year + 4; y++) {
    const iso = `${y}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
    if (isRealDate(iso) && iso >= after) return iso;
  }
  return null;
}

/**
 * The dates of the list's days, which name no year. The list is of coming events, soonest first, so each is the next
 * such day; one of the last 60 days is an event that began then and still runs. A day more than a month before the ones
 * above it in the list is a year later.
 */
export function datesOf(days: readonly Text[], today: string): (string | null)[] {
  const since = plus(today, -60);
  let last = since;
  return days.map((day) => {
    const near = nextDate(day, since);
    const date = near && daysBetween(near, last) > 30 ? nextDate(day, last) : near;
    if (date && date > last) last = date;
    return date;
  });
}

/** `17:00 – 19:00`, or a start alone, as its start and its end. */
export function hoursOf(text: Text): { time: string | null; endTime: string | null } {
  const m = /^(?:kl\.?\s*)?(\d{1,2})[.:](\d{2})(?:\s*[-–]\s*(\d{1,2})[.:](\d{2}))?$/i.exec(text?.trim() ?? "");
  const at = (h: string | undefined, min: string | undefined) => (h && min && Number(h) < 24 && Number(min) < 60 ? `${h.padStart(2, "0")}:${min}` : null);
  return { time: at(m?.[1], m?.[2]), endTime: at(m?.[3], m?.[4]) };
}

// A status before or after the title: "UDSOLGT: Folkedans", "Folkedans – AFLYST", or in capitals with no mark beside it.
const WORD = String.raw`(udsolgt|aflyst|udskudt)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");
const CAPITALS = /^(UDSOLGT|AFLYST|UDSKUDT)\s+|\s+(UDSOLGT|AFLYST|UDSKUDT)[\s!.]*$/u;
/** A line of the text that says it: "UDSOLGT", "Arrangementet er desværre aflyst". */
const STATUS_LINE = new RegExp(String.raw`^(?:obs\s*[:!.]*\s*)?(?:\p{L}+\s+er\s+)?(?:desværre\s+)?${WORD}`, "iu");

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw;
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title) ?? CAPITALS.exec(title);
    if (!m) break;
    if (/^udsolgt/i.test((m[1] ?? m[2])!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

/** A line that begins with "ENTRÉ", "Entre:" or "Pris". */
const PRICE_LINE = /^(?:entr[eéè]|pris(?:en|er|\(er\))?)(?!\p{L})/iu;
const AMOUNT = /(?<!\d(?:\s?[-–/]\s?|[.,\s])?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?\s*(?:kr(?:oner)?\b|dkk\b|,-)/i;
/** Whose price it is when it is not everybody's. */
const REDUCED = /(?<!ikke-)medlem|studerende|(?<!over )\bunder \d+/iu;
/** A ticket for a whole series, never the price of one evening. */
const PASS = /partout/iu;
/** Free, and not only for some: "fri entré for medlemmer" is not. */
const FREE = /(?<!\p{L})(?:fri entr[eéè]|entr[eéè]\s*:?\s*(?:gratis|fri)|gratis (?:entr[eéè]|adgang|arrangement)|arrangementet er gratis)(?!\p{L})(?!\s+(?:for|til)\s+(?!alle))/iu;
const SENTENCES = /(?<=[.!?])\s+(?=\p{Lu})/u;
const BUY_HERE = /\s*(?:køb|find|bestil) billet(?:ter)? her\s*\.?/giu;

/**
 * The price from the text's own lines. `ENTRÉ: 60 kr.` and, below it, `40 kr. for studerende og medlemmer` is 60: the
 * price of one who is neither. Free for some (`Gratis for unge under 25 år`) is not free: `free` is null, the text says it.
 */
export function priceOf(lines: readonly string[]): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const at = lines.findIndex((l) => PRICE_LINE.test(l));
  if (at >= 0) {
    const found = [lines[at]!];
    // the prices go on for a line or two, or stand below a heading of their own
    for (const l of lines.slice(at + 1, at + 3)) {
      if (!AMOUNT.test(l) || l.length > 160) break;
      found.push(l);
    }
    const clauses = found.flatMap((l) => l.split(/\/|;|,\s|(?<=\.)\s+(?=\p{Lu})|(?<=kr\.?)\s*(?=\([^)]*\d\s*kr)/u));
    const amount = clauses.filter((c) => !REDUCED.test(c) && !PASS.test(c)).map((c) => AMOUNT.exec(c)?.[1]).find(Boolean);
    const priceText = found.map((l) => l.replace(BUY_HERE, "").split(SENTENCES).filter((x) => !x.includes("@")).join(" ").trim()).filter(Boolean).join(" / ") || null;
    if (amount) {
      const priceDKK = Number(amount.replace(/\./g, ""));
      return { priceDKK, free: priceDKK > 0 && !/gratis for|fri entr[eéè]/iu.test(priceText ?? "") ? false : null, priceText };
    }
    if (found.some((l) => AMOUNT.test(l))) return { priceDKK: null, free: null, priceText };
  }
  const sentences = lines.flatMap((l) => l.split(SENTENCES));
  const free = sentences.find((s) => FREE.test(s) && !REDUCED.test(s));
  if (free) return { priceDKK: 0, free: true, priceText: free };
  return { priceDKK: null, free: null, priceText: at >= 0 ? lines[at]! : null };
}

/** In Københavns or Frederiksberg Kommune, by the postcode. */
export const inKommunerne = (postcode: number) => (postcode >= 1000 && postcode <= 2450) || [2500, 2700, 2720].includes(postcode);

/**
 * `Store Sal – Vartov` over `Farvergade 27H 1. sal, 1463 København K`, or both on one line, as the venue and the address.
 * Vartov is one house: its entrances (27A, 27H) are written `Farvergade 27, opgang H`. "outside" for a place outside the
 * two municipalities, null when the text does not say where it is.
 */
export function placeOf(lines: readonly string[] | null): { venue: string; address: string | null } | "outside" | null {
  const text = (lines ?? []).join(", ");
  if (!text) return { venue: VENUE, address: ADDRESS };
  const postcode = /(?<!\d)(\d{4})\s+\p{Lu}/u.exec(text)?.[1];
  if (postcode && !inKommunerne(Number(postcode))) return "outside";
  const own = /vartov|farvergade 27/i.test(text);
  if (!postcode && !own && !/københavn|frederiksberg/i.test(text)) return null;
  const [first, ...rest] = text.split(/,\s*/);
  const named = !/\d/.test(first!);
  const address = (named ? rest : [first!, ...rest]).join(", ").replace(/(Farvergade 27)\s?([A-Z])(?!\p{L}),?/u, "$1, opgang $2,");
  // a street with its number and a postcode, or Vartov's own
  return { venue: named ? first! : VENUE, address: postcode && /\p{L} \d.*,/u.test(address) ? address : own ? ADDRESS : address || null };
}

/** Members' business, which is not for hvaskerder: only what is free or paid per time. */
const MEMBERS_TITLE = /generalforsamling|medlemsm[øo]de|medlemsaften/iu;
const MEMBERS_TEXT = /(?:kun|forbeholdt) (?:for |åben for )?medlemmer|kræver (?:et )?medlemskab/iu;
/** One ticket for the whole series. A series that also sells one evening at a time says "enkeltbillet", or has a price beside the partoutbillet's. */
const SERIES = /billet\p{L}* gælder (?:til |for )?alle|gælder (?:til |for )?alle (?:\p{L}+ )?(?:foredrag|forelæsninger|gange|aftener)|ikke købes enkeltvist?|partoutbillet til alle/iu;

export const forMembers = (title: string): boolean => MEMBERS_TITLE.test(title);

/** The text keeps the event to members. "60 kr. kun for medlemmer" beside another price, or a discount only for members, does not. */
const membersOnly = (lines: readonly string[], priceDKK: number | null): boolean =>
  lines.flatMap((l) => l.split(SENTENCES)).flatMap((s) => s.split("/")).some((s) => MEMBERS_TEXT.test(s) && !/rabat|medlemspris/iu.test(s) && !(priceDKK && AMOUNT.test(s)));

/** The event as a row; "out" for one that is not for the map (members only, a series sold as one, outside the municipalities); null when it cannot be read. */
export function toRow(item: Item, date: string, page: Page): Row | "out" | null {
  const slug = slugOf(item.url);
  const { title, ...said } = statusOf(page.title);
  const day = /^(\d{1,2}\/\d{1,2})(?:\s*[-–]\s*(\d{1,2}\/\d{1,2}))?$/.exec(page.day);
  const lines = page.texts.flatMap((t) => t.lines);
  const text = lines.join("\n");
  if (!slug || !title || !day || nextDate(day[1], date) !== date) return null;
  const price = priceOf(lines);
  if (forMembers(title) || membersOnly(lines, price.priceDKK)) return "out";
  // "13/4 – 18/5": a series over weeks, on days only its text names. A long weekend is a row on its first day.
  const lastDay = day[2] ? nextDate(day[2], date) : date;
  if (!lastDay || daysBetween(date, lastDay) > 2 || (SERIES.test(text) && !/enkeltbillet/i.test(text) && !(PASS.test(text) && price.priceDKK))) return "out";
  const place = placeOf(page.place);
  if (place === "outside") return "out";
  if (!place) return null;
  const status = lines.map((l) => STATUS_LINE.exec(l)?.[1]?.toLowerCase());
  const link = page.ticketUrl ?? page.links.find((l) => /(?<!mad)billet/i.test(l.label ?? ""))?.href;
  return {
    id: slug,
    title,
    date,
    ...hoursOf(page.hours),
    ...place,
    area: "kbh",
    ...price,
    soldOut: said.soldOut || /udsolgt/i.test(page.ticketLabel ?? "") || status.includes("udsolgt") || null,
    cancelled: said.cancelled || status.includes("aflyst") || status.includes("udskudt"),
    url: `${ORIGIN}/kalender/${encodeURIComponent(slug)}`,
    ticketUrl: link?.startsWith("https://") && URL.canParse(link) ? new URL(link).href : null,
    description: text || null,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

/** The rows asked for. `unreadable` counts what could not be read, `cut` says that part of the calendar was not. */
export function selectEvents(rows: readonly Row[], missing: { unreadable: number; cut: boolean }, sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const found = rows
    .filter((r) => (sel.includeCancelled || !r.cancelled) && words.every((w) => fold(`${r.title} ${r.description ?? ""}`).includes(w)))
    .sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Vartov – Grundtvigsk Forum (grundtvigskforum.dk)",
    total: found.length,
    // The calendar is of coming events, and may drop today's once they are over.
    complete: sel.from > sel.today && missing.unreadable === 0 && !missing.cut && found.length <= sel.limit,
    unreadable: missing.unreadable,
    events: found.slice(0, sel.limit),
  };
}
