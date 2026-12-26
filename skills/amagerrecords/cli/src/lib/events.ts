// Pure helpers that turn an event in Amager Records' list on place2book, and its sale page's details, into the command's row.

export const VENUE = "Amager Records";
export const ADDRESS = "Amagerbrogade 135, 2300 København S";
/** The shop's seller code on place2book: its event list EM11444, which amagerrecords.dk links to as "Events/Billetter", asks for it. */
export const MAKER = "onpt7deinm";
/** Events asked for in one request, soonest first; more than this and the list goes on past the page. */
export const PER_PAGE = 100;
/** An event's sale page, in Danish as the shop's list is (the answer's saleUrl is a path). */
export const SALE = "https://place2book.com/da/sw2/sales/";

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

export type Ticket = { name?: Text; priceAmount: number; fee?: number | null; soldOut?: boolean | null; ticketsDisabled?: boolean | null };
/** What an event's sale page adds to its row: its text and its tickets. */
export type Detail = {
  soldOut?: boolean | null;
  eventDetail?: { descriptionLong?: Text; descriptionShort?: Text } | null;
  tickets: readonly Ticket[];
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

const NAMED: Record<string, string> = {
  amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", hellip: "…", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“",
  aelig: "æ", oslash: "ø", aring: "å", AElig: "Æ", Oslash: "Ø", Aring: "Å", eacute: "é", auml: "ä", ouml: "ö", uuml: "ü",
};
/** HTML as plain text on one line: tags dropped, entities (&aelig;, &#8211;) turned back into characters; null when empty. */
export function plain(s: Text): string | null {
  const text = (s ?? "").replace(/<[^>]*>/g, " ").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED[e] ?? NAMED[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
  return text.replace(/\s+/g, " ").trim() || null;
}

const CPH = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** An instant (`2027-01-15T18:30:00Z`) as its day and clock time in Copenhagen; null when it is no instant. */
export function cphOf(text: Text): { date: string; time: string; ms: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text ?? "")) return null;
  const ms = Date.parse(text!);
  if (Number.isNaN(ms)) return null;
  const [date, time] = CPH.format(ms).split(" ") as [string, string];
  return { date, time, ms };
}

// A status the shop puts before or after the title: "AFLYST: Planted Trio", "Planted Trio – UDSOLGT".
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

/** Københavns and Frederiksberg Kommune by postcode; a missing one is the shop's. */
export const inCph = (postal: Text): boolean => {
  const p = postal?.trim();
  if (!p) return true;
  const n = Number(/^(?:DK[- ]?)?(\d{4})(?!\d)/i.exec(p)?.[1]); // "2300", "DK-2300"
  return (n >= 1000 && n <= 2450) || n === 2500 || n === 2700 || n === 2720;
};

const MEMBERS = /(?<!\p{L})(?:kun for medlemmer|for medlemmer|medlemsarrangement|medlemsaften|members[- ]only|only for members)(?!\p{L})/iu;
// "Medlem" is for members; "Ikke-medlem" is for everyone else.
const MEMBER_TICKET = /(?<!ikke[- ]?)medlem|(?<!non[- ]?)member/i;
const DAY_MS = 24 * 60 * 60 * 1000;

/** What needs a membership (by its title), or what the list sells for longer than a day (a membership, a season card): no row. */
export const isLeftOut = (e: Entry): boolean => {
  const begin = cphOf(e.beginAt);
  const end = cphOf(e.endAt);
  return MEMBERS.test(e.name ?? "") || (!!begin && !!end && end.ms - begin.ms > DAY_MS);
};

/** One event as a row; null for one with no readable start, title or code, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const begin = cphOf(e.beginAt);
  const end = cphOf(e.endAt);
  const { title, ...status } = statusOf(e.name ?? "");
  if (!begin || !title || !/^[a-z0-9]+$/i.test(e.seccode ?? "")) return null;
  const place = e.venueName?.trim() ?? "";
  const atShop = !place || /^amager records\b/i.test(place);
  const street = e.venueAddress?.address1?.trim();
  const town = [e.venueAddress?.postal, e.venueAddress?.city].map((s) => s?.trim()).filter(Boolean).join(" ");
  const sale = `${SALE}${e.seccode}`;
  return {
    // place2book's own id: one per event, so two times on a day are two ids
    id: String(e.id),
    title,
    date: begin.date,
    time: begin.time,
    // the shop's list gives its start as its end too
    endTime: end && end.ms > begin.ms && end.ms - begin.ms <= DAY_MS ? end.time : null,
    venue: atShop ? VENUE : place,
    address: atShop ? ADDRESS : street ? [street, town].filter(Boolean).join(", ") : null,
    area: "kbh",
    // the list gives no price: withDetail adds it from the event's sale page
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

/** The event's place2book code, from its row's sale page. */
export const codeOf = (row: Row): string => row.url.slice(SALE.length);

const kr = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2).replace(".", ",")} kr.`;

/**
 * The row with the sale page's text, price and sold-out state; null when every ticket is for members, which is no row.
 * place2book counts in øre. One price reads `100 kr. + 6,94 kr. gebyr`; several are named. A member's price beside the
 * others is a discount: the lowest other price is the row's, passing over a 0 kr. ticket (a child's) beside paid ones,
 * since a price of 0 reads as free. All tickets at 0 kr. is free for all.
 */
export function withDetail(row: Row, d: Detail): Row | null {
  const tickets = d.tickets.filter((t) => !t.ticketsDisabled);
  const open = tickets.filter((t) => !MEMBER_TICKET.test(t.name ?? ""));
  // over every ticket, the switched-off ones too: a regular ticket no longer on sale does not make the event the members' own
  if (d.tickets.length > 0 && d.tickets.every((t) => MEMBER_TICKET.test(t.name ?? ""))) return null;
  const prices = [...new Set(open.map((t) => t.priceAmount / 100))].sort((a, b) => a - b);
  let price: Pick<Row, "priceDKK" | "free" | "priceText"> = { priceDKK: null, free: null, priceText: null };
  if (prices.length && prices.every((p) => p === 0)) price = { priceDKK: 0, free: true, priceText: "Gratis" };
  else if (prices.length === 1 && new Set(tickets.map((t) => t.priceAmount)).size === 1) {
    const fee = (open[0]!.fee ?? 0) / 100;
    price = { priceDKK: prices[0]!, free: false, priceText: fee > 0 ? `${kr(prices[0]!)} + ${kr(fee)} gebyr` : kr(prices[0]!) };
  } else if (prices.length) {
    const named = tickets.map((t) => `${t.name?.trim() || "Billet"} ${kr(t.priceAmount / 100)}`).join(", ");
    price = { priceDKK: prices.find((p) => p > 0)!, free: prices[0]! > 0 ? false : null, priceText: tickets.some((t) => (t.fee ?? 0) > 0) ? `${named} (+ gebyr)` : named };
  }
  const soldOut = row.soldOut || d.soldOut === true || (open.length > 0 && open.every((t) => t.soldOut === true)) ? true : null;
  return { ...row, ...price, soldOut, description: plain(d.eventDetail?.descriptionLong) ?? plain(d.eventDetail?.descriptionShort) };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

/** The period's rows from the list, before their details; `complete` and `unreadable` as the command prints them. */
export function selectEvents(entries: readonly Entry[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of entries) {
    if (isLeftOut(entry) || !inCph(entry.venueAddress?.postal)) continue;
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
    source: "Amager Records (place2book.com)",
    total: rows.length,
    // The list is of events not yet over, so today's drop off as they end.
    complete: sel.from > sel.today && unreadable === 0 && !pageCut && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
