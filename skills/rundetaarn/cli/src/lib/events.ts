// Pure helpers that turn an item of Rundetaarn's "Det sker" list, and its own event page, into the command's rows.

export const VENUE = "Rundetaarn";
export const ADDRESS = "Købmagergade 52A, 1150 København K";
export const ORIGIN = "https://www.rundetaarn.dk";

type Text = string | null | undefined;

/** An item of the Det sker list. */
export type Item = { url: string; kind: Text; header: Text; title: string; teaser: Text };
/** An event's own page: the facts beside its title (Dato, Tid, Sted, Pris) and its text. */
export type Page = { title: string; info: { label: Text; lines: string[] | null }[]; text: string[]; ticket: Text };
/** One line of the tower's opening hours, as its schema.org data gives them. */
export type Hours = { dayOfWeek?: string[] | null; opens: string; closes: string; validFrom?: Text; validThrough?: Text };

export type Row = {
  id: string;
  title: string;
  category: string | null;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  room: string | null;
  address: string;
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

export const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

const NAMED: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", hellip: "…" };
/** Text with any HTML entities left in it turned into characters, on one line; null when empty. */
export function plain(s: Text): string | null {
  const text = (s ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
  return text.replace(/\s+/g, " ").trim() || null;
}

/** `https://www.rundetaarn.dk/event/besoeg-observatoriet/` as besoeg-observatoriet; null for any other link. */
export function slugOf(url: Text): string | null {
  return /^https:\/\/www\.rundetaarn\.dk\/event\/([a-z0-9-]+)\/?$/i.exec(url?.trim() ?? "")?.[1] ?? null;
}

/** "Astronomi / Observatoriet" as its kind and its room. */
export function headerOf(text: Text): { category: string | null; room: string | null } {
  const [category, room] = (plain(text) ?? "").split("/").map((s) => s.trim() || null);
  return { category: category ?? null, room: room ?? null };
}

/** An exhibition runs for months in the tower's opening hours: the list marks it, and it is no row. */
export const isExhibition = (item: Pick<Item, "kind" | "header">): boolean =>
  /(?:^|\s)udstilling(?:\s|$)/i.test(item.kind ?? "") || /^udstilling\b/i.test(headerOf(item.header).category ?? "");

// A status the tower puts before or after the title: "UDSOLGT: Stjernebar", "Stjernebar – AFLYST".
const WORD = String.raw`(udsolgt|aflyst|udskudt)(?!\p{L})`;
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");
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

const DMY = String.raw`(\d{1,2})\.(\d{1,2})\.(\d{4})`;
const iso = (d: string, m: string, y: string) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;

/** `21.12.2026`, or `05.10.2026 - 30.03.2027` (the page breaks it over lines), as its first and last day; null for anything else. */
export function datesOf(lines: readonly string[] | null | undefined): { start: string; end: string } | null {
  const m = new RegExp(String.raw`^${DMY}(?:\s*[-–]\s*${DMY})?$`).exec((lines ?? []).join(" ").trim());
  if (!m) return null;
  const start = iso(m[1]!, m[2]!, m[3]!);
  const end = m[4] ? iso(m[4], m[5]!, m[6]!) : start;
  return isRealDate(start) && isRealDate(end) && end >= start ? { start, end } : null;
}

const clock = (h: string | undefined, min = "00") => (h && Number(h) < 24 && Number(min) < 60 ? `${h.padStart(2, "0")}:${min}` : null);

/** `18:00 - 21:00`, `kl. 19.30`, or a start alone, as its start and its end. */
export function hoursOf(text: Text): { time: string | null; endTime: string | null } {
  const m = /^(?:kl\.?\s*)?(\d{1,2})(?:[.:](\d{2}))?(?:\s*[-–]\s*(\d{1,2})(?:[.:](\d{2}))?)?$/i.exec(plain(text) ?? "");
  return { time: clock(m?.[1], m?.[2]), endTime: clock(m?.[3], m?.[4]) };
}

/**
 * The tower's own words for a price. `Inkluderet i entré` and `Gratis når entré er betalt` are not free: the entrance is
 * paid, so `free` is null and the text says it. Only a `Gratis` with no condition is free. Two prices give no amount.
 */
export function priceOf(text: Text): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const priceText = plain(text);
  const amount = /(?<!\d(?:\s?[-–/]\s?|[.,\s])?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?\s*(?:kr(?:oner)?\b|dkk\b|,-)/i.exec(priceText ?? "")?.[1];
  if (amount) {
    const priceDKK = Number(amount.replace(/\./g, ""));
    return { priceDKK, free: priceDKK > 0 ? false : null, priceText };
  }
  const free = /^gratis(?: (?:og åbent )?for alle| adgang)?[.!]?$/i.test(priceText ?? "");
  return { priceDKK: free ? 0 : null, free: free || null, priceText };
}

const DAYS = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const DAY = String.raw`(?:søn|man|tirs|ons|tors|fre|lør)dag`;
const RULE = new RegExp(String.raw`(?<!\p{L})(?:hver|alle)\s+(${DAY}e?(?:\s*(?:,|og|samt|&)\s*${DAY}e?)*)(?!\p{L})`, "giu");

/**
 * The weekdays an event that runs over months is on, from its own words ("hver mandag og tirsdag"), as days of the week
 * (0 is Sunday); null when its text names none, or names different ones in different places.
 */
export function weekdaysOf(texts: readonly Text[]): number[] | null {
  const rules = new Set<string>();
  for (const text of texts) {
    for (const m of (text ?? "").matchAll(RULE)) {
      const days = [...m[1]!.toLowerCase().matchAll(new RegExp(DAY, "giu"))].map((d) => DAYS.indexOf(d[0]));
      rules.add([...new Set(days)].sort().join(","));
    }
  }
  if (rules.size !== 1) return null;
  return [...rules][0]!.split(",").map(Number);
}

/** The start times of a day's showings: its Tid, and a second one its text gives right after it ("kl. 16.30 og igen kl. 17.30"). */
export function startsOf(time: string | null, texts: readonly Text[]): string[] {
  if (!time) return [];
  const starts = [time];
  for (const text of texts) {
    for (const m of (text ?? "").matchAll(/(?<!\p{L})kl\.?\s*(\d{1,2})[.:](\d{2})\s+og\s+(?:igen\s+)?(?:kl\.?\s*)?(\d{1,2})[.:](\d{2})(?!\d)/giu)) {
      const [first, second] = [clock(m[1], m[2]), clock(m[3], m[4])];
      if (first === time && second && second > time && !starts.includes(second)) starts.push(second);
    }
  }
  return starts;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const within = (h: Hours, date: string) => (!h.validFrom || h.validFrom.slice(0, 10) <= date) && (!h.validThrough || date <= h.validThrough.slice(0, 10));

/**
 * Whether the tower is closed on `date` at `time`: a day of its own in the opening hours (24 December, New Year's Day) wins
 * over the week's hours. Closed is opening and closing at the same time, or closing before the event begins.
 */
export function isClosed(hours: readonly Hours[], date: string, time: string | null): boolean {
  const day = WEEKDAYS[weekday(date)]!;
  const h =
    hours.find((x) => !x.dayOfWeek?.length && within(x, date)) ??
    hours.find((x) => x.dayOfWeek?.some((d) => d.replace(/^https?:\/\/schema\.org\//, "") === day) && within(x, date));
  if (!h) return false;
  return h.opens === h.closes || (time !== null && h.closes <= time);
}

function* days(from: string, to: string) {
  for (let d = new Date(`${from}T12:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) yield d.toISOString().slice(0, 10);
}

const infoOf = (page: Page, label: string) => page.info.find((i) => fold(i.label ?? "").trim() === label)?.lines ?? null;

/**
 * An item and its page as rows on the days of `from`–`to`; `unreadable` when the item touches that period (or its days
 * cannot be read) and no rows can be told from it: a period of days with no weekdays in its own words, or with them but
 * without the opening hours, whose closed days would then be guessed.
 */
export function rowsOf(item: Item, page: Page, hours: readonly Hours[] | null, from: string, to: string): { rows: Row[]; unreadable: boolean } {
  const slug = slugOf(item.url)!;
  const dates = datesOf(infoOf(page, "dato"));
  const { title, ...status } = statusOf(plain(page.title) ?? plain(item.title) ?? "");
  if (!dates || !title) return { rows: [], unreadable: true };
  // The tower also says it in the price alone: Pris "UDSOLGT".
  const said = /^(udsolgt|aflyst|udskudt)(?!\p{L})/iu.exec(plain(infoOf(page, "pris")?.join(" ")) ?? "")?.[1]?.toLowerCase();
  if (said === "udsolgt") status.soldOut = true;
  else if (said) status.cancelled = true;
  if (dates.start > to || dates.end < from) return { rows: [], unreadable: false };
  const texts = [item.teaser, ...page.text];
  const { time, endTime } = hoursOf(infoOf(page, "tid")?.join(" "));
  const header = headerOf(item.header);
  const row = (date: string, start: string | null, end: string | null): Row => ({
    id: [slug, date, start?.replace(":", "")].filter(Boolean).join("-"),
    title,
    category: header.category,
    date,
    time: start,
    endTime: end,
    venue: VENUE,
    room: plain(infoOf(page, "sted")?.join(" ")) ?? header.room,
    address: ADDRESS,
    area: "cph",
    ...priceOf(infoOf(page, "pris")?.join(" ")),
    ...status,
    url: `${ORIGIN}/event/${slug}/`,
    ticketUrl: page.ticket?.startsWith("https://") ? page.ticket : null,
    description: plain(item.teaser),
  });
  if (dates.start === dates.end) {
    const starts = startsOf(time, page.text);
    if (starts.length < 2) return { rows: [row(dates.start, time, endTime)], unreadable: false };
    return { rows: starts.map((s) => row(dates.start, s, null)), unreadable: false };
  }
  const weekdays = weekdaysOf(texts);
  if (!weekdays || !hours) return { rows: [], unreadable: true };
  const rows: Row[] = [];
  for (const date of days(dates.start > from ? dates.start : from, dates.end < to ? dates.end : to)) {
    if (weekdays.includes(weekday(date)) && !isClosed(hours, date, time)) rows.push(row(date, time, endTime));
  }
  return { rows, unreadable: false };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number };

/** The rows of the period, soonest first, from the list's items and the pages read for them. */
export function selectEvents(found: readonly { rows: Row[]; unreadable: boolean }[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  for (const f of found) {
    if (f.unreadable) unreadable++;
    for (const row of f.rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (row.cancelled && !sel.includeCancelled) continue;
      if (!words.every((w) => fold(`${row.title} ${row.category ?? ""} ${row.description ?? ""}`).includes(w))) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Rundetaarn (rundetaarn.dk)",
    total: rows.length,
    // The list is of what is on now and later, and may drop an event on its own day.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
