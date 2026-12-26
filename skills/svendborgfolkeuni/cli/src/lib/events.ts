// Pure helpers that turn a talk in the season's list, and its own page, into the command's row.
import { inCity } from "../../../../cities";

export const ORIGIN = "https://www.svendborgfolkeuniversitet.dk";

/** A paragraph of the season's list. */
export type Item = { lines: string[]; url: string | null };
/** A talk's own page. */
export type Page = { title: string; texts: { lines: string[] }[]; ticket: string | null };
/** A talk in the list: its page, its day, and all that the list says of it. */
export type Card = { slug: string | null; date: string | null; text: string };

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string;
  endTime: string | null;
  venue: string | null;
  address: string | null;
  area: "svendborg";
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

const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const WEEKDAYS = ["søn", "man", "tirs", "ons", "tors", "fre", "lør"];
// A line that begins "Mandag d. 25. januar 2027 kl. 19.00-21.00". The list has no year, and once a comma for the point
// ("25, januar"); some pages have no year either, nor a "kl." ("Tirsdag d. 16. marts18.45-21.00").
const WHEN = new RegExp(
  String.raw`^(${WEEKDAYS.join("|")})dag\s+(?:den\s+|d\.?\s*)?(\d{1,2})[.,]?\s*(${MONTHS.join("|")})(?:\s+(\d{4}))?\s*(?:kl\.?\s*)?(\d{1,2})[.:](\d{2})(?!\d)(?:\s*[-–]\s*(\d{1,2})[.:](\d{2}))?`,
  "imu",
);

/**
 * The day and the hours a line gives; null without a real day. `year` is for a line that names none, and holds only when
 * the weekday fits it: a page left from an earlier year is not taken for this season's.
 */
export function whenOf(text: string, year?: string): { date: string; time: string; endTime: string | null } | null {
  const m = WHEN.exec(text);
  const y = m?.[4] ?? year;
  if (!m || !y) return null;
  const date = `${y}-${String(MONTHS.indexOf(m[3]!.toLowerCase()) + 1).padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
  if (!isRealDate(date)) return null;
  if (!m[4] && WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()] !== m[1]!.toLowerCase()) return null;
  return { date, time: `${m[5]!.padStart(2, "0")}:${m[6]}`, endTime: m[7] ? `${m[7].padStart(2, "0")}:${m[8]}` : null };
}

/** A course over several weeks, sold whole: "Mandage kl. 19.00". */
const COURSE = new RegExp(`^(?:${WEEKDAYS.join("|")})dage(?!\\p{L})`, "imu");

/** A paragraph of the list as a talk; null for one that is none: a course, or with neither a day nor a page. */
export function cardOf(item: Item, season: string): Card | null {
  const text = item.lines.join("\n");
  if (COURSE.test(text)) return null;
  const slug = /^(?:https:\/\/www\.svendborgfolkeuniversitet\.dk)?\/([a-z0-9-]+)\/?$/.exec(item.url ?? "")?.[1] ?? null;
  const date = whenOf(text, /(?<!\d)20\d\d(?!\d)/.exec(season)?.[0])?.date ?? null;
  return slug || date ? { slug, date, text } : null;
}

const STATUS = /(?<!\p{L})(udsolgt|aflyst|aflyses|udskudt|udskydes)(?!\p{L})/iu;
/** The status that stands before or after a title, with its marks: "AFLYST: Farlig viden", "Søvn (UDSOLGT)". */
const IN_TITLE = /^[(\[]?(?:udsolgt|aflyst|udskudt)(?!\p{L})[\s)\]:!.–-]*|\s*[-–:(\[]?\s*(?<!\p{L})(?:udsolgt|aflyst|udskudt)[\s)\]!.]*$/giu;

/** "Sted: SEF, Fåborgvej 44, 5700 Svendborg (Auditoriet)." as the house with its room, and the address. */
export function placeOf(line: string | undefined): Pick<Row, "venue" | "address"> {
  const text = line?.replace(/^Sted\s*:\s*/i, "") ?? "";
  const room = /\(\s*([^)]+?)\s*\)/.exec(text)?.[1];
  const parts = text.replace(/\([^)]*\)/g, "").replace(/[\s.]+$/, "").split(/\s*,\s*/).filter(Boolean);
  const house = parts[0] && !/\d/.test(parts[0]) ? parts.shift()! : null;
  return { venue: house && room ? `${house} (${room})` : house, address: parts.join(", ") || null };
}

const FREE = /^(?:deltagelse er gratis|(?:pris|entr[ée])\s*:?\s*(?:gratis|fri)|gratis (?:entr[ée]|adgang)|fri entr[ée])(?=[.,!]|$| for alle)/i;

/** "Entré: 75 kr.", "Pris: 50 kr. (Medlemmer …: gratis)" or "Deltagelse er gratis, …": the price for everyone, from a line of its own. */
export function priceOf(lines: readonly string[]): Pick<Row, "priceDKK" | "free" | "priceText"> {
  for (const line of lines) {
    const kr = /^(?:entr[ée]|pris)\s*:?\s*(\d+)(?:,-|,00)?\s*(?:kr|$)/i.exec(line)?.[1];
    if (kr) return { priceDKK: Number(kr), free: false, priceText: `${kr} kr.` };
    const free = FREE.exec(line)?.[0];
    if (free) return { priceDKK: 0, free: true, priceText: free };
  }
  return { priceDKK: null, free: null, priceText: null };
}

/** Members' business: the yearly meeting, by its title, or a talk whose page keeps it to them. */
const MEETING = /årsmøde|generalforsamling/i;
const MEMBERS = /(?:kun|forbeholdt) (?:for )?medlemmer/i;

/**
 * The talk as a row; "out" for one that is not for the map (members only, a course of several days, outside the municipality);
 * null when its page gives no day and time, or another day than the list: which of them is right cannot be known.
 */
export function toRow(card: Card & { slug: string }, page: Page): Row | "out" | null {
  const lines = page.texts.flatMap((t) => t.lines);
  const year = card.date?.slice(0, 4);
  const dated = lines.filter((l) => whenOf(l, year));
  const when = dated[0] ? whenOf(dated[0], year) : null;
  if (dated.some((l) => whenOf(l, year)!.date !== when!.date) || MEETING.test(page.title) || MEMBERS.test(lines.join("\n"))) return "out";
  const title = page.title.replace(IN_TITLE, "").trim();
  if (!when || when.date !== card.date || !title) return null;
  const sted = lines.find((l) => /^Sted\s*:/i.test(l));
  const place = placeOf(sted);
  if (inCity("svendborg", /\d{4}(?= \p{L})/u.exec(place.address ?? "")?.[0]) === false) return "out";
  // The list says little more than day, title and speaker; on the page a status is in the title, or begins a line.
  const status = [card.text, page.title, ...lines.filter((l) => STATUS.exec(l)?.index === 0)].map((s) => STATUS.exec(s)?.[1]?.toLowerCase());
  return {
    id: card.slug,
    title,
    ...when,
    ...place,
    area: "svendborg",
    ...priceOf(lines),
    soldOut: status.includes("udsolgt") || null,
    cancelled: status.some((s) => s && s !== "udsolgt"),
    url: `${ORIGIN}/${card.slug}`,
    ticketUrl: page.ticket?.startsWith("https://") ? page.ticket : null,
    description: lines.filter((l) => l !== sted && !dated.includes(l)).join("\n") || null,
  };
}

export type Selection = { today: string; from: string; to: string; includeCancelled: boolean; limit: number };

/** The rows asked for. `unreadable` counts what could not be read, `cut` says that part of the list was not. */
export function selectRows(rows: readonly Row[], missing: { unreadable: number; cut: boolean }, sel: Selection) {
  const found = rows.filter((r) => sel.includeCancelled || !r.cancelled).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  return {
    source: "Folkeuniversitetet i Svendborg (svendborgfolkeuniversitet.dk)",
    total: found.length,
    // The list is of coming talks, and may drop today's once it is over.
    complete: sel.from > sel.today && missing.unreadable === 0 && !missing.cut && found.length <= sel.limit,
    unreadable: missing.unreadable,
    events: found.slice(0, sel.limit),
  };
}
