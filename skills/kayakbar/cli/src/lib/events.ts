// Pure helpers that turn an event in Kayak Bar's WordPress list into the command's row.

export const VENUE = "Kayak Bar";
export const ADDRESS = "Børskaj 12, 1221 København K";
export const EVENTS_URL = "https://kayakbar.dk/events/";
/** The most events one request asks for (WordPress's own cap); a full page may have left some out. */
export const PAGE_SIZE = 100;

type Text = string | null | undefined;
export type Entry = {
  id: number;
  link?: Text;
  title: { rendered: string };
  content?: { rendered?: Text } | null;
  acf?: { dato_og_tid?: Text; price?: Text } | null;
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string;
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

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

const NAMED: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", hellip: "…", ndash: "–", mdash: "—" };
/** Text with its tags dropped and its HTML entities (&amp;, &#8211;) turned back into characters, on one line; null when empty. */
export function plain(s: Text): string | null {
  const text = (s ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    });
  return text.replace(/\s+/g, " ").trim() || null;
}

// A status the bar puts before or after the title: "UDSOLGT: Koncert", "DJ NIGHT – AFLYST".
const WORD = String.raw`(udsolgt|aflyst|udskudt)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");
// In capitals it needs no mark beside it: "UDSOLGT Koncert".
const CAPITALS = /^(UDSOLGT|AFLYST|UDSKUDT)\s+|\s+(UDSOLGT|AFLYST|UDSKUDT)[\s!.]*$/u;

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

/** `2026-12-23 12:00:00`, the bar's own clock time in Copenhagen, as its date and time; nulls for anything else. */
export function startOf(text: Text): { date: string | null; time: string | null } {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2})(?::\d{2})?)?$/.exec(text?.trim() ?? "");
  const date = m && isRealDate(m[1]!) ? m[1]! : null;
  const time = date && m![2] && Number(m![2]) < 24 && Number(m![3]) < 60 ? `${m![2]}:${m![3]}` : null;
  return { date, time };
}

/**
 * The price: the event's `price` field in kroner (`150`), and the `Pris: 100,- (80,- for studerende)` line of its text
 * as `priceText`. An event with neither says nothing about its price, so `free` is null: most DJ nights and the weekly
 * evenings at the bar have no price, and the site does not say whether that means free. Only a `Pris: Gratis` with no
 * condition is free.
 */
export function priceOf(field: Text, html: Text): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const line = /\bPris:\s*([^<]+)/i.exec(html ?? "")?.[1];
  const said = plain(line);
  const kroner = /^\d+$/.test(field?.trim() ?? "") ? Number(field) : null;
  const inText = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?\s*(?:kr\.?|dkk|,-)/i.exec(said ?? "")?.[1];
  const priceDKK = kroner ?? (inText ? Number(inText.replace(/\./g, "")) : null);
  if (priceDKK && priceDKK > 0) return { priceDKK, free: false, priceText: said ?? `${priceDKK} kr.` };
  const free = /^(?:gratis|fri entré|gratis entré)[.!]?$/i.test(said ?? "");
  return { priceDKK: free ? 0 : null, free: free || null, priceText: said };
}

/** The first link in a paragraph of the text that says where to buy a ticket ("Køb billet her", "Get your tickets HERE"). */
export function ticketOf(html: Text): string | null {
  for (const p of (html ?? "").split(/<\/p>/i)) {
    if (!/billet|ticket/i.test(plain(p) ?? "")) continue;
    const href = /<a\s[^>]*href="(https:\/\/[^"]+)"/i.exec(p)?.[1];
    if (href) return href.replace(/&amp;/g, "&").replace(/&#0?38;/g, "&");
  }
  return null;
}

// What needs a membership is no event for the map: free or paid per time only.
const MEMBERS = /\b(?:kun for medlemmer|kun medlemmer|members only|medlemsaften)\b/i;

/** One event as a row; null for one with no readable date or title, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const { date, time } = startOf(e.acf?.dato_og_tid);
  const { title, ...status } = statusOf(plain(e.title.rendered) ?? "");
  if (!date || !title) return null;
  const html = e.content?.rendered;
  return {
    // the post's id with the start, since the bar reuses a post for the next year's event (Lucia i Kayak)
    id: [e.id, date, time?.replace(":", "")].filter(Boolean).join("-"),
    title,
    date,
    time,
    endTime: null,
    venue: VENUE,
    address: ADDRESS,
    area: "kbh",
    ...priceOf(e.acf?.price, html),
    ...status,
    url: e.link?.startsWith("https://") ? e.link : EVENTS_URL,
    ticketUrl: ticketOf(html),
    description: plain(html),
  };
}

export const forMembers = (row: Row) => MEMBERS.test(`${row.title} ${row.description ?? ""}`);

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(entries: readonly Entry[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of entries) {
    const row = toRow(entry);
    if (!row) {
      // An event dated outside the period says nothing about it.
      const start = startOf(entry.acf?.dato_og_tid).date;
      if (!start || (start >= sel.from && start <= sel.to)) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (forMembers(row)) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Kayak Bar (kayakbar.dk)",
    total: rows.length,
    // The bar may take down an event once it is over, and a full page may have left some out.
    complete: sel.from > sel.today && unreadable === 0 && entries.length < PAGE_SIZE && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
