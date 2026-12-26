// Pure helpers that turn an event in SwingShoes' calendar into the command's row.
import { inCity, type CityId } from "../../../../cities";

type Text = string | null | undefined;
export type Entry = {
  id: number;
  kind: string;
  title: string;
  cancelled: boolean;
  url: string;
  venue: string;
  when: string;
  fee: string;
  dancing?: Text;
  genreNames?: string[] | null;
  comment?: Text;
  organiserLabel?: Text;
  date: string;
  lat?: number | null;
  lng?: number | null;
};
/** What the list says beside an event: its venue's address. */
export type Address = { id: string; address: string | null };

export type Row = {
  id: string;
  title: string;
  kind: "dance" | "music" | "workshop";
  genres: string[];
  organiser: string | null;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string;
  point: { lat: number; lng: number } | null;
  area: CityId;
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

const NAMED: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", hellip: "…" };
/** The text with its HTML entities (&amp;, &#8211;) turned back into characters, on one line; null when empty. */
export function plain(s: Text): string | null {
  const text = (s ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
  return text.replace(/\s+/g, " ").trim() || null;
}

/** What two spellings of one name share: its letters and digits. */
const letters = (s: string) => fold(plain(s) ?? "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The event's Markdown as plain lines. */
export function textOf(markdown: Text): string | null {
  const lines = (markdown ?? "").split("\n").map((line) =>
    plain(line.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^[\s.]*(?:#{1,6}|[-*+])\s+/, "").replace(/\*\*|__/g, "")),
  );
  return lines.filter(Boolean).join("\n") || null;
}

// A status before or after the title: "CANCELLED: Blues Social", "Blues Social – AFLYST", "Blues Social (sold out)".
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*|\s*[(\[]\s*)${WORD}\s*[)\]!.]*\s*$`, "iu");

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw;
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (/^(?:udsolgt|sold)/i.test(m[1]!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

/** `Mon 4 Jan, 19:30 - 22:00`, or a start alone, as its start and its end. */
export function hoursOf(when: string): { time: string | null; endTime: string | null } {
  const m = /,\s*(\d{1,2}):(\d{2})(?:\s*[-–]\s*(\d{1,2}):(\d{2}))?/.exec(when);
  const at = (h: string | undefined, min: string | undefined) => (h && min && Number(h) < 24 && Number(min) < 60 ? `${h.padStart(2, "0")}:${min}` : null);
  return { time: at(m?.[1], m?.[2]), endTime: at(m?.[3], m?.[4]) };
}

/** `Free` as free, `75 kr.` and `From 150 DKK` as their amount. Two amounts (`100-150 kr.`) give none: the text has them. */
export function priceOf(fee: Text): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const priceText = plain(fee);
  if (/^(?:free(?: entry)?|gratis)[.!]?$/i.test(priceText ?? "")) return { priceDKK: 0, free: true, priceText };
  const amount = /(?<!\d(?:\s?[-–/]\s?|[.,\s])?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?\s*(?:kr(?:oner)?\b|dkk\b|,-)/i.exec(priceText ?? "")?.[1];
  const priceDKK = amount ? Number(amount.replace(/\./g, "")) : null;
  return { priceDKK, free: priceDKK ? false : null, priceText };
}

/** The postcode in an address: `Vibevej 20, 1. tv, 2400 København` is 2400. */
const postcodeOf = (address: Text) => Number(/(?<!\d)(\d{4})\s+(?=\p{L})/u.exec(address ?? "")?.[1]) || null;
/** A box around each city's municipalities: a venue whose address has no postcode is outside when its point is. */
const BOX: Record<CityId, { lat: [number, number]; lng: [number, number] }> = {
  kbh: { lat: [55.61, 55.735], lng: [12.45, 12.66] },
  svendborg: { lat: [54.93, 55.23], lng: [10.35, 10.87] },
};
const farOut = (city: CityId, p: { lat: number; lng: number }) => p.lat < BOX[city].lat[0] || p.lat > BOX[city].lat[1] || p.lng < BOX[city].lng[0] || p.lng > BOX[city].lng[1];

export type Place = { venue: string; address: string; point: Row["point"]; area: CityId | "outside" };

/** Where an event is: its venue and the address beside it, or the address the organiser wrote as the venue. Null when that says too little. */
export function placeOf(e: Pick<Entry, "venue" | "lat" | "lng">, listed: Text, city: CityId = "kbh"): Place | null {
  const text = plain(e.venue) ?? "";
  const point = e.lat && e.lng ? { lat: e.lat, lng: e.lng } : null;
  let venue = text;
  let address = plain(listed);
  if (!address && postcodeOf(text)) {
    // "Vesterbro Bibliotek og Kulturhus, Lyrskovgade 4, 1758 København, Danmark", or a street address alone
    const own = text.replace(/,\s*(?:danmark|denmark)$/i, "");
    const m = /^([^,\d]+),\s*(.+)$/.exec(own);
    [venue, address] = m ? [m[1]!, m[2]!] : [own, own];
  }
  const postcode = postcodeOf(address);
  if (postcode ? !inCity(city, postcode) : point && farOut(city, point)) return { venue, address: address ?? "", point, area: "outside" };
  return postcode && address && venue ? { venue, address, point, area: city } : null;
}

// The associations' own meetings.
const MEETING = /general ?assembly|generalforsamling|board meeting|bestyrelsesmøde/i;
const MEMBERS = /\+\s*(?:a\s+)?(?:membership|medlemskab)|\b(?:members|medlemmer)[ -]only\b|\b(?:only|kun) for (?:members|medlemmer)\b|(?<!\b(?:no|without|intet) )\b(?:membership|medlemskab) (?:is |er )?(?:required|mandatory|needed|påkrævet)|\b(?:requires?|kræver) (?:a )?(?:valid )?(?:membership|medlemskab)/i;

/** Never a row: an association's meeting, what needs a membership, and what is no event or single workshop. */
export function leftOut(e: Entry): boolean {
  if (!/^(?:event|workshop)$/.test(e.kind) || MEETING.test(e.title)) return true;
  // Hepcats' Sunday Swing: the calendar says "Free", Hepcats and the house say a season's membership
  if (/sunday/i.test(e.title) && /indre by/i.test(e.venue)) return true;
  return MEMBERS.test(`${e.title}\n${e.fee}\n${e.comment ?? ""}`);
}

/** One event as a row, "outside" for one beyond the city; null for one with no readable date, title or place, which the command counts as unreadable. */
export function toRow(e: Entry, address: Text, city: CityId): Row | "outside" | null {
  const { title, soldOut, cancelled } = statusOf(plain(e.title) ?? "");
  const place = placeOf(e, address, city);
  if (place?.area === "outside") return "outside";
  if (!title || !isRealDate(e.date) || !e.url.startsWith("https://") || !place) return null;
  return {
    id: String(e.id),
    title,
    kind: e.kind === "workshop" ? "workshop" : e.dancing === "yes" ? "dance" : "music",
    genres: (e.genreNames ?? []).flatMap((g) => plain(g) ?? []),
    organiser: plain(e.organiserLabel),
    date: e.date,
    ...hoursOf(e.when),
    ...place,
    area: city,
    ...priceOf(e.fee),
    soldOut,
    cancelled: cancelled || e.cancelled,
    url: e.url,
    // a workshop's page is the shop's; an event sells its tickets, when it has any, on its own page
    ticketUrl: e.kind === "workshop" ? e.url : null,
    description: textOf(e.comment),
  };
}

/**
 * The calendar often has one event twice: entered twice ("…-2"), or by the organiser and by SwingShoes under another
 * title ("Monday Social" and "Lindy Hop Social Dance"). The same start at one address is one event when the titles
 * are the same, or when it ends at the same time, in the same room as far as they say, with a genre in common:
 * the blues in the lounge and the balboa in the hall next to it stay two.
 */
export function sameEvent(a: Row, b: Row): boolean {
  if (a.date !== b.date || a.time !== b.time || a.address !== b.address || a.kind !== b.kind || a.cancelled !== b.cancelled) return false;
  if (letters(a.title) === letters(b.title)) return true;
  const [x, y] = [letters(a.venue), letters(b.venue)];
  return a.endTime === b.endTime && (x.includes(y) || y.includes(x)) && a.genres.some((g) => b.genres.includes(g));
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; city: CityId; limit: number };

export function selectEvents(entries: readonly Entry[], addresses: readonly Address[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const addressOf = new Map(addresses.map((a) => [a.id, a.address]));
  const rows: Row[] = [];
  let unreadable = 0;
  // the first entered comes first, and is the one kept of two
  for (const entry of [...entries].sort((a, b) => a.id - b.id)) {
    // An entry dated outside the period says nothing about it.
    if ((isRealDate(entry.date) && (entry.date < sel.from || entry.date > sel.to)) || leftOut(entry)) continue;
    const row = toRow(entry, addressOf.get(String(entry.id)), sel.city);
    if (!row) unreadable++;
    if (!row || row === "outside" || rows.some((r) => sameEvent(r, row))) continue;
    rows.push(row);
  }
  const events = rows
    .filter((r) => sel.includeCancelled || !r.cancelled)
    .filter((r) => words.every((w) => fold(`${r.title} ${r.genres.join(" ")} ${r.organiser ?? ""} ${r.venue} ${r.description ?? ""}`).includes(w)))
    .sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "SwingShoes (swingshoes.dk)",
    total: events.length,
    // The calendar is of upcoming events, and may drop today's once they are over.
    complete: sel.from > sel.today && unreadable === 0 && events.length <= sel.limit,
    unreadable,
    events: events.slice(0, sel.limit),
  };
}
