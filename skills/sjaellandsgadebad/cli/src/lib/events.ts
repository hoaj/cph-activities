// Pure helpers that turn a showing in Sjællandsgade Bad's list on place2book into the command's row.

export const VENUE = "Sjællandsgade Bad";
export const ADDRESS = "Sjællandsgade 12A, 2200 København N";
/** The bath association's seller code on place2book: its event list EM3772, which the bath's site links to as "Book billetter", asks for it. */
export const MAKER = "9fbf7aa552";
/** Showings asked for in one request, soonest first; more than this and the list goes on past the page. */
export const PER_PAGE = 100;

type Text = string | null | undefined;
export type Entry = {
  id: string;
  seccode: string;
  name: string;
  venueName?: Text;
  venueAddress?: { address1?: Text; postal?: Text; city?: Text } | null;
  beginAt: string;
  endAt?: Text;
  soldOut?: boolean | null;
  ticketsLeft?: number | null;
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

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

const CPH = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** An instant (`2026-12-22T17:00:00Z`) as its day and clock time in Copenhagen; null when it is no instant. */
export function cphOf(text: Text): { date: string; time: string; ms: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text ?? "")) return null;
  const ms = Date.parse(text!);
  if (Number.isNaN(ms)) return null;
  const [date, time] = CPH.format(ms).split(" ") as [string, string];
  return { date, time, ms };
}

// A status the bath puts before or after the title: "AFLYST: Julegus", "Julegus – UDSOLGT".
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

const DAY_MS = 24 * 60 * 60 * 1000;
/** What the list sells for a year or more (a membership, "Støt Badet og bliv medlem 2027"): no showing, and no row. */
export const isNoShowing = (e: Entry): boolean => {
  const begin = cphOf(e.beginAt);
  const end = cphOf(e.endAt);
  return !!begin && !!end && end.ms - begin.ms > DAY_MS;
};

/** One showing as a row; null for one with no readable start, title or code, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const begin = cphOf(e.beginAt);
  const end = cphOf(e.endAt);
  const { title, ...status } = statusOf(e.name ?? "");
  if (!begin || !title || !/^[a-z0-9]+$/i.test(e.seccode ?? "")) return null;
  const place = e.venueName?.trim() ?? "";
  // "Sjællandsgade Bad, Sjællandsgade 12A, 2200 KøbenhavnN" is the bath, as "Sjællandsgade Bad" is
  const atBath = !place || /^sjællandsgade bad\b/i.test(place);
  const street = e.venueAddress?.address1?.trim();
  const town = [e.venueAddress?.postal, e.venueAddress?.city].map((s) => s?.trim()).filter(Boolean).join(" ");
  // the showing's sale page, in Danish as the bath's own list is (the answer's saleUrl is the English one)
  const sale = `https://place2book.com/da/sw2/sales/${e.seccode}`;
  return {
    // place2book's own id: one per showing, so two times on a day are two ids
    id: String(e.id),
    title,
    date: begin.date,
    time: begin.time,
    // a run club's list gives its start as its end too
    endTime: end && end.ms > begin.ms && end.ms - begin.ms <= DAY_MS ? end.time : null,
    venue: atBath ? VENUE : place,
    address: atBath ? ADDRESS : street ? [street, town].filter(Boolean).join(", ") : null,
    area: "kbh",
    // the list gives no price: place2book shows it only inside a purchase
    priceDKK: null,
    free: null,
    priceText: null,
    soldOut: e.soldOut === true || e.ticketsLeft === 0 || status.soldOut ? true : null,
    cancelled: status.cancelled,
    url: sale,
    ticketUrl: sale,
    description: null,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(entries: readonly Entry[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of entries) {
    if (isNoShowing(entry)) continue;
    const row = toRow(entry);
    if (!row) {
      // An entry dated outside the period says nothing about it.
      const date = cphOf(entry.beginAt)?.date;
      if (!date || (date >= sel.from && date <= sel.to)) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(row.title).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  // A full page may have more after it: the period is covered only when the page reaches past its last day.
  const last = entries.length ? cphOf(entries[entries.length - 1]!.beginAt)?.date : undefined;
  const pageCut = entries.length >= PER_PAGE && (!last || last <= sel.to);
  return {
    source: "Sjællandsgade Bad (place2book.com)",
    total: rows.length,
    // The list is of showings not yet over, so today's drop off as they end.
    complete: sel.from > sel.today && unreadable === 0 && !pageCut && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
