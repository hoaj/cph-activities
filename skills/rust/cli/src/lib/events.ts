// Pure helpers that turn an event on RUST's front page into the command's row.

export const VENUE = "RUST";
export const ADDRESS = "Guldbergsgade 8, 2200 København N";
export const PROGRAMME_URL = "https://rust.dk/";

export type Entry = Record<"id" | "meta" | "title" | "start" | "doors" | "price" | "info" | "ticket", string | null> & { text: string[] | null };

export type Row = {
  id: string;
  title: string;
  category: string | null;
  date: string;
  time: string | null;
  doorsTime: string | null;
  venue: string;
  address: string | null;
  area: "cph";
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  ageFrom: number | null;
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

// A status the site puts before or after the title: "UDSOLGT – The Band", "The Band – AFLYST", "The Band (UDSOLGT)".
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed|få billetter(?: tilbage)?)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*|\s*[(\[]\s*)${WORD}\s*[)\]!.]*\s*$`, "iu");

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw.replace(/\s+/g, " ").trim();
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (/^(?:udsolgt|sold)/i.test(m[1]!)) soldOut = true;
    else if (!/^få/i.test(m[1]!)) cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

/** `20270108 20:00` or `20270108 ` as its day and its time; null without a real day. */
export function startOf(text: string | null): { date: string; time: string | null } | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:\s+(.*))?$/.exec(text?.trim() ?? "");
  const date = m ? `${m[1]}-${m[2]}-${m[3]}` : "";
  return isRealDate(date) ? { date, time: timeOf(m![4] ?? null) } : null;
}

/** `19:00 ` as 19:00; null for anything else. */
export function timeOf(text: string | null): string | null {
  const m = /^(\d{1,2})[.:](\d{2})$/.exec(text?.trim() ?? "");
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1]!.padStart(2, "0")}:${m[2]}` : null;
}

/** "19:00 Conga opens" in the timetable of an evening whose fields give no time. */
const opensAt = (text: readonly string[]): string | null => {
  for (const line of text) {
    const m = /^(\d{1,2}[.:]\d{2})\s.*\b(?:opens|åbner)\b/i.exec(line);
    if (m) return timeOf(m[1]!);
  }
  return null;
};

/** The house of "RUST Sleeps Around - Brorsons Kirke", RUST's concerts elsewhere; null for what is at RUST. */
export const elsewhere = (category: string | null): string | null => /^rust sleeps around\s*[-–—:]\s*(.+)$/i.exec(category ?? "")?.[1]?.trim() ?? null;

/** One event as a row; null for one with no readable id, date or title, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const id = /^event-(\d+)$/.exec(e.id ?? "")?.[1];
  const start = startOf(e.start);
  const { title, ...status } = statusOf(e.title ?? "");
  if (!id || !start || !title) return null;
  const text = (e.text ?? []).map((l) => l.trim()).filter(Boolean);
  const category = (e.meta ?? "").replace(/^\s*[\d.]+\s*/, "").trim() || null;
  const doorsTime = timeOf(e.doors) ?? opensAt(text);
  const amount = /^\d+$/.test(e.price?.trim() ?? "") ? Number(e.price) : null;
  const info = e.info?.trim() || null;
  const free = amount !== null ? amount === 0 : /\b(?:free|gratis)\b/i.test(info ?? "") ? true : null;
  const away = elsewhere(category);
  const age = /\bage:?\s*(\d{2})\s*\+/i.exec(text.join("\n"))?.[1];
  return {
    id,
    title,
    category,
    date: start.date,
    time: start.time ?? doorsTime,
    doorsTime,
    venue: away ?? VENUE,
    address: away ? null : ADDRESS,
    area: "cph",
    priceDKK: amount ?? (free ? 0 : null),
    free,
    priceText: amount !== null ? `${amount} kr.` : info,
    ageFrom: age ? Number(age) : null,
    ...status,
    // the programme links to no page for an event: this opens it at the event
    url: `${PROGRAMME_URL}#event-${id}`,
    ticketUrl: /^https?:\/\//.test(e.ticket ?? "") ? e.ticket : null,
    description: text.join("\n") || null,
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
      const date = startOf(entry.start)?.date;
      if (!date || (date >= sel.from && date <= sel.to)) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.category ?? ""} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "RUST (rust.dk)",
    total: rows.length,
    // The programme is of upcoming events, and may drop today's once it has begun.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
