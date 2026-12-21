// Pure helpers that turn an event in Bodenhoffs Bageri's calendar on bodenhoffs.dk/events into the command's row.

export const EVENTS_URL = "https://www.bodenhoffs.dk/events";
/** Where the bakery's own events are booked: the shop's list of them. */
export const SHOP_URL = "https://www.bodenhoffs.dk/shop-nu/events";

type Text = string | null | undefined;
export type Entry = {
  id: number;
  titel?: Text;
  sted?: Text;
  start?: Text;
  slut?: Text;
  pris?: number | null;
  enhed?: Text;
  ledige?: number | null;
  status?: Text;
  maerkat?: Text;
  link?: Text;
};
export type Card = { id: string | null; text: string[] | null };

export type Row = {
  id: string;
  title: string;
  category: string | null;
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
const clean = (s: Text) => (s ?? "").replace(/\s+/g, " ").trim();

/**
 * The places the calendar names, as the site writes them, with the house's own name and its full address. The text
 * is free ("Champagnekælderen Nørre Søgade 21 1370 København" has no comma), so the known ones are named here.
 */
const PLACES: { match: string; venue: string; address: string }[] = [
  { match: "torvegade 50", venue: "Bodenhoff Christianshavn", address: "Torvegade 50, 1400 København K" },
  { match: "skolegade 19a", venue: "Bodenhoff Valby", address: "Skolegade 19A, 2500 Valby" },
  { match: "finsensvej 54", venue: "Bodenhoff", address: "Finsensvej 54, 2000 Frederiksberg" },
  { match: "otto busses vej 7x", venue: "SaunaYard", address: "Otto Busses Vej 7X, 2450 København SV" },
  { match: "nørre søgade 21", venue: "Champagnekælderen", address: "Nørre Søgade 21, 1370 København K" },
];
const INSIDE_TOWN = /(?:^|[\s,])(?:københavn|copenhagen|frederiksberg|valby|vanløse|brønshøj)(?:\s(?:k|v|n|ø|s|nv|sv|c))?$/iu;
/** Københavns and Frederiksberg Kommune: 1000-2450 (Frederiksberg 2000 and Amager 2300 in it), Valby, Brønshøj, Vanløse. */
const insideCode = (code: number) => (code >= 1000 && code <= 2450) || code === 2500 || code === 2700 || code === 2720;

/** The house and its address; null when the calendar names no place. `inside` says it is in København or Frederiksberg; null when neither a postcode nor a town tells. */
export function placeOf(sted: Text): { venue: string; address: string; inside: boolean | null } | null {
  const text = clean(sted);
  if (!text) return null;
  const known = PLACES.find((p) => fold(text).includes(p.match));
  if (known) return { venue: known.venue, address: known.address, inside: true };
  // "Name, Street 1, 2400 København NV": the name is a first part with no number in it
  const parts = text.split(",").map((p) => p.trim()).filter(Boolean);
  const named = parts.length > 1 && !/\d/.test(parts[0]!);
  const address = (named ? parts.slice(1) : parts).join(", ");
  const code = /(?<!\d)(\d{4})(?!\d)/.exec(address)?.[1];
  return { venue: named ? parts[0]! : "Bodenhoff", address, inside: code ? insideCode(Number(code)) : INSIDE_TOWN.test(address) || null };
}

/** Where an event is: the calendar's place, else the "Adresse:" or "Start:" line of its card (a run from one shop to another). */
export function placeFor(e: Entry, card: Card | null) {
  const line = (card?.text ?? []).map((l) => /^(?:adresse|start|sted)\s*:\s*(.+)$/i.exec(clean(l))?.[1]).find(Boolean);
  return placeOf(clean(e.sted) || line);
}

// A status put before or after the title: "AFLYST: Saunagus", "Strikkeklub – UDSOLGT".
const WORD = String.raw`(udsolgt|aflyst|udskudt)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");

// In capitals it needs no mark beside it: "AFLYST Saunagus".
const CAPITALS = /^(UDSOLGT|AFLYST|UDSKUDT)\s+|\s+(UDSOLGT|AFLYST|UDSKUDT)[\s!.]*$/u;

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw;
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

/** `2026-12-31T10:00` as its day and its clock time (Copenhagen time, as the site writes it); null for anything else. */
export function startOf(text: Text): { date: string; time: string | null } | null {
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?/.exec(text?.trim() ?? "");
  if (!m || !isRealDate(m[1]!)) return null;
  return { date: m[1]!, time: m[2] && Number(m[2]) < 24 && Number(m[3]) < 60 ? `${m[2]}:${m[3]}` : null };
}

/** Whether the card's own "Tidspunkt:" line gives other clock times than the calendar's start ("Kl. 15.00 til 16.00" on a course at 09:30). */
function timeDisputed(time: string, card: Card | null): boolean {
  const line = (card?.text ?? []).map(clean).find((l) => /^tid(?:spunkt)?\s*:/i.test(l)) ?? "";
  const said = [...line.matchAll(/(\d{1,2})(?:[.:](\d{2}))?/g)].map((m) => `${m[1]!.padStart(2, "0")}:${m[2] ?? "00"}`);
  return said.length > 0 && !said.includes(time);
}

/** What only members or subscribers may come to; a ticket with a member discount is no such thing. */
export const MEMBERS_ONLY = /(?<!ikke )(?:kun|kræver|forbeholdt)\s+(?:for\s+)?(?:medlem|abonne)|(?<!ikke )kun for (?:klub)?medlemmer|medlemsevent|members[\s-]only/iu;

/** One dated event as a row; null for one with no readable title or start, which the command counts as unreadable. */
export function toRow(e: Entry, card: Card | null): Row | null {
  const start = startOf(e.start);
  const { title, ...status } = statusOf(clean(e.titel));
  if (!start || !title) return null;
  const end = startOf(e.slut);
  // the site gives two times: neither is known to be right
  const disputed = start.time !== null && timeDisputed(start.time, card);
  const place = placeFor(e, card);
  const price = typeof e.pris === "number" ? e.pris : null;
  const unit = clean(e.enhed);
  const link = clean(e.link);
  const text = (card?.text ?? []).map(clean).filter(Boolean);
  return {
    id: String(e.id),
    title,
    category: clean(e.maerkat) || null,
    date: start.date,
    time: disputed ? null : start.time,
    endTime: !disputed && end && end.date === start.date ? end.time : null,
    venue: place?.venue ?? "Bodenhoff",
    address: place?.address ?? null,
    area: "cph",
    priceDKK: price,
    // a price of 0 with no condition: open to all for free (booking a place may still be needed)
    free: price === null ? null : price === 0,
    priceText: price === null ? null : price === 0 ? "Gratis" : `${price} kr${unit ? ` / ${unit}` : ""}`,
    soldOut: status.soldOut ?? (/^sold\s?out$|^udsolgt$/i.test(clean(e.status)) || e.ledige === 0 ? true : null),
    cancelled: status.cancelled || /cancel|aflyst/i.test(clean(e.status)),
    url: EVENTS_URL,
    ticketUrl: link.startsWith("https://") ? link : SHOP_URL,
    description: text.join("\n") || null,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(page: { calendar: { events: readonly Entry[] }; cards: readonly Card[] }, sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const cards = new Map(page.cards.filter((c) => c.id).map((c) => [c.id!, c]));
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const entry of page.calendar.events) {
    const card = cards.get(String(entry.id)) ?? null;
    const row = toRow(entry, card);
    if (!row) {
      // An entry dated outside the period says nothing about it.
      const date = startOf(entry.start)?.date;
      if (!date || (date >= sel.from && date <= sel.to)) unreadable++;
      continue;
    }
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (row.date < sel.from || row.date > sel.to) continue;
    // Only Københavns and Frederiksberg Kommune; with no place to tell it by, the event may be missing.
    const inside = placeFor(entry, card)?.inside ?? null;
    if (inside === null) unreadable++;
    if (!inside) continue;
    if (MEMBERS_ONLY.test(`${row.title}\n${row.description ?? ""}`)) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    if (!words.every((w) => fold(`${row.title} ${row.category ?? ""} ${row.description ?? ""}`).includes(w))) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Bodenhoffs Bageri (bodenhoffs.dk)",
    total: rows.length,
    // The calendar is of upcoming events, and may drop today's once they have begun.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
