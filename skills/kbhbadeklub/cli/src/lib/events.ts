// Pure helpers that turn an activity in Københavns Badeklub's list into the command's row.

/** The club's floating sauna at Havnebadet Fisketorvet: the one SvømKBH (the municipality's baths) names as open to the public, at selected times, through the club. */
export const FISKETORVET = { venue: "Københavns Badeklub, flydende sauna ved Fisketorvet", address: "Kalvebod Brygge 55, 1560 København V" };
/** The club's other sauna, at Badezone Halfdansgade on Islands Brygge; the site gives it no street number. */
export const ISLANDS_BRYGGE = { venue: "Københavns Badeklub, sauna ved Badezone Halfdansgade (Islands Brygge)", address: null };
export const SITE = "https://kbhbadeklub.dk";
/** Activities asked for in one request; the list of a month holds about 80. */
export const PER_PAGE = 200;
/** Time zones whose clock is Copenhagen's; the list gives its times on the clock of `meta.timezone`. */
export const CPH_CLOCK = ["Europe/Copenhagen", "Europe/Oslo", "Europe/Stockholm", "Europe/Berlin"];

type Text = string | null | undefined;
export type Entry = {
  id: string;
  title: string;
  category?: Text;
  start: string;
  end?: Text;
  allDay?: boolean | null;
  location?: unknown;
  paid?: boolean | null;
  price?: number | null;
  full?: boolean | null;
  membersOnly: boolean;
  guestsAllowed?: boolean | null;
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

/** `2026-12-22T19:00:00`, on Copenhagen's clock, as its day and time; null for anything else (an instant with a zone included). */
export function clockOf(text: Text): { date: string; time: string } | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(text ?? "");
  if (!m || !isRealDate(m[1]!) || Number(m[2]) > 23 || Number(m[3]) > 59) return null;
  return { date: m[1]!, time: `${m[2]}:${m[3]}` };
}

// A status before or after the title: "AFLYST: Guest gus", "Guest gus – cancelled".
const WORD = String.raw`(udsolgt|sold out|aflyst|cancell?ed|udskudt|postponed)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw.replace(/\s+/g, " ").trim();
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (/^(udsolgt|sold)/i.test(m[1] ?? m[2]!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

/**
 * Only a gus that someone who is no member can book: the list's own `membersOnly` and `guestsAllowed`, and no "member"
 * in its category or title ("Member gus", "Nytårsgus" in the category Member gus). The guest sauna (a two-hour sauna
 * booking, no gus) is left out too: it is a sauna slot, not an event ("Guest sauna, August" is no gus either).
 */
export function isGuestGus(e: Entry): boolean {
  const words = `${e.category ?? ""} ${e.title}`;
  return !e.membersOnly && e.guestsAllowed !== false && /gus(?!\p{L})/iu.test(words) && !/member|medlem/i.test(words);
}

/** The text of the row's place, when the list gives one: a string, or an object with a name or an address. */
function placeText(location: unknown): string {
  if (typeof location === "string") return location.trim();
  if (location && typeof location === "object") {
    const o = location as Record<string, unknown>;
    return [o.name, o.title, o.address, o.street].filter((x) => typeof x === "string" && x.trim()).join(", ");
  }
  return "";
}

/** Which of the club's two saunas: the row's place, else a sauna its title names, else Fisketorvet. */
export function saunaOf(e: Entry): { venue: string; address: string | null } {
  const place = placeText(e.location);
  for (const text of [place, e.title]) {
    if (/islands brygge|halfdans/i.test(text)) return ISLANDS_BRYGGE;
    if (/fisketorv|kalvebod/i.test(text)) return FISKETORVET;
  }
  return place ? { venue: place, address: null } : FISKETORVET;
}

/** One activity as a row; null for one with no readable start or title, which the command counts as unreadable. */
export function toRow(e: Entry): Row | null {
  const start = clockOf(e.start);
  const { title, ...status } = statusOf(e.title);
  if (!start || !title || !/^\d+$/.test(e.id)) return null;
  const end = clockOf(e.end);
  const price = e.price ?? null;
  // A gus that costs nothing and is open to guests is free for all; a price on it is per person and session.
  const free = price === 0 && e.paid !== true;
  const url = `${SITE}/da/activities/${e.id}`;
  return {
    id: e.id,
    title,
    date: start.date,
    time: e.allDay ? null : start.time,
    endTime: e.allDay || end?.date !== start.date ? null : end.time,
    ...saunaOf(e),
    area: "kbh",
    priceDKK: price,
    free: free ? true : price ? false : null,
    priceText: free ? "Gratis" : price ? `${price} kr.` : null,
    soldOut: e.full || status.soldOut ? true : null,
    cancelled: status.cancelled,
    url,
    ticketUrl: url,
    description: null,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number; truncated: boolean };

export function selectEvents(entries: readonly Entry[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of entries) {
    if (!isGuestGus(entry)) continue;
    const row = toRow(entry);
    if (!row) {
      // An entry dated outside the period says nothing about it.
      const start = clockOf(entry.start);
      if (!start || (start.date >= sel.from && start.date <= sel.to)) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.venue}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Københavns Badeklub (kbhbadeklub.dk)",
    total: rows.length,
    // Today's sessions may already be over; paging that stopped early or a row that could not be read may hide some.
    complete: sel.from > sel.today && unreadable === 0 && !sel.truncated && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
