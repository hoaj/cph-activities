// Pure helpers that turn a card in Stengade's programme (its front page, a Squarespace events list) into the command's row.

export const VENUE = "Spillestedet Stengade";
export const ADDRESS = "Stengade 18, 2200 København N";
const ORIGIN = "https://www.stengade.dk";

export type Card = {
  href: string | null;
  title: string | null;
  cats: string[];
  calendarLink: string | null;
  dates: (string | null)[];
  clocks: (string | null)[];
  place: string | null;
  mapLink: string | null;
  lines: string[] | null;
  links: (string | null)[];
};

export type Row = {
  id: string;
  title: string;
  categories: string[];
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string | null;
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

const pad = (n: number) => String(n).padStart(2, "0");

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** `20261224T225900Z` as a date and time in Copenhagen; null when it is no real moment. */
function copenhagen(stamp: string): { date: string; time: string } | null {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(stamp);
  if (!m) return null;
  const at = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!));
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== `${m[1]}-${m[2]}-${m[3]}`) return null;
  const local = at.toLocaleString("sv-SE", { timeZone: "Europe/Copenhagen" });
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

/** A shown clock, `20:00` or `20.00`; null for anything else. */
export function clockOf(text: string | null): string | null {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec((text ?? "").trim());
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${pad(Number(m[1]))}:${m[2]}` : null;
}

/**
 * When the event starts and ends, in Copenhagen time. The card's Google Calendar link holds both in UTC,
 * so it comes first; without it, the first date and the 24-hour clocks the card shows.
 */
export function scheduleOf(card: Pick<Card, "calendarLink" | "dates" | "clocks">): { date: string; time: string | null; endTime: string | null } | null {
  const stamps = /dates=(\d{8}T\d{6}Z)(?:\/|%2F)(\d{8}T\d{6}Z)/i.exec(card.calendarLink ?? "");
  const start = stamps ? copenhagen(stamps[1]!) : null;
  const end = stamps ? copenhagen(stamps[2]!) : null;
  if (start && end) return { date: start.date, time: start.time, endTime: end.time };
  const date = card.dates.find((d): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && isRealDate(d));
  if (!date) return null;
  const clocks = card.clocks.map(clockOf);
  return { date, time: clocks[0] ?? null, endTime: clocks.length > 1 ? (clocks.at(-1) ?? null) : null };
}

// A status the venue puts before or after the title: "UDSOLGT – The Band", "The Band // AFLYST", "The Band (Sold out)",
// "The Band - Udskudt til 2028".
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|/]*|[-–—:!|/]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|/]+\s*|\s*[(\[]\s*)${WORD}(?:\s+(?:til|to|until)\s[^)\]]*)?\s*[)\]!.]*\s*$`, "iu");
// "Christmas flavor with Suntop Kru // Free Entry": what the title ends with is the price, not the name.
const FREE_PHRASE = String.raw`(?:free (?:entry|entrance|admission)|gratis (?:adgang|entr[eé])|fri (?:entr[eé]|adgang))`;
const FREE_SUFFIX = new RegExp(String.raw`\s*(?:\/\/|[-–—|])\s*${FREE_PHRASE}[.!]?\s*$`, "iu");
const FREE_LINE = new RegExp(String.raw`^${FREE_PHRASE}[.!]?$`, "iu");
const FREE_WORDS = new RegExp(FREE_PHRASE, "iu");

/** The title without its status words or its "// Free Entry", and what they said. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean; freeInTitle: boolean } {
  let title = raw.replace(/\s+/g, " ").trim();
  let soldOut: true | null = null;
  let cancelled = false;
  let freeInTitle = false;
  for (;;) {
    const free = FREE_SUFFIX.exec(title);
    if (free) {
      freeInTitle = true;
      title = title.slice(0, free.index).trim();
      continue;
    }
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (/^(?:udsolgt|sold)/i.test(m[1]!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled, freeInTitle };
}

// The excerpt's fixed lines: the link to the Facebook event and the one to the tickets.
const BOILERPLATE = /^(?:follow.*facebook.*|get your tickets?|buy tickets?|køb billet(?:ter)?)$/i;
const AMOUNT = /(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?\s*(?:kr\b\.?|dkk\b|,-)/i;

/** A ticket seller's link the card gives: Billetto's ticket picker as its event page. */
export function ticketOf(links: readonly (string | null)[]): string | null {
  const link = links.find((l) => !!l && /^https:\/\//.test(l) && !/facebook\.com|instagram\.com/i.test(l)) ?? null;
  const billetto = /^https:\/\/billetto\.dk\/e\/([^/?#]+)/i.exec(link ?? "");
  return billetto ? `https://billetto.dk/e/${billetto[1]}` : link;
}

/**
 * The price as the card states it. "Free Entry" (on a line of its own, or after the title) is free for all;
 * a free entry with a condition ("Free entry before 22") is not, and keeps its text. A card that only links
 * its tickets is paid, at a price the ticket seller's page has.
 */
export function priceOf(info: readonly string[], freeInTitle: boolean, ticketUrl: string | null): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const text = info.join("; ") || null;
  const amount = AMOUNT.exec(text ?? "")?.[1];
  if (amount) {
    const priceDKK = Number(amount.replace(/\./g, ""));
    return { priceDKK, free: priceDKK > 0 ? false : null, priceText: text };
  }
  if (info.some((l) => FREE_LINE.test(l)) || (freeInTitle && !info.some((l) => FREE_WORDS.test(l)))) return { priceDKK: 0, free: true, priceText: text ?? "Free Entry" };
  if (info.some((l) => FREE_WORDS.test(l))) return { priceDKK: null, free: null, priceText: text };
  return { priceDKK: null, free: ticketUrl ? false : null, priceText: text };
}

/** The postcode of the card's map link (`18 Stengade København, 2200 Denmark`), or null. */
export const postcodeOf = (mapLink: string | null): string | null => /,\s*(\d{4})\b/.exec(decodeURIComponent(mapLink ?? "").replace(/\+/g, " "))?.[1] ?? null;

/** Københavns and Frederiksberg Kommune: postcodes 1000-2450, 2500 Valby, 2700 Brønshøj and 2720 Vanløse. */
export const inKommuner = (postcode: string): boolean => {
  const n = Number(postcode);
  return (n >= 1000 && n <= 2450) || n === 2500 || n === 2700 || n === 2720;
};

// Only for members or volunteers: hvaskerder lists what is free or paid per time, never what takes a membership.
const MEMBERS = /\b(?:members? only|for members|kun for (?:medlemmer|frivillige)|medlemsfest|medlemsaften|medlemsmøde|frivilligfest|for frivillige|volunteers? only|for volunteers|crew ?party|crewfest)\b/i;
export const membersOnly = (title: string, lines: readonly string[]): boolean => MEMBERS.test([title, ...lines].join("\n"));

/** One card as a row; null for one with no readable link, date or title, which the command counts as unreadable. */
export function toRow(c: Card): Row | null {
  const path = /^\/show\/([^?#]+?)\/?$/.exec(c.href ?? "")?.[1];
  const when = scheduleOf(c);
  const { title, freeInTitle, ...status } = statusOf(c.title ?? "");
  if (!path || !when || !title) return null;
  const lines = (c.lines ?? []).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const info = lines.filter((l) => !BOILERPLATE.test(l));
  const ticketUrl = ticketOf(c.links);
  const q = decodeURIComponent((c.mapLink ?? "").replace(/^[^?]*\?q=/, "")).replace(/\+/g, " ").replace(/\s+Denmark\s*$/i, "").trim();
  const placeName = (c.place ?? "").replace(/\(map\)/i, "").replace(/\s+/g, " ").trim();
  const home = q ? /\bstengade\b/i.test(q) && postcodeOf(c.mapLink) === "2200" : !placeName || /stengade/i.test(placeName);
  return {
    // the item's own address on the site: one per showing, kept when the venue moves the date
    id: path.replace(/\//g, "-"),
    title,
    categories: c.cats.map((x) => x.trim()).filter(Boolean),
    date: when.date,
    time: when.time,
    endTime: when.endTime,
    venue: home ? VENUE : placeName || VENUE,
    address: home ? ADDRESS : q || null,
    area: "cph",
    ...priceOf(info, freeInTitle, ticketUrl),
    ...status,
    url: `${ORIGIN}/show/${path}`,
    ticketUrl,
    description: info.filter((l) => !FREE_WORDS.test(l) && !AMOUNT.test(l)).join("\n") || null,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(cards: readonly Card[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const card of cards) {
    const row = toRow(card);
    if (!row) {
      // A card dated outside the period says nothing about it.
      const date = scheduleOf(card)?.date;
      if (!date || (date >= sel.from && date <= sel.to)) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    // Outside Københavns and Frederiksberg Kommune, or only for members or volunteers: no row.
    const postcode = postcodeOf(card.mapLink);
    if (postcode && !inKommuner(postcode)) continue;
    if (membersOnly(row.title, card.lines ?? [])) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.categories.join(" ")} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Spillestedet Stengade (stengade.dk)",
    total: rows.length,
    // The programme is of upcoming events, and moves one to its past list once it is over.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
