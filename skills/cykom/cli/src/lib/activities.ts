// Pure helpers for CYKOM's activities: which cards are in the city, their day, the meeting point and the rows.
import { inCity, type CityId } from "../../../../cities";

export const ORIGIN = "https://explore.cykom.com";
export const ZONE = "Europe/Copenhagen";

/** `mokkarunners-sunday-run-coffee-3237` from a card's link; null for any other link (a location, a category). */
export function slugOf(href: string | null | undefined): string | null {
  const m = /^(?:https?:\/\/[^/]+)?\/activities\/([a-z0-9-]+)\/?$/.exec(href ?? "");
  return m && m[1] !== "location" ? m[1]! : null;
}

/** The activity's number, which stays when its title (and so its slug) changes. */
export const idOf = (slug: string): string => /-(\d+)$/.exec(slug)?.[1] ?? slug;

/** The calendar day `n` days after `date`. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const isRealDate = (s: string): boolean => {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** The Copenhagen date and clock of an instant: `2026-12-17T06:00:00+00:00` is 2026-12-17 07:00. */
export function copenhagenOf(iso: string): { date: string; time: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/**
 * The day a card shows, in Copenhagen time: "Today at 19:00", "Tomorrow at 07:00" or "Sat 19 Dec · 10:00". The card
 * has no year: it is the first from yesterday on whose weekday fits, as the page lists only upcoming activities.
 * Null when the text is none of these; the activity's own page then tells.
 */
export function cardDay(text: string | null | undefined, today: string): string | null {
  const t = (text ?? "").trim().toLowerCase();
  if (/^today\b/.test(t)) return today;
  if (/^tomorrow\b/.test(t)) return addDays(today, 1);
  const m = /^([a-z]{3})[a-z]*\.?,?\s+(\d{1,2})\.?\s+([a-z]{3})/.exec(t);
  if (!m) return null;
  const weekday = WEEKDAYS.indexOf(m[1]!);
  const month = MONTHS.indexOf(m[3]!);
  if (weekday < 0 || month < 0) return null;
  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1]) {
    const date = `${y}-${String(month + 1).padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
    if (isRealDate(date) && date >= addDays(today, -1) && new Date(`${date}T12:00:00Z`).getUTCDay() === weekday) return date;
  }
  return null;
}

/** A card's place: the line after its day ("Copenhagen", "2150 København", "Vesterbro/Kongens Enghave"); null when the next line is a run's distance and pace, or there is none. */
export const placeOf = (meta: readonly string[]): string | null => {
  const place = meta[1]?.trim();
  return place && !/\d\s*(?:km|min)\b/i.test(place) ? place : null;
};

/**
 * Whether the site's place is in the city. CYKOM names a place by its city, a postcode and city,
 * or a district: the Copenhagen listing leaves out the districts' activities, so the whole list is read and kept by this.
 * A place it names otherwise (a street abroad, "2801 Alaskan Wy") is left out; one it does not name is read from the page.
 */
const NAMES: Record<CityId, RegExp> = {
  kbh: /(?<!\p{L})(?:københavn|kobenhavn|kbh|copenhagen|frederiksberg|vesterbro|kongens enghave|nørrebro|nordvest|østerbro|amager|islands brygge|sundby|valby|vanløse|brønshøj|husum|bispebjerg|indre by|christianshavn|refshaleøen|nordhavn|sydhavn|ørestad(?:en)?)(?!\p{L})/iu,
  svendborg: /(?<!\p{L})(?:svendborg|thurø|tåsinge|troense|vester skerninge|ollerup|stenstrup|skårup|vejstrup|oure|gudme|gudbjerg|hesselager|lundeborg)(?!\p{L})/iu,
};
/** A postcode alone, or with a district's letters after it ("2200 N"): with a street or an unknown town it is no Danish one. */
const POSTCODE = /^(\d{4})(?:\s+\p{L}{1,3}\.?)?$/iu;
export const isIn = (city: CityId, place: string | null | undefined): boolean => !!place && (NAMES[city].test(place) || inCity(city, POSTCODE.exec(place.trim())?.[1]) === true);

/** Minutes of an ISO 8601 duration such as `PT2H20M`; null when it is none. */
export function minutesOf(duration: string | null | undefined): number | null {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?$/.exec(duration ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
}

/** The clock `minutes` after `time` on the same day; null past midnight or without either. */
export function endOf(time: string | null, minutes: number | null): string | null {
  if (!time || !minutes) return null;
  const total = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + minutes;
  return total < 24 * 60 ? `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}` : null;
}

const PIN = /^\s*📍\uFE0F?\s*(.+)$/u;
const LABELLED = /^\s*(?:meeting point|mødested|address|adresse)\s*:\s*(.+)$/iu;
const LABEL = /^(?:start|meeting point|mødested|location|sted|address|adresse|where|hvor)\s*:\s*/iu;

/** "We meet at Café Segalls and head out", "Join us at Mokkariet for …": the name after it, one to four words in capitals. */
const MEET = /(?:\b[Mm]eet(?:ing)?(?: up)? at|\b[Jj]oin us at|(?<![\p{L}])[Mm]ødes (?:ved|på|foran))\s+([\p{Lu}][\p{L}\p{N}'’-]*(?:\s+(?:&|[\p{Lu}][\p{L}\p{N}'’-]*)){0,3})/u;
/** The city, or a name that goes on in lower case ("Copenhagen's lakes"): no place's name. */
const NO_NAME = /^(?:copenhagen|københavn|kbh)$|['’]s$/i;

/**
 * The meeting point a description names on a line of its own ("📍 Mokkariet, Jagtvej 72", "Mødested: …"): the name
 * before the first comma is the venue when it holds no number, the rest the address. A line without a number is a
 * venue alone. Else a name the text says it meets at ("We meet at Café Segalls", #308), as a venue. Null when it
 * names none: the organisers' free text is not guessed at beyond that.
 */
export function meetingPoint(description: string | null | undefined): { venue: string | null; address: string | null } | null {
  for (const line of (description ?? "").split(/\r?\n/)) {
    const m = PIN.exec(line) ?? LABELLED.exec(line);
    const text = m?.[1]!.replace(LABEL, "").replace(/\s+/g, " ").replace(/[\s,.;]+$/, "").trim();
    if (!text || /^(?:tba|tbd|to be announced)\b/i.test(text)) continue;
    if (!/\d/.test(text)) return { venue: text, address: null };
    const [first, ...rest] = text.split(",").map((p) => p.trim()).filter(Boolean);
    return !/\d/.test(first!) && rest.length ? { venue: first!, address: rest.join(", ") } : { venue: null, address: [first, ...rest].join(", ") };
  }
  const met = MEET.exec(description ?? "")?.[1]!.replace(/\s+&$/, "");
  return met && !NO_NAME.test(met) ? { venue: met, address: null } : null;
}

export interface Card {
  href: string | null;
  title: string | null;
  meta: string[];
  pills: string[];
  organiser: string | null;
}
export interface Page {
  name: string;
  startDate: string;
  eventStatus?: string | null;
  isAccessibleForFree?: boolean | null;
  offers?: { price?: string | number | null; priceCurrency?: string | null; availability?: string | null } | null;
  description?: string | null;
  organizer?: { name?: string | null } | null;
  location?: { name?: string | null; address?: { addressLocality?: string | null } | null } | null;
  maximumAttendeeCapacity?: number | null;
  duration?: string | null;
  sport?: string | null;
}

const tail = (url: string | null | undefined): string | null => url?.split("/").pop() || null;
const clean = (s: string | null | undefined): string | null => s?.replace(/\s+/g, " ").trim() || null;

/** One row from an activity's page and its card; null when the page's start is no instant. */
export function toRow(slug: string, page: Page, card: Card, city: CityId) {
  const at = copenhagenOf(page.startDate);
  if (!at) return null;
  const meeting = meetingPoint(page.description);
  const organiser = clean(page.organizer?.name) ?? clean(card.organiser);
  const price = page.offers?.price == null || page.offers.price === "" ? null : Number(page.offers.price);
  const priceDKK = price !== null && Number.isFinite(price) && (page.offers?.priceCurrency ?? "DKK") === "DKK" ? price : null;
  const status = tail(page.eventStatus);
  return {
    id: idOf(slug),
    title: clean(page.name)!,
    date: at.date,
    time: at.time,
    endTime: endOf(at.time, minutesOf(page.duration)),
    venue: meeting?.venue ?? organiser,
    address: meeting?.address ?? null,
    area: city,
    place: clean(page.location?.address?.addressLocality) ?? clean(page.location?.name) ?? placeOf(card.meta),
    organiser,
    categories: card.pills.map((p) => p.trim()).filter(Boolean),
    sport: clean(page.sport),
    free: page.isAccessibleForFree ?? (priceDKK === null ? null : priceDKK === 0),
    priceDKK,
    capacity: Number.isInteger(page.maximumAttendeeCapacity) && page.maximumAttendeeCapacity! > 0 ? page.maximumAttendeeCapacity! : null,
    status,
    soldOut: /soldout/i.test(page.offers?.availability ?? ""),
    cancelled: /cancelled|postponed/i.test(status ?? ""),
    url: `${ORIGIN}/activities/${slug}`,
    // Signing up is in CYKOM's app; the page links to it.
    ticketUrl: null as string | null,
    description: page.description?.trim() || null,
  };
}
export type Row = NonNullable<ReturnType<typeof toRow>>;

/** The number in the page's header, "62 upcoming activities available"; null when it holds none. */
export const countOf = (text: string): number | null => {
  const m = /(\d+)/.exec(text);
  return m ? Number(m[1]) : null;
};
