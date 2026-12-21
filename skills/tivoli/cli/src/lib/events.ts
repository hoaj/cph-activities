// Pure helpers that turn an event in Tivoli's content API into the command's rows: one per day it is on.

export const VENUE = "Tivoli";
export const ADDRESS = "Vesterbrogade 3, 1630 København V";
export const ORIGIN = "https://www.tivoli.dk";
/** The part of the programme this skill reads; concerts (/program/musik) and theatre (/program/teater) are left out. */
export const EVENTS_PATH = "/program/events/";
/** What the site shows for an event with no price of its own: it is in the park, behind the entrance. */
export const WITH_ENTRANCE = "Gratis med entré til Tivoli";

type Text = string | null | undefined;
export type Slot = { content: { id?: Text; properties: { startTime?: Text; endTime?: Text } } };
export type Entity = {
  id: string;
  name: string;
  route: { path: string };
  properties: {
    entityName?: Text;
    shortDescription?: Text;
    meta_description?: Text;
    priceLow?: number | null;
    priceHigh?: number | null;
    priceExtraInfo?: { properties: { label?: Text } }[] | null;
    ticketLink?: { url?: Text } | null;
    place?: { name?: Text }[] | null;
    crmData?: { properties: { timeslots?: { items: Slot[] } | null } }[] | null;
  };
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

/** One line of text, null when empty. */
const line = (s: Text): string | null => (s ?? "").replace(/\s+/g, " ").trim() || null;

/** `2026-12-25T19:45:00.0000000Z` as its day and clock time in Copenhagen; null for anything else. */
export function copenhagen(iso: Text): { date: string; time: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(iso ?? "") || !isRealDate(iso!.slice(0, 10))) return null;
  const d = new Date(iso!.replace(/(\.\d{3})\d+/, "$1"));
  if (Number.isNaN(d.getTime())) return null;
  const s = d.toLocaleString("sv-SE", { timeZone: "Europe/Copenhagen" }); // 2026-12-25 20:45:00
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}

// A status Tivoli may put before or after the title: "AFLYST: Julefyrværkeri", "Julefyrværkeri – udsolgt".
const WORD = String.raw`(udsolgt|aflyst|udskudt)(?!\p{L})`;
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
    if (/^udsolgt/i.test(m[1]!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

/**
 * The event's own price, or the site's "Gratis med entré til Tivoli" when it has none. That is not free: the entrance is
 * paid, so `free` is null and the text says it. Two prices (`195–375 kr.`) give no amount: the text has them.
 */
export function priceOf(p: Entity["properties"]): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const low = p.priceLow ?? null;
  const high = p.priceHigh ?? null;
  const labels = (p.priceExtraInfo ?? []).map((i) => line(i.properties.label)).filter(Boolean);
  if (low === null && high === null) return { priceDKK: null, free: null, priceText: labels.length ? labels.join(". ") : WITH_ENTRANCE };
  const one = low === null || high === null || low === high ? (low ?? high)! : null;
  const amount = one !== null ? `${one} kr.` : `${low}–${high} kr.`;
  return { priceDKK: one, free: one !== null && one > 0 ? false : null, priceText: [amount, ...labels].join(" ") };
}

/** `20.30` for a clock time, as Danish text writes it. */
const spoken = (time: string) => time.replace(":", ".");
/** "Også kl. 20.30 og 21.30." for the other starts of a day. */
export function alsoAt(times: readonly string[]): string | null {
  if (!times.length) return null;
  const t = times.map(spoken);
  return `Også kl. ${t.length === 1 ? t[0] : `${t.slice(0, -1).join(", ")} og ${t.at(-1)}`}.`;
}

/** The event's showings, each with its day and start in Copenhagen; null for one that cannot be read. */
export function slotsOf(e: Entity): ({ date: string; time: string; endTime: string | null } | null)[] {
  return (e.properties.crmData ?? []).flatMap((c) =>
    (c.properties.timeslots?.items ?? []).map((s) => {
      const start = copenhagen(s.content.properties.startTime);
      if (!start) return null;
      const end = copenhagen(s.content.properties.endTime);
      return { ...start, endTime: end && end.date === start.date ? end.time : null };
    }),
  );
}

/** Whether the event is part of /program/events, the park's own events. */
export const isEvent = (e: Entity) => e.route.path.startsWith(EVENTS_PATH);

/**
 * The event's rows: one per day it is on, at its first start, the day's other starts named in the text (the
 * illuminations run three times an evening, and the map should show them once). Null for an event with no title, or
 * with a showing that cannot be read, which the command counts as unreadable when it may touch the period.
 */
export function toRows(e: Entity): Row[] | null {
  const p = e.properties;
  const { title, ...status } = statusOf(p.entityName ?? e.name);
  const slots = slotsOf(e);
  if (!title || slots.some((s) => s === null)) return null;
  const days = new Map<string, { time: string; endTime: string | null }[]>();
  for (const s of slots) days.set(s!.date, [...(days.get(s!.date) ?? []), s!]);
  const place = line(p.place?.[0]?.name);
  const said = line(p.meta_description) ?? line(p.shortDescription);
  const text = said && !/[.!?…]$/.test(said) ? `${said}.` : said;
  const ticket = p.ticketLink?.url ?? "";
  return [...days].map(([date, all]) => {
    const sorted = [...new Map(all.map((s) => [s.time, s])).values()].sort((a, b) => a.time.localeCompare(b.time));
    const first = sorted[0]!;
    return {
      // the entity is the event; it is on once a day in the rows
      id: `${e.id}-${date}`,
      title,
      date,
      time: first.time,
      endTime: first.endTime,
      venue: VENUE,
      address: ADDRESS,
      area: "cph",
      ...priceOf(p),
      ...status,
      url: `${ORIGIN}${e.route.path}`,
      ticketUrl: ticket.startsWith("/") ? `${ORIGIN}${ticket}` : ticket.startsWith("https://") ? ticket : null,
      description: [text, place ? `I Tivoli: ${place}.` : null, alsoAt(sorted.slice(1).map((s) => s.time))].filter(Boolean).join(" ") || null,
    };
  });
}

/** The day before `date`, for the API's filter of events with a showing from then on (Copenhagen is ahead of UTC). */
export function dayBefore(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(answer: { total: number; items: readonly Entity[] }, sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entity of answer.items.filter(isEvent)) {
    const all = toRows(entity);
    if (!all) {
      // An event whose readable showings all fall outside the period says nothing about it.
      const dates = slotsOf(entity).flatMap((s) => (s ? [s.date] : []));
      if (dates.length < slotsOf(entity).length || dates.some((d) => d >= sel.from && d <= sel.to)) unreadable++;
      continue;
    }
    for (const row of all) {
      if (row.date < sel.from || row.date > sel.to) continue;
      if (row.cancelled && !sel.includeCancelled) continue;
      if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"} ${a.title}`.localeCompare(`${b.date} ${b.time ?? "99:99"} ${b.title}`));
  return {
    source: "Tivoli (tivoli.dk/program/events)",
    total: rows.length,
    // The API answers with events that still have a showing; today's may go once they are over. A page that stopped
    // short of the API's total leaves events out.
    complete: sel.from > sel.today && unreadable === 0 && answer.items.length >= answer.total && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
