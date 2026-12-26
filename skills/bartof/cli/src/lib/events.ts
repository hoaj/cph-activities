// Pure helpers that turn an event on Bartof Café's front page into the command's row.

export const VENUE = "Bartof Café";
export const ADDRESS = "Nordre Fasanvej 46, 2000 Frederiksberg";
export const PROGRAMME_URL = "https://bartofcafe.dk/#program";

export type Button = { lines: string[] | null; ticket: string | null };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  venue: string;
  address: string;
  area: "kbh";
  priceMinDKK: number | null;
  priceMaxDKK: number | null;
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

/** `15.12.2026` as 2026-12-15; null for anything else. */
export function dateOf(text: string): string | null {
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return isRealDate(iso) ? iso : null;
}

/** `20.00`, `20:00`, `kl. 20.00` or a range `20.00-23.00` (its start) as 20:00; null for anything else. */
export function timeOf(text: string): string | null {
  const m = /^(?:kl\.?\s*)?(\d{1,2})[.:](\d{2})(?:\s*[-–]\s*\d{1,2}[.:]\d{2})?$/i.exec(text.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1]!.padStart(2, "0")}:${m[2]}`;
}

export type Price = { priceMinDKK: number | null; priceMaxDKK: number | null; free: boolean | null; priceText: string | null };

// An amount in kroner: `100`, `1.000`, `99,50`.
const AMOUNT = String.raw`(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?`;
// Only an amount next to its unit is a price: `100 DKK`, `100/150 kr.`, `120,-`, `DKK 80`.
const PRICED = new RegExp(String.raw`(?<![\d.,])${AMOUNT}(?:\s*[-–/]\s*${AMOUNT})?\s*(?:kr\b\.?|kroner\b|dkk\b|,-)|(?:kr\.?|dkk)\s*${AMOUNT}(?![\d.,]*\d)`, "giu");
const FREE = /(?<!\p{L})(?:gratis|free|fri entr[eé])(?!\p{L})/iu;
const kroner = (s: string | undefined): number[] => (s === undefined ? [] : [Number(s.replace(/\./g, ""))]);

/** `Gratis`, `100 DKK`, `100/150 DKK`: the amounts, whether it is free, and the shown text. An amount wins over `Gratis`. */
export function priceOf(text: string | null): Price {
  const shown = text?.trim() || null;
  if (!shown) return { priceMinDKK: null, priceMaxDKK: null, free: null, priceText: null };
  const amounts = [...shown.matchAll(PRICED)].flatMap((m) => [...kroner(m[1]), ...kroner(m[2]), ...kroner(m[3])]);
  if (amounts.length > 0) {
    const [min, max] = [Math.min(...amounts), Math.max(...amounts)];
    return { priceMinDKK: min, priceMaxDKK: max, free: max === 0, priceText: shown };
  }
  if (FREE.test(shown)) return { priceMinDKK: 0, priceMaxDKK: 0, free: true, priceText: shown };
  return { priceMinDKK: null, priceMaxDKK: null, free: null, priceText: shown };
}

/** The Billetto (or other) page a ticket button opens: `window.open('https://…','_blank')`. */
export function ticketOf(onclick: string | null): string | null {
  const m = /window\.open\(\s*['"](https?:\/\/[^'"]+)['"]/.exec(onclick ?? "");
  return m ? m[1]! : null;
}

// A status the café puts before or after the title: "UDSOLGT – The Vintage Vibes – …", "… – AFLYST", "… (UDSOLGT)".
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*[)\]]?\s*[-–—:!|]*\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:^|\s*[-–—:|]\s*|\s*[(\[]\s*|\s+)(?<!\p{L})${WORD}\s*[)\]!.]*\s*$`, "iu");

/** The text without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw.replace(/\s+/g, " ").trim();
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (/^(?:udsolgt|sold)/i.test(m[1]!)) soldOut = true;
    else cancelled = true;
    title = title.slice(0, m.index) + title.slice(m.index + m[0].length);
    title = title.trim();
  }
  return { title, soldOut, cancelled };
}

export type Heading = { date: string | null; time: string | null; price: string | null; soldOut: true | null; cancelled: boolean };

/** The h3 line `date · time · price`, each part read by what it is, wherever it stands; status words in it count too. */
export function headingOf(heading: string): Heading {
  const out: Heading = { date: null, time: null, price: null, soldOut: null, cancelled: false };
  const prices: string[] = [];
  for (const raw of heading.split("·")) {
    const st = statusOf(raw);
    if (st.soldOut) out.soldOut = true;
    if (st.cancelled) out.cancelled = true;
    const part = st.title;
    if (!part) continue;
    const date = out.date === null ? dateOf(part) : null;
    const time = out.time === null && !date ? timeOf(part) : null;
    if (date) out.date = date;
    else if (time) out.time = time;
    else prices.push(part);
  }
  out.price = prices.join(" · ") || null;
  return out;
}

const slug = (s: string) =>
  s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * One event as a row; null for one with no readable date or title, which the command counts as
 * unreadable. The button's first line is the h3 (`date · time · price`), the rest is the title.
 */
export function toRow(button: Button, text: string[] | null): Row | null {
  const [line, ...rest] = (button.lines ?? []).map((l) => l.trim()).filter(Boolean);
  if (!line) return null;
  const heading = headingOf(line);
  const { title, ...status } = statusOf(rest.join(" "));
  const { date, time } = heading;
  if (!date || !title) return null;
  const description = (text ?? []).map((l) => l.trim()).filter(Boolean).join("\n") || null;
  return {
    // The page gives no id: the day, the start and the title without its status tell one event from another.
    id: `${date}-${(time ?? "").replace(":", "")}-${slug(title)}`.replace(/--+/g, "-"),
    title,
    date,
    time,
    venue: VENUE,
    address: ADDRESS,
    area: "kbh",
    ...priceOf(heading.price),
    soldOut: status.soldOut ?? heading.soldOut,
    cancelled: status.cancelled || heading.cancelled,
    // The events have no page of their own: the link is the programme on the front page.
    url: PROGRAMME_URL,
    ticketUrl: ticketOf(button.ticket),
    description,
  };
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(buttons: readonly Button[], contents: readonly { text: string[] | null }[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  buttons.forEach((button, i) => {
    const row = toRow(button, contents[i]?.text ?? null);
    if (!row) {
      // An entry dated outside the period (a "closed" notice, a half-written event) says nothing about it.
      const line = (button.lines ?? []).map((l) => l.trim()).find(Boolean);
      const date = line ? headingOf(line).date : null;
      if (date === null || (date >= sel.from && date <= sel.to)) unreadable++;
      return;
    }
    if (seen.has(row.id)) return;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) return;
    if (row.cancelled && !sel.includeCancelled) return;
    if (words.length > 0 && !words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) return;
    rows.push(row);
  });
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  // The page still shows yesterday's events, but not how far back it keeps them, so a period that
  // starts before today may miss some.
  const reachesPast = sel.from < sel.today;
  return {
    source: "Bartof Café (bartofcafe.dk)",
    total: rows.length,
    complete: unreadable === 0 && !reachesPast && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
