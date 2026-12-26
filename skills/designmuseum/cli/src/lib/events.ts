// Pure helpers that turn an entry of Designmuseum Danmark's calendar, with the event's own page, into the command's rows.
import type { z } from "zod";
import type { calendarPage, eventPage } from "./pages";

export const VENUE = "Designmuseum Danmark";
export const ADDRESS = "Bredgade 68, 1260 København K";

export type Entry = z.infer<typeof calendarPage>["events"][number];
export type Page = z.infer<typeof eventPage>;

export type Row = {
  id: string;
  title: string;
  tags: string[];
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  room: string | null;
  address: string;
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

/** The last part of an event's address, `/event/<slug>/`, on either language's calendar. */
export const slugOf = (href: string | null | undefined): string | null => /^(?:https:\/\/designmuseum\.dk)?\/(?:en\/)?event\/([a-z0-9%_-]+)\/?$/i.exec(href ?? "")?.[1] ?? null;

// A status the museum puts before or after the title: "UDSOLGT: Familieværksted", "Talk – AFLYST".
const WORD = String.raw`(udsolgt|aflyst|udskudt|sold out|cancell?ed|postponed)(?!\p{L})`;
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
    if (/^(?:udsolgt|sold)/i.test((m[1] ?? m[2])!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

// "KUN MED ÅRSKORT: Tag en ven med", "Arrangementet er eksklusivt for årskortholdere", "kun for klubbens medlemmer".
// Not a choice ("kun med entrébillet eller årskort") nor a discount ("gratis kun med årskort, ellers 100 kr.").
const MEMBERS =
  /(?<!gratis\s+)(?:\bkun\s+(?:adgang\s+)?(?:med|for|til)|eksklusivt?\s+(?:arrangement\s+)?for|forbeholdt)\s+(?:(?!eller\s|\p{L}*(?:billet|entr[ée]))\p{L}+\s+){0,3}?\p{L}*(?:årskort|medlem)(?!\p{L}*\s+eller\s+(?:en\s+)?\p{L}*(?:billet|entr[ée]))|\b(?:only\s+(?:with|for)|exclusive(?:ly)?\s+for)\s+(?:(?!or\s|\p{L}*ticket)\p{L}+\s+){0,3}?(?:annual|member)/iu;
/** What only holders of an annual pass may join, which this CLI leaves out. */
export const isForMembers = (...texts: (string | null)[]): boolean => texts.some((t) => MEMBERS.test((t ?? "").normalize("NFC")));

/** `18:45`, or `4:00 pm` on the English calendar, as 24-hour time. */
export function clockOf(text: string | null): string | null {
  const m = /^(\d{1,2})[.:](\d{2})(?:\s*([ap])\.?m\.?)?$/i.exec(text?.trim() ?? "");
  if (!m) return null;
  const half = m[3]?.toLowerCase();
  const hour = half ? (Number(m[1]) % 12) + (half === "p" ? 12 : 0) : Number(m[1]);
  return hour < 24 && Number(m[2]) < 60 ? `${String(hour).padStart(2, "0")}:${m[2]}` : null;
}

const list = (json: string | null): string[] => {
  try {
    const v: unknown = JSON.parse(json || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};

const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const MONTH = MONTHS.join("|");
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

const isoOf = (year: number | string, month: string, day: string) => `${year}-${String(MONTHS.indexOf(month.toLowerCase()) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
// a full stop before a month is a date's: "den 4. Februar"
const SENTENCE = new RegExp(String.raw`(?<=[.!?])\s+(?=\p{Lu})(?!(?:${MONTHS.map((m) => m[0]!.toUpperCase() + m.slice(1)).join("|")})(?!\p{L}))`, "u");
/** "kl. 18.45-19.45. Dørene åbner kl. 18.30." as its two sentences. */
const sentences = (lines: readonly string[]) => lines.flatMap((l) => l.split(SENTENCE)).map((s) => s.trim()).filter(Boolean);

const LABEL = /^(sted|location|dato(?: og tid(?:spunkt)?)?|tid(?:spunkt)?|date(?: and time)?|pris(?: og entré)?|entré|price|admission|(?:anbefalet )?alder|bemærk|note)\s*(?::\s*(.*))?$/iu;
type Section = "place" | "when" | "price" | "age" | "other";
/** The lines of the facts beside an event's title, by the label above them. */
export function sectionsOf(facts: readonly string[]): Record<Section, string[]> {
  const out: Record<Section, string[]> = { place: [], when: [], price: [], age: [], other: [] };
  let at: Section = "other";
  for (const raw of facts) {
    const line = raw.normalize("NFC").trim();
    const m = LABEL.exec(line);
    if (m) at = /^(?:sted|loc)/i.test(m[1]!) ? "place" : /^(?:dat|tid)/i.test(m[1]!) ? "when" : /^(?:pri|ent|adm)/i.test(m[1]!) ? "price" : /alder$/i.test(m[1]!) ? "age" : "other";
    else if (/^(?:tilmeld dig|køb billet|book )/i.test(line)) at = "other";
    const text = m ? (m[2] ?? "") : line;
    if (text) out[at].push(text);
  }
  return out;
}

type Hours = { time: string; endTime: string | null };
type Day = { day: string; month: string; year: string | null; hours: Hours[] };
const CLOCK = String.raw`(\d{1,2})(?:[.:](\d{2}))?`;
const TOKEN = new RegExp(
  [
    // kl. 17-19.00, klokken 13.00-15.00, 16.00-17.00
    String.raw`(?:\bkl(?:okken|\.)?\s*${CLOCK}|(?<![\d.:])(\d{1,2})[.:](\d{2}))(?![\d:])(?:\s*(?:[-–]|til)\s*(?:kl\.?\s*)?${CLOCK}(?!\d))?`,
    // 31. januar 2027, 8. (og 15. oktober)
    String.raw`(?<![\d.:])(\d{1,2})\.(?!\d)\s*(${MONTH})?(?:\s+(20\d{2}))?`,
  ].join("|"),
  "giu",
);
const SPAN = new RegExp(String.raw`\d{1,2}\.\s*(?:${MONTH})?\s*(?:20\d{2}\s*)?(?:til|[-–])\s*(?:\p{L}+\s+(?:den\s+)?)?\d{1,2}\.\s*(?:${MONTH})`, "iu");

/**
 * The days a page's "Dato og tid" names, each with the hours after it: "8. oktober og 15. oktober kl. 17.30-19.30" is
 * two days, "Tirsdag den 13. oktober / Kl. 10-12.30 / Kl. 13.30-16" one with two starts. `loose` is the hours no day
 * stands before; `span` says it gives a period ("fra 30. november til 30. december") instead of days.
 */
export function daysOf(when: readonly string[]): { days: Day[]; loose: Hours[]; span: boolean } {
  // the doors, the exhibitions and the tour in English are not this event's start
  const text = sentences(when).filter((s) => !/åbner|adgang|udstilling|på engelsk/i.test(s)).join("\n")
    .replace(new RegExp(String.raw`(\bkl\.?\s*\d{1,2}(?:[.:]\d{2})?(?:\s*[-–]\s*\d{1,2}(?:[.:]\d{2})?)?)\s*(?:og|,|&)\s*(?=\d{1,2}(?:[.:]\d{2})?(?!\d|[.:]\d|\.\s*(?:${MONTH})))`, "giu"), "$1 kl. ");
  const days: Day[] = [];
  const loose: Hours[] = [];
  let group: Day[] = [];
  let timed = false;
  for (const m of text.matchAll(TOKEN)) {
    if (m[7]) {
      if (timed) group = [];
      timed = false;
      const day = { day: m[7], month: m[8] ?? "", year: m[9] ?? null, hours: [] };
      // "8. og 15. oktober": the month stands after the last
      if (m[8]) for (const d of group) d.month ||= m[8];
      group.push(day);
      days.push(day);
      continue;
    }
    const at = (h: string | undefined, min = "00") => (h && Number(h) < 24 && Number(min) < 60 ? `${h.padStart(2, "0")}:${min}` : null);
    const time = at(m[1] ?? m[3], m[2] ?? m[4]);
    if (!time) continue;
    timed = true;
    const hours = { time, endTime: at(m[5], m[6]) };
    if (group.length === 0) loose.push(hours);
    for (const d of group) d.hours.push(hours);
  }
  return { days: days.filter((d) => d.month), loose, span: SPAN.test(text) };
}

/**
 * The price a page gives: of several, the first that is not for students, children or holders of an annual pass.
 * What the exhibitions cost besides is not the event's. `free` is true only when nothing else must be paid: "Omvisningen
 * kræver en entrébillet" and "gratis med CopenPay" are null, with the text.
 */
export function priceOf(lines: readonly string[]): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const own = sentences(lines).filter((s) => !/udstilling|exhibition|refunder|refund|udsolgt|sold out/i.test(s));
  const said = own.filter((s) => /gratis|fri adgang|\bfree\b|\d\s*(?:kr|dkk)|entr[ée]|entrance|ticket|årskort|tilmeld|billetbestil/i.test(s));
  const priceText = said.join(" ") || null;
  const amounts = said.flatMap((s) => {
    const m = /(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?\s*(?:kr(?:oner)?\b|dkk\b)/i.exec(s);
    return m ? [{ s, dkk: Number(m[1]!.replace(/\./g, "")) }] : [];
  });
  const amount = (amounts.find((a) => !/studerende|årskort|børn|barn|\bunge?\b|under \d/i.test(a.s)) ?? amounts[0])?.dkk;
  if (amount) return { priceDKK: amount, free: false, priceText };
  const plain = said.map((s) => s.replace(/\b(gratis|fri)\s+(?:entré|adgang)\b/gi, "gratis"));
  const condition = plain.some((s) => /entr[ée]|entrance|årskort|medlem|copenpay|under \d|for (?:børn|unge|studerende)/i.test(s) && !/kræver ikke|ikke .*inklu/i.test(s));
  const free = !condition && plain.some((s) => /\bgratis\b|\bfree\b/i.test(s));
  return { priceDKK: free ? 0 : null, free: free || null, priceText };
}

/** Days the museum is closed on every year, by its page "Åbningstider & priser": no tour then, though the calendar says every Sunday. */
const CLOSED = ["12-24", "12-25", "12-26", "12-31", "01-01"];

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The weekly dates of an entry the calendar calls permanent ("Hele året", "søn") in the period. */
export function weeklyDates(e: Entry, from: string, to: string): string[] {
  const on = list(e.days).map((d) => WEEKDAYS.indexOf(d.toLowerCase()));
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (on.includes(new Date(`${d}T12:00:00Z`).getUTCDay()) && !CLOSED.includes(d.slice(5))) out.push(d);
  return out;
}

const THEME = new RegExp(String.raw`^(\d{1,2})\.\s*(${MONTH})(?:\s+(20\d{2}))?\s*[:–-]\s*(\S.*)$`, "iu");
type Theme = { title: string; text: string | null };
// A sentence about a day the event is not on: "Omvisningen den 7. februar er aflyst", "undtagen den 4. april".
const OFF = /aflyst|udskudt|lukket|undtagen|bortset|ingen omvisning|cancell?ed|postponed|closed|except|no (?:guided )?tour/i;
const DATE = new RegExp(String.raw`(?<![\d.:])(\d{1,2})\.\s*(${MONTH})`, "giu");
const NAMES_DAY = /\d{1,2}\.?\s*(?:jan|feb|mar|apr|ma[jy]|jun|jul|aug|sep|o[kc]t|nov|dec)|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\p{L}*\s+\d{1,2}(?!\d)/iu;
/** The themes a weekly tour's page lists by date ("27. december: Dæk op til fest"), a date without a year being the one nearest today. */
export function themesOf(page: Page, today: string): Map<string, Theme> {
  const lines = (page.text ?? []).map((l) => l.normalize("NFC"));
  const heads = page.themes.map((h) => h.normalize("NFC"));
  const out = new Map<string, Theme>();
  for (const head of heads) {
    const m = THEME.exec(head);
    if (!m) continue;
    const year = Number(today.slice(0, 4));
    const near = (d: string) => Math.abs(Date.parse(d) - Date.parse(today));
    const date = (m[3] ? [isoOf(m[3], m[2]!, m[1]!)] : [year - 1, year, year + 1].map((y) => isoOf(y, m[2]!, m[1]!))).filter(isRealDate).sort((a, b) => near(a) - near(b))[0];
    if (!date) continue;
    const text: string[] = [];
    for (const l of lines.slice(lines.indexOf(head) + 1)) {
      if (heads.includes(l) || l === "Se kalender") break;
      text.push(l);
    }
    out.set(date, { title: m[4]!, text: lines.includes(head) ? text.join("\n") || null : null });
  }
  return out;
}

/** The first and the last date of an entry, null for one with none (a permanent one). */
function periodOf(e: Entry): { start: string; end: string } | null {
  const days = [...e.period.map((d) => d.slice(0, 10)), ...list(e.days)].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && isRealDate(d)).sort();
  return days.length > 0 ? { start: days[0]!, end: days.at(-1)! } : null;
}

export type Found = { rows: Row[]; unreadable: boolean };
export type Period = { today: string; from: string; to: string };

/** Whether the event's own page is worth a request: it may be on in the period, and is not only for holders of an annual pass. */
export function isWanted(e: Entry, p: Period): boolean {
  if (isForMembers(e.title, e.text)) return false;
  // a tour every Sunday may have one more day, which only its page names
  if (e.kind === "permanent") return list(e.days).length > 0;
  const period = periodOf(e);
  return !period || (period.start <= p.to && period.end >= p.from);
}

/** The rows of one entry in the period. Unreadable when it has a day there, or may have, that cannot be read. */
export function rowsOf(e: Entry, page: Page, p: Period, lang: "da" | "en" = "da"): Found {
  const slug = slugOf(e.href);
  const { title, ...status } = statusOf(e.title ?? "");
  const facts = page.facts.map((f) => f.normalize("NFC"));
  const s = sectionsOf(facts);
  if (isForMembers(page.heading, ...facts) || /^\s*årskort\s*$/i.test(page.subheading ?? "")) return { rows: [], unreadable: false };
  if (!slug || !title) return { rows: [], unreadable: true };
  // "Omvisningen den 7. februar er aflyst" is about that day, not every day of an event with several
  const said = sentences(facts);
  const oneDay = e.kind === "single" ? [] : said.filter((f) => NAMES_DAY.test(f));
  const whole = said.filter((f) => !oneDay.includes(f));
  if (whole.some((f) => /\ber\s+(?:desværre\s+)?udsolgt\b|\bis sold out\b|^(?:udsolgt|sold out)[\s!.]*$/i.test(f))) status.soldOut = true;
  if (whole.some((f) => /\ber\s+(?:desværre\s+)?(?:aflyst|udskudt)\b|\bis cancelled\b|^(?:aflyst|udskudt|cancelled)[\s!.]*$/i.test(f))) status.cancelled = true;
  const offs = oneDay.filter((f) => OFF.test(f)).map((f) => [...f.matchAll(DATE)].map((m) => isoOf(2000, m[2]!, m[1]!).slice(5)));
  const off = new Set(offs.flat());
  const offUnread = offs.some((dates) => dates.length === 0);

  const start = clockOf(e.time);
  const { days, loose, span } = daysOf(s.when);
  const text = (page.text ?? []).filter((l) => l.replace(/\s/g, "") && !/^(?:se kalender|see calendar)$/i.test(l));
  // the page often opens with the calendar's line; a page of themes is about other days too
  const body = page.themes.length > 0 ? [] : text;
  const about = [body.join("\n").includes(e.text ?? "") ? null : e.text, ...s.age, ...body];
  const ticket = page.links.find((l) => /billet|tilmeld|ticket|sign up/i.test(l.label ?? "") && /^(?:https:)?\/\//.test(l.href ?? ""))?.href;
  const row = (date: string, h: { time: string | null; endTime: string | null }, theme?: Theme & ReturnType<typeof statusOf>): Row => ({
    id: [slug, date, h.time?.replace(":", "")].filter(Boolean).join("-"),
    title: theme ? `${title.split(":")[0]!.trim()}: ${theme.title}` : title,
    tags: list(e.tags),
    date,
    ...h,
    venue: VENUE,
    room: s.place.join(" ").replace(/\.$/, "") || null,
    address: ADDRESS,
    area: "kbh",
    ...priceOf(s.price),
    soldOut: status.soldOut ?? theme?.soldOut ?? null,
    cancelled: status.cancelled || off.has(date.slice(5)) || !!theme?.cancelled,
    url: `https://designmuseum.dk/${lang === "en" ? "en/" : ""}event/${slug}/`,
    ticketUrl: ticket ? ticket.replace(/^\/\//, "https://") : null,
    description: (theme?.text ? [theme.text] : about).filter(Boolean).join("\n") || null,
  });
  const inPeriod = (rows: Row[]) => rows.filter((r) => r.date >= p.from && r.date <= p.to);

  if (e.kind === "permanent") {
    const themes = themesOf(page, p.today);
    const dates = [...new Set([...weeklyDates(e, p.from, p.to), ...themes.keys()])].sort();
    const themeOf = (d: string) => {
      const t = themes.get(d);
      if (!t) return undefined;
      const s = statusOf(t.title);
      // "27. december: AFLYST", "3. januar: Ingen omvisning"
      return { ...t, ...s, cancelled: s.cancelled || /^(?:aflyst|udskudt|lukket|ingen omvisning)(?!\p{L})|\b(?:er|holder) lukket\b/iu.test(s.title) };
    };
    const rows = inPeriod(dates.map((d) => row(d, { time: start, endTime: loose.find((h) => h.time === start)?.endTime ?? null }, themeOf(d))));
    return { rows, unreadable: offUnread || !start || !list(e.days).every((d) => WEEKDAYS.includes(d.toLowerCase())) };
  }

  const period = periodOf(e);
  if (!period) return { rows: [], unreadable: true };
  // The calendar's year; a page names none, and may have the weekday of another year.
  const dateOf = (d: Day): string | null =>
    [d.year ?? period.start.slice(0, 4), d.year ?? period.end.slice(0, 4)].map((y) => isoOf(y, d.month, d.day)).find((x) => isRealDate(x) && x >= period.start && x <= period.end) ?? null;

  if (e.kind === "single") {
    // the page of one of several days may name the others too
    const hours = days.filter((d) => dateOf(d) === period.start).flatMap((d) => d.hours);
    const named = hours.length > 0 ? hours : [{ time: start, endTime: [...days.flatMap((d) => d.hours), ...loose].find((h) => h.time === start)?.endTime ?? null }];
    return { rows: inPeriod(named.map((h) => row(period.start, h))), unreadable: false };
  }

  // Recurring. The calendar's own days are every week between its first and last date, which the event need not be on
  // (a workshop on 4 February and 22 April): only its page names them.
  const timed = days.some((d) => d.hours.length > 0) || loose.length > 0;
  // "I hele museets åbningstid fra 30. november til 30. december": an exhibition
  if (!timed && (span || s.when.some((l) => /åbningstid/i.test(l)))) return { rows: [], unreadable: false };
  // "hver torsdag undtagen den 4. marts", "tilmelding senest den 1. februar": the days named are not, or not all, its days
  if (span || days.length === 0 || s.when.some((l) => /\b(?:hver|alle)\s+\p{L}+dage?(?!\p{L})|undtagen|bortset|senest|frist/iu.test(l))) return { rows: [], unreadable: true };
  const rows = days.flatMap((d) => {
    const date = dateOf(d);
    return date ? (d.hours.length > 0 ? d.hours : [{ time: start, endTime: null }]).map((h) => row(date, h)) : [];
  });
  return { rows: inPeriod(rows), unreadable: offUnread || days.some((d) => !dateOf(d)) };
}

export type Selection = Period & { query?: string; includeCancelled: boolean; limit: number };

export function selectEvents(found: readonly Found[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const unreadable = found.filter((f) => f.unreadable).length;
  const rows = found
    .flatMap((f) => f.rows)
    .filter((r) => !seen.has(r.id) && seen.add(r.id))
    .filter((r) => (sel.includeCancelled || !r.cancelled) && words.every((w) => fold(`${r.title} ${r.description ?? ""}`).includes(w)))
    .sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Designmuseum Danmark (designmuseum.dk)",
    total: rows.length,
    // The calendar is of upcoming events, and may drop today's once it is over.
    complete: sel.from > sel.today && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
