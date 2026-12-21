// Pure helpers that turn the showings on Sauna Svala's Understory pages into the command's rows.

export const ORIGIN = "https://sauna-svala.understory.io";
export const VENUE = "Sauna Svala";

type Text = string | null | undefined;
export type Price = { amountCents: number; currency: string; exponent?: number | null } | null | undefined;
export type Place = { displayName?: string[] | null } | null | undefined;
/** One showing (Understory's "event") of a gus type, as its page's data lists it. */
export type Showing = {
  eventId: string;
  experienceName?: Text;
  startTime: string;
  endTime?: Text;
  timeZone?: Text;
  location?: Place;
  status?: Text;
  price?: Price;
  description?: Text;
  checkoutHref?: Text;
};
/** One gus type's page (Understory's "experience"): its text, its price and its showings. */
export type Experience = {
  experience: { id: string; name: string; description?: Text };
  events: Showing[];
  defaultPrice?: Price;
  showFromPrice?: boolean | null;
  /** The page could not ask for its dates, so its list says nothing. */
  availabilityUnavailable?: boolean | null;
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

/** The id in a link to a gus type's page (`/experience/fa53…`, with a language or the origin before it); undefined for another link. */
export const idOf = (href: string): string | undefined => /\/experience\/([A-Za-z0-9-]+)\/?(?:[?#]|$)/.exec(href)?.[1];

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const plain = (s: Text): string | null => (s ?? "").replace(/\s+/g, " ").trim() || null;
/** The text without its Markdown: `**` around bold words, a backslash at a line's end. */
const prose = (s: Text): string | null => plain((s ?? "").replace(/\*\*|\\(?=\s|$)/g, ""));

/** `2026-12-28T19:00:00` in Copenhagen as its day and clock time; null for anything else. */
export function localOf(text: Text, zone: Text): { date: string; time: string } | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(text ?? "");
  // the page gives each start in the place's own time, so one with a Z or an offset is not read; every place of Sauna Svala's is in Denmark
  if (!m || zone !== "Europe/Copenhagen" || !isRealDate(m[1]!) || Number(m[2]) > 23 || Number(m[3]) > 59) return null;
  return { date: m[1]!, time: `${m[2]}:${m[3]}` };
}

/** The place's lines (`Sluseholmen 2 - 4`, `2450 København`) as one address, and its postcode (`362 56` in Sweden is 36256); null when it has none. */
export function placeOf(place: Place): { address: string; postcode: number } | null {
  const lines = (place?.displayName ?? []).map((l) => plain(l)).filter((l): l is string => !!l);
  const code = lines.map((l) => /^(\d{4}|\d{3} \d{2})(?!\d)/.exec(l)?.[1]).find(Boolean);
  return code ? { address: lines.join(", "), postcode: Number(code.replace(" ", "")) } : null;
}

/**
 * Whether a postcode is in Københavns or Frederiksberg Kommune: 1000-2450 (Amager's 2300 too), 2500 Valby, 2700
 * Brønshøj, 2720 Vanløse. Sneglen at Amagerstrandvej 301 is 2770 Kastrup, in Tårnby, though Understory calls it
 * "København S".
 */
export const inKommunerne = (postcode: number): boolean => (postcode >= 1000 && postcode <= 2450) || [2500, 2700, 2720].includes(postcode);

/** A session only members may book. Sauna Svala sells single tickets to all now; a member discount is no such thing. */
const MEMBERS_TITLE = /(?<!\p{L})(?:medlemsgus|medlemsaften|for medlemmer|members?[- ]only|for members)(?!\p{L})/iu;
const MEMBERS_TEXT = /(?<!\p{L})(?:kun for medlemmer|members only)(?!\p{L})/iu;
export const isMembersOnly = (title: string, description: string | null): boolean => MEMBERS_TITLE.test(title) || MEMBERS_TEXT.test(description ?? "");

/** The ticket's price (`amountCents` 20000 is 200 kr.), "Fra" when other tickets cost more; free only when it costs nothing and there is no other ticket. */
export function priceOf(price: Price, from: boolean): Pick<Row, "priceDKK" | "free" | "priceText"> {
  if (!price || price.currency.toUpperCase() !== "DKK") return { priceDKK: null, free: null, priceText: null };
  const priceDKK = price.amountCents / 10 ** (price.exponent ?? 2);
  if (priceDKK === 0) return from ? { priceDKK: null, free: null, priceText: "Fra 0 kr." } : { priceDKK: 0, free: true, priceText: "Gratis" };
  return { priceDKK, free: false, priceText: `${from ? "Fra " : ""}${priceDKK} kr.` };
}

/**
 * One showing as a row; "out" for one held outside Københavns and Frederiksberg Kommune or only for members, which is
 * no row; null for one whose start or postcode cannot be read, which the command counts.
 */
export function toRow(x: Experience, e: Showing): Row | "out" | null {
  const title = plain(e.experienceName) ?? plain(x.experience.name) ?? "";
  const description = prose(e.description) ?? prose(x.experience.description);
  const place = placeOf(e.location);
  if ((place && !inKommunerne(place.postcode)) || isMembersOnly(title, description)) return "out";
  const start = localOf(e.startTime, e.timeZone);
  if (!place || !start || !title) return null;
  const end = localOf(e.endTime, e.timeZone);
  const checkout = e.checkoutHref ?? "";
  return {
    // Understory's own id of the showing: two times on a day are two ids
    id: e.eventId,
    title,
    date: start.date,
    time: start.time,
    // a course over two days ends on another day than the one its row is on
    endTime: end && end.date === start.date && end.time > start.time ? end.time : null,
    venue: VENUE,
    address: place.address,
    area: "cph",
    ...priceOf(e.price ?? x.defaultPrice, x.showFromPrice === true),
    soldOut: e.status === "soldOut" ? true : null,
    cancelled: /cancel/i.test(e.status ?? ""),
    url: `${ORIGIN}/experience/${encodeURIComponent(x.experience.id)}`,
    ticketUrl: checkout.startsWith("/") ? ORIGIN + checkout : null,
    description,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(experiences: readonly Experience[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  const unavailable = experiences.some((x) => x.availabilityUnavailable === true);
  for (const x of experiences) {
    for (const e of x.events) {
      const row = toRow(x, e);
      if (row === "out") continue;
      if (!row) {
        // A showing dated outside the period says nothing about it.
        const date = /^(\d{4}-\d{2}-\d{2})/.exec(e.startTime ?? "")?.[1];
        if (!date || (date >= sel.from && date <= sel.to)) unreadable++;
        continue;
      }
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (row.date < sel.from || row.date > sel.to) continue;
      if (row.cancelled && !sel.includeCancelled) continue;
      if (!words.every((w) => fold(`${row.title} ${row.description ?? ""}`).includes(w))) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"} ${a.id}`.localeCompare(`${b.date} ${b.time ?? "99:99"} ${b.id}`));
  return {
    source: "Sauna Svala (sauna-svala.understory.io)",
    total: rows.length,
    // The pages list showings from today on, and may drop today's once they have begun.
    complete: sel.from > sel.today && !unavailable && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
