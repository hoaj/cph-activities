// Pure helpers that turn an event in Nordhus's events list, and its own page, into the command's row.

export const VENUE = "Nordhus";
export const ADDRESS = "Århusgade 124A, 2150 Nordhavn";
export const ORIGIN = "https://nordhus.dk";

/** One event as the events list shows it. */
export type Listed = { url: string | null; tags: string[]; categories: string[]; title: string | null; subtitle: string | null };
/** What the event's own page adds. */
export type Page = {
  shortlink: string | null;
  tags: string[];
  info: string[];
  excerpt: string[] | null;
  detail: string[] | null;
  cta: { href: string | null; text: string | null }[];
};

export type Row = {
  id: string;
  title: string;
  categories: string[];
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string;
  area: "cph";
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

export const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

// A status the house puts before or after the title, or in a tag: "UDSOLGT – Sinne Eeg", "Sinne Eeg (AFLYST)".
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*|\s*[(\[]\s*)${WORD}\s*[)\]!.]*\s*$`, "iu");
const STATUS_TAG = new RegExp(String.raw`^${WORD}[!.]*$`, "iu");
const isSoldOut = (word: string) => /^(?:udsolgt|sold)/i.test(word);

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw.replace(/\s+/g, " ").trim();
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (isSoldOut(m[1]!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

const DAY = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;
/** `13.01.2027` as 2027-01-13; null for anything else. */
export function dateOf(text: string | null | undefined): string | null {
  const m = DAY.exec(text?.trim() ?? "");
  const iso = m ? `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}` : "";
  return isRealDate(iso) ? iso : null;
}

/** `19:30` as 19:30; null for anything else (`14.01` in a tag is a day without its year, not a time). */
export function timeOf(text: string | null | undefined): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text?.trim() ?? "");
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1]!.padStart(2, "0")}:${m[2]}` : null;
}

/** The day an event's tags give: a date, null for a standing offer that shows none (the long-table dinner), "unreadable" for one that cannot be read. */
export function dayOf(tags: readonly string[]): string | null | "unreadable" {
  const dated = tags.filter((t) => /\d{1,2}\s*[./-]\s*\d{1,2}/.test(t) && !timeOf(t));
  if (dated.length === 0) return null;
  const days = [...new Set(dated.map(dateOf))];
  return days.length === 1 && days[0] ? days[0] : "unreadable";
}

/**
 * The price a tag or the page's "pris" line shows: `175 DKK` (and a bare `295`, which the tags show too) is the ticket's,
 * `GRATIS` is free for all who come. Free only when the text is that word alone: one with a condition is the text's.
 */
export function priceOf(text: string | null | undefined): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const priceText = (text ?? "").replace(/^pris\s*:?\s*/i, "").replace(/\s+/g, " ").trim() || null;
  const amount = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2}|,-)?\s*(?:kr\.?|dkk)?$/i.exec(priceText ?? "")?.[1];
  if (amount) {
    const priceDKK = Number(amount.replace(/\./g, ""));
    return { priceDKK, free: priceDKK === 0 ? true : false, priceText };
  }
  const free = /^gratis[.!]?$/i.test(priceText ?? "");
  return { priceDKK: free ? 0 : null, free: free || null, priceText };
}

// What the house would say of an evening only its members may come to (Nordhus has none so far); a member's discount
// on a ticket is no such evening.
const MEMBERS_ONLY = /(?<!\p{L})(?:kun for (?:vores )?medlemmer|kun medlemmer|medlemsarrangement|kræver medlemskab|members[\s-]only|only for members)(?!\p{L})/iu;

// One evening of a course sold as a whole ("en række på tre workshops", "125 kr. for ... tre gange workshop"): no one
// can come, or pay, for that evening alone. A single workshop held on several dates is not that.
const COURSE = /(?<!\p{L})(?:række på (?:\d+|to|tre|fire|fem|seks|syv|otte) workshops|(?:\d+|to|tre|fire|fem|seks|syv|otte) gange workshop)(?!\p{L})/iu;

/** The event's slug in its page's URL on nordhus.dk; null for another link. */
export function slugOf(url: string | null | undefined): string | null {
  const m = /^https:\/\/nordhus\.dk\/(?:en\/)?event\/([^/?#]+)\/?$/.exec(url?.trim() ?? "");
  return m?.[1] ?? null;
}

/** What the events list says of one event before its page is read; null for one it cannot place (counted as unreadable) or a standing offer. */
export function listedOf(e: Listed): { slug: string; date: string; time: string | null; title: string; soldOut: true | null; cancelled: boolean } | null | "unreadable" {
  const day = dayOf(e.tags);
  if (day === null) return null;
  const slug = slugOf(e.url);
  const status = statusOf(e.title ?? "");
  if (day === "unreadable" || !slug || !status.title) return "unreadable";
  const word = e.tags.map((t) => STATUS_TAG.exec(t.trim())?.[1]).find(Boolean);
  return {
    slug,
    date: day,
    time: e.tags.map(timeOf).find(Boolean) ?? null,
    title: status.title,
    soldOut: status.soldOut ?? (word && isSoldOut(word) ? true : null),
    cancelled: status.cancelled || (!!word && !isSoldOut(word)),
  };
}

/** The event's ticket link: the page's first button, passing over the one for the long-table dinner beside the event. */
function ticketOf(cta: Page["cta"], title: string): string | null {
  const dinner = /langbordsmiddag/i.test(title);
  const link = cta.find((c) => /^https:\/\//.test(c.href ?? "") && (dinner || !/langbordsmiddag/i.test(c.text ?? "")));
  return link?.href ?? null;
}

const lines = (...parts: (string | null | readonly string[] | undefined)[]) => {
  const out: string[] = [];
  for (const part of parts.flat()) {
    const line = (part ?? "").replace(/\s+/g, " ").trim();
    if (line && !out.includes(line)) out.push(line);
  }
  return out;
};

/** One event, from the list and its page, as a row; null for one only its members may come to, or one evening of a course sold as a whole. */
export function toRow(listed: NonNullable<Exclude<ReturnType<typeof listedOf>, "unreadable">>, e: Listed, page: Page): Row | null {
  const description = lines(e.subtitle, page.detail, page.excerpt);
  const text = [...description, ...page.info].join("\n");
  if (MEMBERS_ONLY.test(text) || COURSE.test(text)) return null;
  // the page's "pris 125 DKK" (or "gratis") line, else the list's price tag
  const info = page.info.find((l) => /^(?:pris|gratis)(?!\p{L})/iu.test(l.trim()));
  const tag = [...e.tags, ...page.tags].find((t) => priceOf(t).priceDKK !== null && !timeOf(t) && !dateOf(t));
  const soldOut = listed.soldOut ?? (page.cta.some((c) => /udsolgt|sold out/i.test(c.text ?? "")) || page.tags.some((t) => /^udsolgt/i.test(t.trim())) ? true : null);
  const pageId = /[?&]p=(\d+)/.exec(page.shortlink ?? "")?.[1];
  return {
    // the post's own id: each showing of an event is a post of its own on the site
    id: pageId ?? listed.slug,
    title: listed.title,
    categories: e.categories.map((c) => c.replace(/\s+/g, " ").trim()).filter(Boolean),
    date: listed.date,
    time: listed.time,
    endTime: null,
    venue: VENUE,
    address: ADDRESS,
    area: "cph",
    ...priceOf(info ?? tag ?? null),
    soldOut,
    cancelled: listed.cancelled,
    url: `${ORIGIN}/event/${listed.slug}/`,
    ticketUrl: ticketOf(page.cta, listed.title),
    description: description.join("\n") || null,
  };
}
