// Pure helpers that turn an event card on Salsa Vida's Copenhagen guide into the command's row.

export const GUIDE_URL = "https://www.salsavida.com/guides/denmark/copenhagen/";
const ZONE = "Europe/Copenhagen";

type Text = string | null | undefined;
/** One event card in the guide's day list, with the schema.org fields it carries. */
export type Entry = {
  id: Text /* data-sv-source-event-id: the event's, the same for each of its dates */;
  title: Text;
  url: Text;
  start: Text /* 2026-12-20T18:30:00+01:00 */;
  hours: Text /* 6:30 PM - 11:00 PM */;
  format: Text /* Class & Social */;
  dances: Text /* salsa,bachata: what is danced at the social */;
  style: Text /* Salsa: the class's dance */;
  freeTrait: Text /* "Free" when the card says so */;
  price: Text /* 80.00 */;
  currency: Text;
  offerUrl: Text;
  availability: Text;
  status: Text;
  description: Text;
  venue: Text;
  street: Text /* Nyelandsvej 75A, 2000 Frederiksberg, Denmark */;
  lat: Text;
  lng: Text;
  organiser: Text;
  organiserUrl: Text;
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
  dances: string[];
  format: string | null;
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  organiser: string | null;
  organiserUrl: string | null;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const addDays = (date: string, n: number): string => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const clean = (s: Text): string | null => s?.replace(/\s+/g, " ").trim() || null;
const https = (s: Text): string | null => (s?.trim().startsWith("https://") ? s.trim() : null);

/** `2026-12-20T18:30:00+01:00` as its day and clock time in Copenhagen; null without an offset or a real time. */
export function startOf(text: Text): { date: string; time: string } | null {
  const s = text?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/.test(s)) return null;
  const at = new Date(s);
  if (Number.isNaN(at.getTime())) return null;
  const date = at.toLocaleDateString("sv-SE", { timeZone: ZONE });
  const time = at.toLocaleTimeString("sv-SE", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return { date, time };
}

/** `7:00 PM - 1:00 AM` as its end, 01:00; null when the card gives no end. */
export function endOf(hours: Text): string | null {
  const m = /[-–]\s*(\d{1,2})(?::(\d{2}))?\s*([AP]M)\s*$/i.exec(hours?.trim() ?? "");
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12 || Number(m[2] ?? 0) > 59) return null;
  const h = (Number(m[1]) % 12) + (/p/i.test(m[3]!) ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`;
}

/** The postcode of `Colbjørnsensgade 11, 1652 Copenhagen V, Denmark`; null when it has none. */
export const postcodeOf = (street: Text): number | null => {
  const m = /(?:^|,)\s*(\d{4})\s+\p{L}/u.exec(street ?? "");
  return m ? Number(m[1]) : null;
};

/** Københavns and Frederiksberg Kommune by postcode: 1000-2450 (Frederiksberg's 2000 among them), Valby, Brønshøj, Vanløse. */
export const inCity = (postcode: number): boolean => (postcode >= 1000 && postcode <= 2450) || [2500, 2700, 2720].includes(postcode);

/**
 * The offer's price. A price of 0 is free only when the card also says Free (open to all); a 0 it does not mark is not
 * known. The site gives one price, the lowest when there are several: the text says DKK as the site does.
 */
export function priceOf(e: Pick<Entry, "price" | "currency" | "freeTrait">): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const amount = /^\d+(?:\.\d+)?$/.test(e.price?.trim() ?? "") ? Number(e.price) : null;
  const currency = clean(e.currency)?.toUpperCase() ?? "DKK";
  if (amount === null) return { priceDKK: null, free: null, priceText: null };
  if (amount === 0) return /\bfree\b/i.test(e.freeTrait ?? "") ? { priceDKK: 0, free: true, priceText: "Free" } : { priceDKK: null, free: null, priceText: null };
  const shown = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return currency === "DKK" ? { priceDKK: amount, free: false, priceText: `${shown} DKK` } : { priceDKK: null, free: false, priceText: `${shown} ${currency}` };
}

const DANCE_NAMES: Record<string, string> = { salsa: "Salsa", bachata: "Bachata", kizomba: "Kizomba", zouk: "Zouk" };
const dancesOf = (e: Pick<Entry, "dances" | "style">): string[] => {
  const words = (e.dances ?? "").split(",").map((w) => w.trim().toLowerCase()).filter(Boolean);
  const named = [...new Set(words)].map((w) => DANCE_NAMES[w] ?? w[0]!.toUpperCase() + w.slice(1));
  return named.length ? named : clean(e.style) ? [clean(e.style)!] : [];
};

const point = (lat: Text, lng: Text): Row["point"] => {
  const [a, b] = [Number(lat), Number(lng)];
  return lat && lng && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 ? { lat: a, lng: b } : null;
};

/** One card as a row; null for one with no readable id, start, title, page or postcode, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const id = /^\d+$/.test(e.id?.trim() ?? "") ? e.id!.trim() : null;
  const start = startOf(e.start);
  const title = clean(e.title);
  const url = https(e.url);
  const street = clean(e.street);
  if (!id || !start || !title || !url || postcodeOf(street) === null) return null;
  const status = e.status ?? "";
  return {
    // the card's id is the event's, the same for each of its dates and starts
    id: `${id}-${start.date}-${start.time.replace(":", "")}`,
    title,
    date: start.date,
    time: start.time,
    endTime: endOf(e.hours),
    venue: clean(e.venue) ?? street!.split(",")[0]!,
    address: street!.replace(/,\s*(?:Denmark|Danmark)\s*$/i, ""),
    point: point(e.lat, e.lng),
    area: "cph",
    dances: dancesOf(e),
    format: clean(e.format),
    ...priceOf(e),
    soldOut: /SoldOut$/i.test(e.availability ?? "") ? true : null,
    cancelled: /Event(?:Cancelled|Postponed)$/i.test(status),
    url,
    ticketUrl: https(e.offerUrl),
    organiser: clean(e.organiser),
    organiserUrl: https(e.organiserUrl),
    description: clean(e.description),
  };
}

/** How many days from its first the guide's list holds: `const dayWindow = 14;` in the page's script; null when no script says. */
export const windowDaysOf = (scripts: readonly (string | null)[]): number | null => {
  for (const s of scripts) {
    const m = /\bdayWindow\s*=\s*(\d{1,3})\s*;/.exec(s ?? "");
    if (m && Number(m[1]) > 0) return Number(m[1]);
  }
  return null;
};

export type Guide = { windowStart: string | null; scripts: (string | null)[]; events: Entry[] };
export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(guide: Guide, sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of guide.events) {
    const postcode = postcodeOf(entry.street);
    // the guide also lists what is in the suburbs (Lyngby, Hvidovre): not the city
    if (postcode !== null && !inCity(postcode)) continue;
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
    if (!words.every((w) => fold(`${row.title} ${row.venue} ${row.dances.join(" ")} ${row.organiser ?? ""} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  const start = guide.windowStart && isRealDate(guide.windowStart) ? guide.windowStart : null;
  const days = windowDaysOf(guide.scripts);
  // The page lists the days from its first (today) for dayWindow days; a later day is on a page the CLI does not load.
  const covered = start !== null && days !== null && sel.from >= start && sel.to <= addDays(start, days - 1);
  return {
    source: "Salsa Vida (salsavida.com)",
    total: rows.length,
    // The guide may drop today's events once they have begun.
    complete: covered && sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
