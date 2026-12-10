// Pure helpers that turn a card on ICC's shows page (Culmas) into the command's row. The card holds the
// start and end as UTC instants, which the site's own pages show in Danish time.

const ORIGIN = "https://icc.culmas.io";
export const THEATRE = "The ICC Theatre";

/** The venues the site's venue filter offers, with the address its own venue pages give. */
const ADDRESSES: Record<string, string> = {
  "the icc theatre": "Frederiksholms Kanal 2, 1220 København K",
  "the icc training centre": "Løngangstræde 37B, 1468 København K",
  "zoku copenhagen": "Amagerfælledvej 108, 2300 København S",
  cirkusbygningen: "Jernbanegade 8, 1608 København V",
};

export type Card = {
  href: string | null;
  title: string | null;
  times: (string | null)[];
  venue: string | null;
  overlay: string | null;
  lines: string[] | null;
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string;
  endTime: string | null;
  venue: string;
  address: string | null;
  area: "cph";
  soldOut: boolean;
  cancelled: boolean;
  ageFrom: number | null;
  url: string;
  ticketUrl: string;
  description: string | null;
};

const DAY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", year: "numeric", month: "2-digit", day: "2-digit" });
const CLOCK = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const instant = (s: string | null | undefined): Date | null => {
  if (!s || !/^\d{4}-\d{2}-\d{2}T/.test(s)) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** The product's id, from its link `/show/<id>`; null for any other link. */
export function productOf(href: string | null): string | null {
  if (!href) return null;
  try {
    const u = new URL(href, ORIGIN);
    if (u.origin !== ORIGIN) return null;
    return /^\/show\/([A-Za-z0-9_-]+)\/?$/.exec(u.pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

// "SOLD OUT" and "WAITLIST" (and their Danish words) mean no ticket can be bought; "3 tickets left" can.
const SOLD_OUT = /^(?:sold\s*out|waitlist|udsolgt|venteliste)$/i;
// A gift card is sold as a product on the same page, with a made-up date: no show.
const NOT_A_SHOW = /gift\s*card|gavekort/i;
// The paragraphs every show repeats; the description is what comes before them.
const BOILERPLATE = /^(?:practical information|disclaimer)\b/i;
const AGE = /under the age of (\d{1,2})\b/i;

/** The show's own text, without the theatre's practical information and disclaimer. */
export function descriptionOf(lines: readonly string[]): string | null {
  const end = lines.findIndex((l) => BOILERPLATE.test(l.trim()));
  const own = (end === -1 ? lines : lines.slice(0, end)).map((l) => l.trim()).filter(Boolean);
  return own.length > 0 ? own.join("\n") : null;
}

/** The age below which the theatre may refuse entry, as the disclaimer states it. */
export function ageOf(lines: readonly string[]): number | null {
  const ages = new Set<number>();
  for (const l of lines) {
    const m = AGE.exec(l);
    if (m && Number(m[1]) >= 3 && Number(m[1]) <= 25) ages.add(Number(m[1]));
  }
  return ages.size === 1 ? [...ages][0]! : null;
}

export const isShow = (card: Card): boolean => !NOT_A_SHOW.test(card.title ?? "");

/** One card as a row; null for a card with no title, link, start or venue, which the command counts as unreadable. */
export function toRow(card: Card): Row | null {
  const title = card.title?.trim();
  const product = productOf(card.href);
  const start = instant(card.times[0]);
  const venue = card.venue?.trim();
  if (!title || !product || !start || !venue) return null;
  const end = instant(card.times[1]);
  const date = DAY.format(start);
  const time = CLOCK.format(start);
  const lines = card.lines ?? [];
  const url = `${ORIGIN}/show/${product}`;
  return {
    id: `${product}@${date}T${time}`,
    title,
    date,
    time,
    endTime: end && end > start ? CLOCK.format(end) : null,
    venue,
    address: ADDRESSES[venue.toLowerCase()] ?? null,
    area: "cph",
    soldOut: SOLD_OUT.test((card.overlay ?? "").trim()),
    // the page lists no cancelled show: one called off is taken off the page
    cancelled: false,
    ageFrom: ageOf(lines),
    url,
    // tickets are booked on the show's own page
    ticketUrl: url,
    description: descriptionOf(lines),
  };
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

export type Selection = {
  today: string;
  from: string;
  to: string;
  query?: string;
  includeCancelled: boolean;
  limit: number;
};

export function selectEvents(cards: readonly Card[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const card of cards) {
    if (!isShow(card)) continue;
    const row = toRow(card);
    if (!row) {
      unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (words.length > 0 && !words.every((w) => fold(`${row.title} ${row.venue}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  return {
    source: "ICC – Improv Comedy Copenhagen (icc.culmas.io)",
    total: rows.length,
    // Whether the page drops a show once it has started is unknown, so a period that takes in today may miss some.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
