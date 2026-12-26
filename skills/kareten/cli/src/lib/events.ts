// Pure helpers that turn a card of Kareten's calendar, and the event's own page, into the command's row.

export const VENUE = "Restaurant Kareten";
/** The cellar bar under the restaurant, where the stand-up and bingo nights are: named when the event's text says so. */
export const BAR = "Kellervenner (Restaurant Kareten)";
export const ADDRESS = "Hollænderdybet 1, 2300 København S";

type Text = string | null | undefined;
/** A card on /da/kalender/, as the HTML Operation picks it. */
export type Card = { cls: Text; category: Text; title: Text; url: Text; ticket: Text };
/** The event's own page under /tickets/, as the HTML Operation picks it. */
export type Page = { title: string; category: Text; time: Text; ticket: Text; text: string[] };

export type Row = {
  id: string;
  title: string;
  category: string | null;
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

export const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** `24.12.2026 – Juleaften 2026`, the calendar's title, as its day and its name; null without a real day or a name. */
export function titleOf(text: Text): { date: string; name: string } | null {
  const m = /^\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\s*[-–—:]?\s*(.*)$/su.exec(text ?? "");
  if (!m) return null;
  const date = `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  const name = m[4]!.replace(/\s+/g, " ").trim();
  return isRealDate(date) && name ? { date, name } : null;
}

/** The slug of an event's page, `https://kareten.dk/tickets/<slug>/`; null for any other link. */
export function slugOf(url: Text): string | null {
  return /^https:\/\/kareten\.dk\/tickets\/([a-z0-9-]+)\/?$/.exec(url?.trim() ?? "")?.[1] ?? null;
}

/** A card's own post id, from its classes (`elementor-post … post-7199 type-tickets …`). */
export const postOf = (cls: Text): string | null => /(?:^|\s)post-(\d+)(?:\s|$)/.exec(cls ?? "")?.[1] ?? null;

/** What the command reads of a card, or null when its id, day, name or page cannot be read. */
export function cardOf(c: Card): { id: string; date: string; name: string; slug: string; url: string; category: string | null; ticket: string | null } | null {
  const id = postOf(c.cls);
  const t = titleOf(c.title);
  const slug = slugOf(c.url);
  if (!id || !t || !slug) return null;
  return { id, ...t, slug, url: c.url!.trim(), category: c.category?.trim() || null, ticket: https(c.ticket) };
}

const https = (u: Text): string | null => (/^https:\/\//.test(u?.trim() ?? "") ? u!.trim() : null);

/** `17:30` as 17:30; null for anything else. */
export function timeOf(text: Text): string | null {
  const m = /^(?:kl\.?\s*)?(\d{1,2})[.:](\d{2})$/i.exec(text?.trim() ?? "");
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1]!.padStart(2, "0")}:${m[2]}` : null;
}

/** "kl. 20–22" in the text: the end of what begins at `time`, when the text gives one for that start only. */
export function endOf(time: string | null, lines: readonly string[]): string | null {
  if (!time) return null;
  const at = (h: string, mm = "00") => `${h.padStart(2, "0")}:${mm}`;
  const ends = new Set<string>();
  for (const m of lines.join("\n").matchAll(/\bkl\.?\s*(\d{1,2})(?:[.:](\d{2}))?\s*[-–]\s*(\d{1,2})(?:[.:](\d{2}))?(?!\d)/gi)) {
    if (at(m[1]!, m[2]) === time && Number(m[3]) < 24) ends.add(at(m[3]!, m[4]));
  }
  return ends.size === 1 ? [...ends][0]! : null;
}

// A status the restaurant puts before or after a title, or as the text's first line: "UDSOLGT – UDSOLGT – UDSOLGT".
const WORD = String.raw`(udsolgt|aflyst|udskudt)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");
const CAPITALS = /^(UDSOLGT|AFLYST|UDSKUDT)\s+|\s+(UDSOLGT|AFLYST|UDSKUDT)[\s!.]*$/u;

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw.replace(/\s+/g, " ").trim();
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

/**
 * The status the text's first line gives when that line is only status words ("UDSOLGT – UDSOLGT – UDSOLGT", "AFLYST!"),
 * or begins with one in capitals ("AFLYST pga. sygdom").
 */
export function lineStatus(line: Text): { soldOut: true | null; cancelled: boolean } {
  const words = (line ?? "").split(/[\s\-–—:!|.]+/).filter(Boolean);
  const all = (re: RegExp) => words.length > 0 && words.every((w) => re.test(w));
  const lead = /^(UDSOLGT|AFLYST|UDSKUDT)(?!\p{L})/u.exec((line ?? "").trim())?.[1];
  return { soldOut: all(/^udsolgt$/i) || lead === "UDSOLGT" ? true : null, cancelled: all(/^(?:aflyst|udskudt)$/i) || lead === "AFLYST" || lead === "UDSKUDT" };
}

/**
 * The ticket's price from the line of the text that states it ("Det koster 125 kr. at deltage", "Pris DKK 1.199,- per
 * person"); the menu's dishes and other lines are not read. Only a "Gratis" with no condition is free.
 */
export function priceOf(lines: readonly string[]): Pick<Row, "priceDKK" | "free" | "priceText"> {
  for (const raw of lines) {
    const line = raw.trim();
    if (/^gratis(?: (?:adgang|entré))?(?: for alle)?[.!]?$/i.test(line)) return { priceDKK: 0, free: true, priceText: line };
    if (!/\b(?:koster|pris|entré|billet\p{L}*)(?!\p{L})/iu.test(line)) continue;
    // Two prices (`125/100 kr.`) give no amount: the text has them.
    const m = /(?<!\d(?:\s?[-–/]\s?|[.,\s])?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?\s*(?:kr(?:oner)?\b|dkk\b|,-)|\bdkk\s*(\d{1,3}(?:\.\d{3})+|\d+)/i.exec(line);
    if (m) {
      const priceDKK = Number((m[1] ?? m[2])!.replace(/\./g, ""));
      return { priceDKK, free: priceDKK > 0 ? false : null, priceText: line };
    }
  }
  return { priceDKK: null, free: null, priceText: null };
}

/** An event for members only, which hvaskerder never shows: free or paid per time only. */
export const MEMBERS_ONLY = /\bkun for medlemmer\b|\bmedlemsaften\b|\bmedlemsarrangement\b|\bmembers[ -]only\b/i;

/** One event as a row, from its card and its page. */
export function toRow(card: NonNullable<ReturnType<typeof cardOf>>, page: Page): Row {
  const lines = page.text.map((l) => l.trim()).filter(Boolean);
  const named = statusOf(card.name);
  const first = lineStatus(lines[0]);
  const time = timeOf(page.time);
  return {
    id: card.id,
    title: named.title || card.name,
    category: card.category ?? (page.category?.trim() || null),
    date: card.date,
    time,
    endTime: endOf(time, lines),
    venue: /\bkellervenner\b/i.test(lines.join(" ")) ? BAR : VENUE,
    address: ADDRESS,
    area: "kbh",
    ...priceOf(lines),
    soldOut: named.soldOut ?? first.soldOut,
    cancelled: named.cancelled || first.cancelled,
    url: card.url,
    ticketUrl: https(page.ticket) ?? card.ticket,
    description: lines.join("\n") || null,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

/** The cards in the period, soonest first, once each, and how many cards of the period (or with no readable day) could not be read. */
export function cardsIn(cards: readonly Card[], sel: Pick<Selection, "from" | "to">) {
  const seen = new Set<string>();
  const inPeriod: NonNullable<ReturnType<typeof cardOf>>[] = [];
  let unreadable = 0;
  for (const c of cards) {
    const card = cardOf(c);
    if (!card) {
      // A card dated outside the period says nothing about it.
      const date = titleOf(c.title)?.date;
      if (!date || (date >= sel.from && date <= sel.to)) unreadable++;
      continue;
    }
    if (seen.has(card.id)) continue;
    seen.add(card.id);
    if (card.date >= sel.from && card.date <= sel.to) inPeriod.push(card);
  }
  inPeriod.sort((a, b) => a.date.localeCompare(b.date));
  return { cards: inPeriod, unreadable };
}

/** The rows of the pages read, filtered and sorted; `unread` counts the period's cards whose page was not read (the limit). */
export function selectRows(rows: readonly Row[], sel: Selection, counts: { unreadable: number; unread: number }) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const kept = rows
    .filter((r) => !MEMBERS_ONLY.test(`${r.title}\n${r.description ?? ""}`))
    .filter((r) => sel.includeCancelled || !r.cancelled)
    .filter((r) => words.every((w) => fold(`${r.title} ${r.category ?? ""} ${r.description ?? ""}`).includes(w)))
    .sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Kareten (kareten.dk)",
    total: kept.length,
    // The calendar is of upcoming events, and may drop today's once the day has begun.
    complete: sel.from > sel.today && counts.unreadable === 0 && counts.unread === 0 && kept.length <= sel.limit,
    unreadable: counts.unreadable,
    events: kept.slice(0, sel.limit),
  };
}
