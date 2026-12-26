// Pure helpers that turn a day of DAC's calendar, and an event's own page, into the command's rows.
import type { Item, Parent } from "./calendar";

export const VENUE = "Dansk Arkitektur Center";
export const ADDRESS = "Bryghuspladsen 10, 1473 København K";
const ORIGIN = "https://dac.dk";

/** What an event's page gives (operations/getEvent.ts). */
export type Page = { facts: string[]; prices: { label: string | null; amount: string | null }[]; lines: string[] };

export type Row = {
  id: string;
  title: string;
  category: string | null;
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

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

// A status put before or after the title: "UDSOLGT: Omvisning", "Talk – AFLYST".
const WORD = String.raw`(udsolgt|aflyst|udskudt)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");
// In capitals it needs no mark beside it.
const CAPITALS = /^(UDSOLGT|AFLYST|UDSKUDT)\s+|\s+(UDSOLGT|AFLYST|UDSKUDT)[\s!.]*$/u;

/** The title without its status words, and the status they gave. */
export function statusOf(raw: string): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = raw.replace(/\s+/g, " ").trim();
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

/** `2027-01-14T18:00:00.000Z` as the day and the clock in Copenhagen; null when it is no time. */
export function localOf(iso: string | null | undefined): { date: string; time: string } | null {
  const d = new Date(iso ?? "");
  if (Number.isNaN(d.getTime())) return null;
  const [date, time] = d.toLocaleString("sv-SE", { timeZone: "Europe/Copenhagen", dateStyle: "short", timeStyle: "short" }).split(" ");
  return { date: date!, time: time! };
}

/** The event's page in `/begivenheder/<slug>?date=…`. */
export const slugOf = (url: string): string | null => /^\/begivenheder\/([^/?#]+)/.exec(url)?.[1] ?? null;

/** The entry to the exhibitions with dinner is a ticket type sold for every open evening, not an event. */
export const isEntry = (type: string | null | undefined): boolean => /^udstilling og café$/i.test(type?.trim() ?? "");

/** A price for members; `Ikke-medlem` is everyone else's. */
const MEMBERS_PRICE = /(?<!ikke[- ])medlem|klubkort/i;
const MEMBERS_TITLE = /(?:kun|eksklusivt|reserveret) for (?:klub)?medlemmer|^klubåbning(?!\p{L})/iu;
/** For members of DAC Klub alone, by its title. */
export const forMembers = (title: string): boolean => MEMBERS_TITLE.test(title);
/** The same by its page, which says so beside the time. */
const membersPage = (page: Page): boolean =>
  page.facts.some((f) => /^kun for medlemmer$/i.test(f)) || (page.prices.length > 0 && page.prices.every((p) => MEMBERS_PRICE.test(p.label ?? "")));

/** What follows an event's own text on its page. */
const AFTER = /^(?:Andre datoer|Alle datoer|Udstillinger på denne dag|Det sker også på denne dag|Lignende events)$/i;

/** The event's own text: the page's lines up to its other dates, without the box with the time and the price. */
export function textOf(page: Page): string[] {
  const end = page.lines.findIndex((l) => AFTER.test(l));
  const lines = end < 0 ? page.lines : page.lines.slice(0, end);
  const at = lines.findIndex((_, i) => page.facts.length > 0 && page.facts.every((f, j) => lines[i + j] === f));
  return at < 0 ? lines : [...lines.slice(0, at), ...lines.slice(at + page.facts.length)];
}

const amountOf = (text: string): number | null => {
  const m = /(?:dkk|kr\.?)\s*(\d{1,3}(?:\.\d{3})+|\d+)|(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?\s*(?:kr(?!\p{L})|dkk|,-)/iu.exec(text);
  return m ? Number((m[1] ?? m[2])!.replace(/\./g, "")) : null;
};

/**
 * The price beside the time (`Voksen DKK 135,-`, `Voksen Gratis`), the adults' when there are several. An event with none
 * there says it in its text: `Gratis (når entréen er betalt)` and `gratis at deltage med entrébillet` are not free, since
 * the entrance is paid, so `free` is null and the text says it. Free without a condition is free to all.
 */
export function priceOf(page: Page): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const listed = page.prices.filter((p) => p.amount);
  const chosen = listed.find((p) => /voksen/i.test(p.label ?? "")) ?? listed.find((p) => !MEMBERS_PRICE.test(p.label ?? "") && !/barn|børn/i.test(p.label ?? "")) ?? listed[0];
  if (chosen) {
    const priceText = listed.map((p) => [p.label, p.amount].filter(Boolean).join(" ")).join("; ");
    const priceDKK = /^gratis$/i.test(chosen.amount!) ? 0 : amountOf(chosen.amount!);
    return { priceDKK, free: priceDKK === null ? null : priceDKK === 0, priceText };
  }
  const lines = textOf(page);
  const line = lines.map((l) => /^pris:\s*(.+)$/i.exec(l)?.[1]).find(Boolean);
  const sentences = line ? [line] : lines.flatMap((l) => l.split(/(?<=[.!?])\s+(?=\p{Lu})/u)).filter((s) => /(?:^|(?<!\p{L})er |^[\d.–-]+: )gratis(?!\p{L})/iu.test(s));
  const paid = line ? amountOf(line) : null;
  if (paid !== null) return { priceDKK: paid, free: paid === 0, priceText: line! };
  const condition = sentences.find((s) => /entré|billet|betalt|klub|medlem|børn|(?<!\p{L})hvis(?!\p{L})/iu.test(s));
  if (condition) return { priceDKK: null, free: null, priceText: condition };
  const open = sentences.find((s) => line || /gratis (?:adgang|at (?:være med|deltage))/i.test(s));
  return open ? { priceDKK: 0, free: true, priceText: open } : { priceDKK: null, free: null, priceText: null };
}

const ADDRESS_IN = /(?:^|[,(]\s*|\s(?:på|i|ved)\s+)(\p{Lu}(?:(?!\s(?:på|i|ved)\s)[\p{L}.' -])*?\s\d+\s?[A-Z]?),?\s+(\d{4})\s+(\p{Lu}\p{L}+)\.?(?:\s+(NV|SV|K|V|N|S|Ø|C)(?!\p{L}))?/u;
const AT_DAC = /(?<!\p{L})(?:dac|dansk arkitektur center|blox|welcome|billetsalg|bryghuspladsen)|i udstillingen|indgangen til|^(?:(?:i|på|ved)\s+)?(?:salen|auditoriet|educatori(?:et|um)|trappegalleriet|forum)\s*(?:[.,(]|$)/iu;
/** Københavns and Frederiksberg Kommune by their postcodes. */
const inCity = (zip: number): boolean => (zip >= 1000 && zip <= 2450) || [2500, 2700, 2720].includes(zip);

/** Where the event is: at DAC, unless its page names another place to meet; "outside" when that is in neither kommune. */
export function placeOf(page: Page): { venue: string; address: string | null } | "outside" {
  const dac = { venue: VENUE, address: ADDRESS };
  const text = textOf(page);
  const sted = page.facts.indexOf("Sted");
  const named =
    (sted < 0 ? undefined : page.facts.slice(sted + 1).join(", ")) ??
    text.map((l) => /^(?:mødested|meeting point):\s*(.+)$/i.exec(l)?.[1]).find(Boolean) ??
    text.map((l) => /finder sted (?:i|på|hos|ved) (.+)$/i.exec(l)?.[1]).find((s) => s && ADDRESS_IN.test(s.slice(0, 160)));
  if (!named) return dac;
  const m = ADDRESS_IN.exec(named);
  if (!m) return AT_DAC.test(named) ? dac : { venue: named.split(/[.,(]/)[0]!.trim() || VENUE, address: null };
  const [, street, zip, town, part] = m;
  if (/^bryghuspladsen 10$/i.test(street!)) return dac;
  if (!inCity(Number(zip))) return "outside";
  const venue = named.slice(0, m.index).replace(/^(?:i|på|hos|ved)\s+/i, "").replace(/[\s,]+$/, "");
  return { venue: venue || street!, address: `${street}, ${zip} ${/^kbh$/i.test(town!) ? "København" : town}${part ? ` ${part}` : ""}` };
}

/** More starts than this on one day are one row at the first of them. */
const MAX_STARTS = 3;

/** An event's day as its rows, one per start; [] for one that is not for all or is outside the city; null when a start cannot be read. */
export function toRows(date: string, item: Item, parent: Parent, page: Page): Row[] | null {
  const { title, ...status } = statusOf(parent.title);
  const place = placeOf(page);
  if (membersPage(page) || place === "outside") return [];
  const starts = item.occurrences.map((o) => ({ start: localOf(o.startAt), end: localOf(o.endAt), full: (o.freeCapacity ?? item.freeCapacity) === 0 }));
  if (!title || !starts.length || starts.some((s) => s.start?.date !== date)) return null;
  starts.sort((a, b) => a.start!.time.localeCompare(b.start!.time));
  const text = textOf(page).join("\n");
  const row = (s: (typeof starts)[number], id: string, full: boolean, description: string): Row => ({
    // the page's own ids of a day's showing are new after each of its nightly updates; the event's is not
    id,
    title,
    category: parent.eventTypeTitle?.trim() || null,
    date,
    time: s.start!.time,
    endTime: s.end?.time ?? null,
    ...place,
    area: "kbh",
    ...priceOf(page),
    soldOut: status.soldOut ?? (full ? true : null),
    cancelled: status.cancelled,
    url: `${ORIGIN}${item.url}`,
    ticketUrl: parent.veevart?.ticketLink?.startsWith("https://") ? parent.veevart.ticketLink : null,
    description: description || null,
  });
  if (starts.length > MAX_STARTS) {
    const all = `Starter kl. ${starts.map((s) => s.start!.time).join(", ")}`;
    return [row(starts[0]!, `${parent.id}-${date}`, starts.every((s) => s.full), [all, text].filter(Boolean).join("\n"))];
  }
  return starts.map((s) => row(s, `${parent.id}-${date}-${s.start!.time.replace(":", "")}`, s.full, text));
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(found: readonly Row[], { unreadable, cut }: { unreadable: number; cut: boolean }, sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows = found.filter((row) => {
    if (seen.has(row.id) || (row.cancelled && !sel.includeCancelled)) return false;
    seen.add(row.id);
    return words.every((w) => fold(`${row.title} ${row.category ?? ""} ${row.description ?? ""}`).includes(w));
  });
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Dansk Arkitektur Center (dac.dk)",
    total: rows.length,
    complete: sel.from > sel.today && !cut && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
