// Pure helpers that turn Luma's list entries and event details into the command's rows.

/** Luma's Copenhagen page, luma.com/copenhagen: the events Luma itself picks for the city. */
export const DISCOVER_PLACE = "discplace-CmmHAjPdBSsqmJf";
/** Calendars of Copenhagen hosts whose events the Copenhagen page leaves out. */
export const CALENDARS = [
  { id: "cal-b85oWKGMhn8kPzc", name: "Kani Events (Kani bakery, Frederiksberg)" },
  { id: "cal-pem3s3a3N2qdjDJ", name: "Dear World (runs, quizzes, bar nights)" },
  { id: "cal-YL5ucbimhmz6nn0", name: "Zoku Copenhagen (rooftop)" },
] as const;
/** Entries asked for a page, and the most pages read of one list in a run. */
export const PAGE_SIZE = 50;
export const MAX_PAGES = 4;
export const EVENT_URL = "https://luma.com/";

type Text = string | null | undefined;
export type Entry = {
  platform?: Text;
  event: {
    api_id?: Text;
    name: string;
    start_at: string;
    end_at?: Text;
    url?: Text;
    location_type?: Text;
    visibility?: Text;
    geo_address_info?: { address?: Text; full_address?: Text; country_code?: Text } | null;
    coordinate?: { latitude: number; longitude: number } | null;
  };
  ticket_info?: {
    is_free?: boolean | null;
    is_sold_out?: boolean | null;
    price?: { cents: number; currency: string; is_flexible?: boolean | null } | null;
    max_price?: { cents: number; currency: string } | null;
  } | null;
};
export type Detail = {
  description_mirror?: unknown;
  categories?: { name: string }[] | null;
  sold_out?: boolean | null;
  ticket_types?: { membership_restriction?: unknown; is_hidden?: boolean | null; is_disabled?: boolean | null }[] | null;
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string | null;
  point: { lat: number; lng: number } | null;
  area: "cph";
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  categories: string[];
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
/** An instant (`2026-12-22T06:00:00.000Z`) as its Copenhagen date and clock time; null when it does not parse. */
export function copenhagen(iso: Text): { date: string; time: string } | null {
  const t = Date.parse(iso ?? "");
  if (Number.isNaN(t)) return null;
  const [date, time] = CPH.format(t).split(" ");
  return { date: date!, time: time! };
}

/** Postcodes of Københavns and Frederiksberg Kommune: 1000-2450 (2000 Frederiksberg, 2300 Amager among them), 2500 Valby, 2700 Brønshøj, 2720 Vanløse. */
export const insidePostcode = (code: number) => (code >= 1000 && code <= 2450) || code === 2500 || code === 2700 || code === 2720;

/** The Danish postcode in an address (`Kani, Vesterbrogade 196, 1800 Frederiksberg, Denmark`), or null. */
export function postcodeOf(full: Text): number | null {
  const all = [...(full ?? "").matchAll(/(?:^|,\s*)(\d{4})\s+\p{L}/gu)];
  return all.length ? Number(all.at(-1)![1]) : null;
}

/** Where an event is: its place's name, its address without the name and the country, its point. */
export function placeOf(e: Entry["event"]): { venue: string; address: string | null; point: Row["point"] } | null {
  const geo = e.geo_address_info;
  // An address the host typed (type manual) is in `address` alone.
  const full = (geo?.full_address || geo?.address || "").replace(/,\s*(?:Denmark|Danmark)\s*$/i, "").trim();
  const name = (geo?.full_address && geo.address?.trim()) || full.split(",")[0]?.trim() || "";
  if (!name) return null;
  const rest = full.startsWith(`${name},`) ? full.slice(name.length + 1).trim() : full;
  // A place that is a street address itself keeps its street: "Amagerfælledvej 108, 2300 København".
  const address = /^\d{4}\s/.test(rest) ? full : rest;
  const c = e.coordinate;
  return { venue: name, address: address || null, point: c && Number.isFinite(c.latitude) && Number.isFinite(c.longitude) ? { lat: c.latitude, lng: c.longitude } : null };
}

/** Inside the two kommuner: a place in Denmark (not online) whose address has a postcode of theirs. */
export function isInside(e: Entry["event"]): boolean {
  const geo = e.geo_address_info;
  if (e.location_type !== "offline" || !geo) return false;
  if (geo.country_code && geo.country_code !== "DK") return false;
  const code = postcodeOf(geo.full_address || geo.address);
  return code !== null && insidePostcode(code);
}

const kr = (cents: number) => (cents / 100).toLocaleString("da-DK", { maximumFractionDigits: 2 });
/** Luma's ticket price: free to register is free; a price in kroner is its lowest ticket's, with the range in the text. */
export function priceOf(t: Entry["ticket_info"]): Pick<Row, "priceDKK" | "free" | "priceText"> {
  // is_free: the cheapest ticket is free; dearer ones may stand beside it.
  if (t?.is_free) {
    const m = t.max_price;
    const top = m && m.cents > 0 ? `${kr(m.cents)} ${m.currency.toLowerCase() === "dkk" ? "kr." : m.currency.toUpperCase()}` : null;
    return { priceDKK: 0, free: true, priceText: top ? `Gratis eller op til ${top}` : "Gratis" };
  }
  const p = t?.price;
  if (!p) return { priceDKK: null, free: null, priceText: null };
  const cur = p.currency.toLowerCase();
  if (cur !== "dkk") return { priceDKK: null, free: false, priceText: `${kr(p.cents)} ${cur.toUpperCase()}` };
  const max = t?.max_price && t.max_price.currency.toLowerCase() === "dkk" && t.max_price.cents > p.cents ? t.max_price.cents : null;
  const priceText = p.is_flexible ? `Fra ${kr(p.cents)} kr. (betal hvad du vil)` : max ? `${kr(p.cents)}-${kr(max)} kr.` : `${kr(p.cents)} kr.`;
  return { priceDKK: p.cents / 100, free: p.cents > 0 ? false : null, priceText };
}

/** The event's text, from Luma's rich-text document, on one line; null when there is none. */
export function textOf(doc: unknown): string | null {
  const parts: string[] = [];
  const walk = (n: unknown) => {
    if (!n || typeof n !== "object") return;
    const node = n as { text?: unknown; content?: unknown };
    if (typeof node.text === "string") parts.push(node.text);
    if (Array.isArray(node.content)) for (const c of node.content) walk(c), parts.push(" ");
  };
  walk(doc);
  return parts.join("").replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\s+/g, " ").trim() || null;
}

const openTickets = (d: Detail) => (d.ticket_types ?? []).filter((t) => !t.is_hidden && !t.is_disabled);
const forMembers = (t: { membership_restriction?: unknown }) => t.membership_restriction !== null && t.membership_restriction !== undefined;
/** Every ticket a guest can pick needs a membership of the host's calendar: not for hvaskerder. A member discount beside a ticket for all is fine. */
export function membersOnly(d: Detail): boolean {
  const open = openTickets(d);
  return open.length > 0 && open.every(forMembers);
}

// A host that calls an event off often says so in its title: "CANCELLED: Run club", "Quiz night (aflyst)".
const CANCELLED = /^\s*[(\[]?\s*(?:cancel+ed|aflyst)\b\s*[)\]]?\s*[-–—:!|]*\s*|\s*(?:[-–—:|]\s*|[(\[]\s*)(?:cancel+ed|aflyst)\b[^)\]]*[)\]]?[\s!.]*$/iu;
export function statusOf(raw: string): { title: string; cancelled: boolean } {
  const m = CANCELLED.exec(raw);
  return m ? { title: (raw.slice(0, m.index) + raw.slice(m.index + m[0].length)).trim(), cancelled: true } : { title: raw.trim(), cancelled: false };
}

/** An entry as a row without what only its detail gives; null when its start or its title cannot be read. */
export function toRow(entry: Entry): Row | null {
  const e = entry.event;
  const start = copenhagen(e.start_at);
  const { title, cancelled } = statusOf(e.name ?? "");
  const place = placeOf(e);
  if (!e.api_id || !start || !title || !place) return null;
  const endAt = Date.parse(e.end_at ?? "");
  // An event of more than a day is a row on its first day, with no end.
  const end = endAt > Date.parse(e.start_at) && endAt - Date.parse(e.start_at) <= 24 * 3600_000 ? copenhagen(e.end_at) : null;
  const url = `${EVENT_URL}${e.url || e.api_id}`;
  return {
    id: e.api_id,
    title,
    date: start.date,
    time: start.time,
    endTime: end?.time ?? null,
    ...place,
    area: "cph",
    ...priceOf(entry.ticket_info),
    soldOut: entry.ticket_info?.is_sold_out ? true : null,
    cancelled,
    categories: [],
    url,
    ticketUrl: url,
    description: null,
  };
}

/** The row with what the event's own page adds: its text, Luma's categories, and sold out when the page says so. */
export const withDetail = (row: Row, d: Detail): Row => ({
  ...row,
  description: textOf(d.description_mirror),
  categories: (d.categories ?? []).map((c) => c.name).filter(Boolean),
  soldOut: row.soldOut ?? (d.sold_out ? true : null),
  // The list's price may be the members' ticket: unknown rather than a price not everyone can get.
  ...(openTickets(d).some(forMembers) ? { priceDKK: null, free: null, priceText: null } : {}),
});

export type Selection = { today: string; from: string; to: string; includeCancelled: boolean };

/** The period's rows inside the two kommuner, each event once, soonest first, and how many entries could not be read. */
export function candidates(entries: readonly Entry[], sel: Selection): { rows: Row[]; unreadable: number } {
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of entries) {
    // A link to an event on another site: Luma has no page, price or end for it, so who may come cannot be told.
    if (entry.platform === "external") continue;
    if (entry.event.visibility === "members-only") continue;
    const id = entry.event.api_id;
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    const start = copenhagen(entry.event.start_at);
    // An entry dated outside the period says nothing about it; online and far-away events are no rows.
    if (start && (start.date < sel.from || start.date > sel.to)) continue;
    if (start && !isInside(entry.event)) continue;
    const row = toRow(entry);
    if (!row) {
      unreadable++;
      continue;
    }
    if (row.cancelled && !sel.includeCancelled) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) || a.id.localeCompare(b.id));
  return { rows, unreadable };
}

export const matches = (row: Row, query: string | undefined) => {
  const words = fold(query ?? "").split(/\s+/).filter(Boolean);
  const text = fold(`${row.title} ${row.description ?? ""}`);
  return words.every((w) => text.includes(w));
};
