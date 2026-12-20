// Pure helpers that turn a showing in SMK's calendar feed into the command's row.

export const VENUE = "Statens Museum for Kunst";
export const ADDRESS = "Sølvgade 48-50, 1307 København K";
export const CALENDAR_URL = "https://www.smk.dk/list/kalender/";

type Text = string | null | undefined;
export type Entry = {
  id: number;
  title: string;
  description?: Text;
  url?: Text;
  location?: { name?: Text; address1?: Text; zip?: Text; city?: Text } | null;
  schedule: { startDate: string; endDate?: Text; timeOfDay?: Text; ticketUrl?: Text };
  priceText?: Text;
};

export type Row = {
  id: string;
  title: string;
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

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

const NAMED: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", hellip: "…" };
/** The feed's text with its HTML entities (&amp;, &#8211;) turned back into characters, on one line; null when empty. */
export function plain(s: Text): string | null {
  const text = (s ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
  return text.replace(/\s+/g, " ").trim() || null;
}

// A status the museum puts before or after the title: "UDSOLGT: Rolig omvisning", "SMK Fridays – AFLYST".
const WORD = String.raw`(udsolgt|aflyst|udskudt)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");
// In capitals it needs no mark beside it: "UDSOLGT Rolig omvisning".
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

/** `20.12.2026` as 2026-12-20; null for anything else. */
export function dateOf(text: Text): string | null {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text?.trim() ?? "");
  const iso = m ? `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}` : "";
  return isRealDate(iso) ? iso : null;
}

/** `10:00-16:00`, `kl. 10-12`, or a start alone, as its start and its end. */
export function hoursOf(text: Text): { time: string | null; endTime: string | null } {
  const m = /^(?:kl\.?\s*)?(\d{1,2})(?:[.:](\d{2}))?(?:\s*[-–]\s*(\d{1,2})(?:[.:](\d{2}))?)?$/i.exec(text?.trim() ?? "");
  const at = (h: string | undefined, min = "00") => (h && Number(h) < 24 && Number(min) < 60 ? `${h.padStart(2, "0")}:${min}` : null);
  return { time: at(m?.[1], m?.[2]), endTime: at(m?.[3], m?.[4]) };
}

/**
 * `75 kr. plus entré` as 75, beside the entrance to the museum. `Gratis med entrébillet` is not free: the entrance is
 * paid, so `free` is null and the text says it, as for a `Gratis for børn`. Only a `Gratis` with no condition is free.
 * Two prices (`75/50 kr.`) give no amount: the text has them.
 */
export function priceOf(text: Text): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const priceText = plain(text);
  const amount = /(?<!\d(?:\s?[-–/]\s?|[.,\s])?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?\s*(?:kr(?:oner)?\b|dkk\b|,-)/i.exec(priceText ?? "")?.[1];
  if (amount) {
    const priceDKK = Number(amount.replace(/\./g, ""));
    return { priceDKK, free: priceDKK > 0 ? false : null, priceText };
  }
  const free = /^gratis(?: (?:og åbent )?for alle| adgang)?[.!]?$/i.test(priceText ?? "");
  return { priceDKK: free ? 0 : null, free: free || null, priceText };
}

/** One showing as a row; null for one with no readable date or title, or that runs over several days, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const date = dateOf(e.schedule.startDate);
  const { title, ...status } = statusOf(plain(e.title) ?? "");
  if (!date || !title || (e.schedule.endDate && dateOf(e.schedule.endDate) !== date)) return null;
  const { time, endTime } = hoursOf(e.schedule.timeOfDay);
  const place = e.location;
  const town = [place?.zip, place?.city].filter(Boolean).join(" ");
  const ticket = e.schedule.ticketUrl ?? "";
  return {
    // the feed's id is the event's, the same for each of its showings
    id: [e.id, date, time?.replace(":", "") ?? fold(e.schedule.timeOfDay ?? "").replace(/[^a-z0-9]+/g, "")].filter(Boolean).join("-"),
    title,
    date,
    time,
    endTime,
    venue: plain(place?.name) ?? VENUE,
    address: place?.name ? plain([place.address1, town].filter(Boolean).join(", ")) : ADDRESS,
    area: "cph",
    ...priceOf(e.priceText),
    ...status,
    url: e.url?.startsWith("https://") ? e.url : CALENDAR_URL,
    ticketUrl: ticket.startsWith("https://") ? ticket : null,
    description: plain(e.description),
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(entries: readonly Entry[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of entries) {
    const row = toRow(entry);
    if (!row) {
      // An entry dated outside the period says nothing about it.
      const start = dateOf(entry.schedule.startDate);
      if (!start || (start <= sel.to && (dateOf(entry.schedule.endDate) ?? start) >= sel.from)) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "SMK – Statens Museum for Kunst (smk.dk)",
    total: rows.length,
    // The feed is of upcoming showings, and may drop today's once they are over.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
