// Pure helpers that turn an event in the Wix Events widgets on Knock Knock's front page into the command's row.

export const ORIGIN = "https://www.knockknockcomedyclub.com";
export const VENUE = "Knock Knock Comedy Club";
export const ADDRESS = "Vimmelskaftet 41, 1161 København K";
const ZONE = "Europe/Copenhagen";

// Wix Events' numbers: an event's status, its registration's type and status.
const CANCELED = 3;
const RSVP = 1;
const TICKETS = 2;
const EXTERNAL = 3;
const OPEN_TICKETS = 5;
const OPEN_EXTERNAL = 6;

type Text = string | null | undefined;
type Amount = { amount?: Text } | null | undefined;
export type Entry = {
  id: string;
  title: string;
  description?: Text;
  slug?: Text;
  status?: number | null;
  scheduling: { config: { startDate?: Text; endDate?: Text; scheduleTbd?: boolean | null } };
  location?: {
    name?: Text;
    address?: Text;
    fullAddress?: { streetAddress?: { name?: Text; number?: Text } | null; postalCode?: Text; city?: Text } | null;
  } | null;
  registration?: {
    type?: number | null;
    status?: number | null;
    ticketing?: { lowestTicketPrice?: Amount; highestTicketPrice?: Amount; soldOut?: boolean | null } | null;
    external?: { registration?: Text } | null;
  } | null;
};
export type Widget = { events?: { events: Entry[]; hasMore: boolean } | null };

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

/** The text on one line; null when empty. */
export function plain(s: Text): string | null {
  return (s ?? "").replace(/\s+/g, " ").trim() || null;
}

const CLOCK = new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** A UTC timestamp (`2026-12-21T18:30:00.000Z`) as the date and clock time in Copenhagen; null for anything else. */
export function copenhagen(iso: Text): { date: string; time: string } | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(iso)) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = Object.fromEntries(CLOCK.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

const amount = (a: Amount): number | null => {
  const n = a?.amount != null && /^\d+(\.\d+)?$/.test(a.amount) ? Number(a.amount) : null;
  return n === null ? null : Math.round(n * 100) / 100;
};
const kr = (n: number) => n.toFixed(2).replace(".", ",").replace(/,00$/, "");

/**
 * The ticket price as the front page states it, with Wix's service fee in it (35,88 kr. for a 35 kr. ticket).
 * Two prices give no amount: the text has them. Free only for tickets that cost nothing; a free sign-up (RSVP) is
 * a condition, so `free` is null and the text says it.
 */
export function priceOf(reg: Entry["registration"]): Pick<Row, "priceDKK" | "free" | "priceText"> {
  if (reg?.type === RSVP) return { priceDKK: null, free: null, priceText: "Gratis med tilmelding" };
  const low = amount(reg?.ticketing?.lowestTicketPrice);
  const high = amount(reg?.ticketing?.highestTicketPrice) ?? low;
  if (reg?.type !== TICKETS || low === null || high === null) return { priceDKK: null, free: null, priceText: null };
  if (high === 0) return { priceDKK: 0, free: true, priceText: "Gratis" };
  if (low !== high) return { priceDKK: null, free: low === 0 ? null : false, priceText: `${kr(low)}–${kr(high)} kr. inkl. gebyr` };
  return { priceDKK: low, free: false, priceText: `${kr(low)} kr. inkl. gebyr` };
}

/** The venue's address as the row's: street and number, postcode and town; null when the event has no place. */
function addressOf(place: Entry["location"]): string | null {
  if (!place) return ADDRESS;
  const f = place.fullAddress;
  const street = plain([f?.streetAddress?.name, f?.streetAddress?.number].filter(Boolean).join(" "));
  if (street) return plain([street, plain([f?.postalCode, f?.city].filter(Boolean).join(" "))].filter(Boolean).join(", "));
  return plain(place.address?.replace(/,\s*Danmark$/i, "")) ?? (place.name ? null : ADDRESS);
}

/** One event as a row; null for one with no readable start or title, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const start = e.scheduling.config.scheduleTbd ? null : copenhagen(e.scheduling.config.startDate);
  const title = plain(e.title);
  if (!start || !title) return null;
  const startMs = new Date(e.scheduling.config.startDate!).getTime();
  const endMs = new Date(e.scheduling.config.endDate ?? "").getTime();
  // an end within the day after the start: a late show ends after midnight
  const endTime = endMs > startMs && endMs - startMs < 24 * 3600_000 ? copenhagen(e.scheduling.config.endDate)?.time ?? null : null;
  const reg = e.registration;
  const url = e.slug && /^[\w-]+$/.test(e.slug) ? `${ORIGIN}/events/${e.slug}` : ORIGIN;
  const external = reg?.external?.registration ?? "";
  return {
    // Wix gives each showing its own event and id
    id: e.id,
    title,
    date: start.date,
    time: start.time,
    endTime,
    venue: plain(e.location?.name) ?? VENUE,
    address: addressOf(e.location),
    area: "kbh",
    ...priceOf(reg),
    soldOut: reg?.ticketing?.soldOut === true ? true : null,
    cancelled: e.status === CANCELED,
    url,
    ticketUrl:
      reg?.type === EXTERNAL && reg.status === OPEN_EXTERNAL && external.startsWith("https://")
        ? external
        : reg?.type === TICKETS && reg.status === OPEN_TICKETS
          ? url
          : null,
    description: plain(e.description),
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(widgets: readonly Widget[], sel: Selection) {
  const lists = widgets.flatMap((w) => (w.events ? [w.events] : []));
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  // The widgets list the coming events soonest first, each up to its own length: past the last date any of them
  // lists, events may be cut.
  let last = "";
  for (const entry of lists.flatMap((l) => l.events)) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    const row = toRow(entry);
    if (!row) {
      // An event dated outside the period says nothing about it.
      const start = copenhagen(entry.scheduling.config.startDate)?.date;
      if (!start || (start >= sel.from && start <= sel.to)) unreadable++;
      continue;
    }
    if (row.date > last) last = row.date;
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  // With nothing listed, the list is whole only when no widget says there is more.
  const listed = last ? sel.to < last : !lists.some((l) => l.hasMore);
  return {
    source: "Knock Knock Comedy Club (knockknockcomedyclub.com)",
    total: rows.length,
    // The widgets list coming events: one that has started may be gone.
    complete: sel.from > sel.today && listed && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
