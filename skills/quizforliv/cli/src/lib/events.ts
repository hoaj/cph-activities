// Pure helpers that turn a card in Quiz For Liv's list of pub quizzes into the command's row.
import type { CityId } from "../../../../cities";

export const LIST_URL = "https://quizforliv.dk/pubquizzer/";

/** A quiz's card: `meta` holds its lines (day, clock, place, team size, price), in no order the page names. */
export type Card = { title: string | null; badge: string | null; meta: string[]; action: string | null; link: string | null; facebook: string | null };
/** The cards under one heading, "December 2026": a card's day names no year. */
export type Month = { heading: string | null; cards: Card[] };

export type Row = {
  id: string;
  title: string;
  category: string | null;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string;
  address: string | null;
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

export const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const slug = (s: string) => fold(s.toLowerCase().replace(/ø/g, "oe").replace(/æ/g, "ae").replace(/å/g, "aa")).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// The list names a bar and its town only: the addresses of the bars it uses in each city.
const ADDRESSES: Partial<Record<CityId, [RegExp, string][]>> = {
  kbh: [
    [/^pub (?:&|og) sport$/i, "Vester Voldgade 9, 1552 København V"],
    [/^øb[\s-]*ølbar$/i, "Østerbrogade 74, 2100 København Ø"],
  ],
  svendborg: [
    [/^børsen$/i, "Gerritsgade 31, 5700 Svendborg"],
    [/^guldsalen$/i, "Ramsherred 4, 5700 Svendborg"],
  ],
};
/** The towns that are the city, as the list writes them. */
const TOWNS: Record<CityId, RegExp> = {
  kbh: /^(?:københavn|frederiksberg)(?!\p{L})/iu,
  svendborg: /^(?:svendborg|thurø|tåsinge|troense|vester skerninge|ollerup|stenstrup|skårup|vejstrup|oure|gudme|gudbjerg|hesselager|lundeborg)(?!\p{L})/iu,
};

const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];

/** "Mandag 28. december" under "December 2026" as 2026-12-28; null for no real day. */
export function dateOf(line: string | undefined, heading: string | null): string | null {
  const day = /(\d{1,2})\.\s*(\p{L}+)/u.exec(line ?? "");
  const year = /\b(20\d{2})\b/.exec(heading ?? "")?.[1];
  const month = MONTHS.indexOf(day?.[2]?.toLowerCase() ?? "") + 1;
  if (!day || !year || !month) return null;
  const date = `${year}-${String(month).padStart(2, "0")}-${day[1]!.padStart(2, "0")}`;
  return isRealDate(date) ? date : null;
}

/** "19.00–21.15" as its start and its end. */
export function clockOf(line: string | undefined): { time: string | null; endTime: string | null } {
  const [time = null, endTime = null] = [...(line ?? "").matchAll(/(\d{1,2})[.:](\d{2})/g)].filter((m) => Number(m[1]) < 24 && Number(m[2]) < 60).map((m) => `${m[1]!.padStart(2, "0")}:${m[2]}`);
  return { time, endTime };
}

/** A price said to be per person gives an amount; one for a team ("200 kr. pr. holdbillet"), or that does not say whose it is, only its text. */
export function priceOf(text: string | null): { priceDKK: number | null; free: boolean | null } {
  if (/^gratis(?: for alle)?[.!]?$/i.test(text ?? "")) return { priceDKK: 0, free: true };
  const each = /^(\d+)(?:,00)?\s*kr\.?\s*pr\.?\s*(?:person|deltager)$/i.exec(text ?? "")?.[1];
  if (each) return { priceDKK: Number(each), free: Number(each) === 0 };
  return { priceDKK: null, free: /[1-9]\d*\s*kr/i.test(text ?? "") ? false : null };
}

const SOLD_OUT = /(?<!\p{L})(?:udsolgt|sold[\s-]?out)(?!\p{L})/iu;
const CANCELLED = /(?<!\p{L})(?:aflyst|cancell?ed|udskudt)(?!\p{L})/iu;
// A status before or after the title: "AFLYST: Fodboldquiz", "Fodboldquiz (UDSOLGT)".
const LEADING = /^[(\[]?\s*(?:udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt)\s*[)\]]?\s*[-–—:!|]*\s+/iu;
const TRAILING = /\s*[-–—:|(\[]\s*(?:udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt)\s*[)\]!.]*$/iu;

type Facts = { date: string | null; time: string | null; endTime: string | null; venue: string | null; town: string | null; team: string | null; priceText: string | null };

/** What a card's lines say, each told by its form. */
export function factsOf(card: Card, heading: string | null): Facts {
  const rest = card.meta.map((l) => l.trim()).filter(Boolean);
  const take = (re: RegExp): string | undefined => {
    const i = rest.findIndex((l) => re.test(l));
    return i < 0 ? undefined : rest.splice(i, 1)[0];
  };
  const day = take(/^(?:(?:man|tirs|ons|tors|fre|lør|søn)dag\s+)?(?:den\s+)?\d{1,2}\.\s*\p{L}+$/iu);
  const clock = take(/^(?:kl\.?\s*)?\d{1,2}[.:]\d{2}(?:\s*[-–]\s*\d{1,2}[.:]\d{2})?$/i);
  const priceText = take(/\bkr\b|\bgratis\b/i) ?? null;
  const team = take(/^maks\b/i) ?? null;
  const place = /^(.+)\s[-–]\s(.+)$/.exec(take(/\s[-–]\s/) ?? "");
  return { date: dateOf(day, heading), ...clockOf(clock), venue: place?.[1]!.trim() ?? null, town: place?.[2]!.trim() ?? null, team, priceText };
}

const http = (s: string | null): string | null => (s && /^https?:\/\//.test(s) ? s : null);

/** One card as a row; null for one with no readable title, day, clock or place, which the command counts as unreadable. */
export function toRow(card: Card, heading: string | null, city: CityId = "kbh"): Row | null {
  const f = factsOf(card, heading);
  const raw = (card.title ?? "").replace(/\s+/g, " ").trim();
  const title = raw.replace(LEADING, "").replace(TRAILING, "").trim();
  if (!title || !f.date || !f.time || !f.venue) return null;
  const status = [raw, card.badge, card.action].join(" | ");
  const link = http(card.link);
  const badge = card.badge?.trim() || null;
  return {
    // the list gives no id, and a bar's ticket page may be used again for its next quiz
    id: `${f.date}-${f.time.replace(":", "")}-${slug(f.venue)}`,
    title,
    category: badge && !SOLD_OUT.test(badge) && !CANCELLED.test(badge) ? badge : null,
    date: f.date,
    time: f.time,
    endTime: f.endTime,
    venue: f.venue,
    address: ADDRESSES[city]?.find(([re]) => re.test(f.venue!))?.[1] ?? null,
    area: city,
    ...priceOf(f.priceText),
    priceText: f.priceText,
    soldOut: SOLD_OUT.test(status) || null,
    cancelled: CANCELLED.test(status),
    url: link ?? http(card.facebook) ?? LIST_URL,
    ticketUrl: link,
    description: f.team,
  };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; city: CityId; limit: number };

/** `onPage` is how many quizzes the page holds, in a month or not: more than the months hold means some were not read. */
export function selectEvents(months: readonly Month[], onPage: number, sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const rows: Row[] = [];
  let unreadable = 0;
  let cards = 0;
  for (const month of months) {
    for (const card of month.cards) {
      cards++;
      const { date, town } = factsOf(card, month.heading);
      // A quiz in another town, or on a day outside the period, says nothing about the period here.
      if (town && !TOWNS[sel.city].test(town)) continue;
      if (date && (date < sel.from || date > sel.to)) continue;
      const row = toRow(card, month.heading, sel.city);
      if (!row) {
        unreadable++;
        continue;
      }
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (row.cancelled && !sel.includeCancelled) continue;
      if (!words.every((w) => fold(`${row.title} ${row.category ?? ""} ${row.venue}`).includes(w))) continue;
      rows.push(row);
    }
  }
  rows.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  return {
    source: "Quiz For Liv (quizforliv.dk)",
    total: rows.length,
    // The list is of upcoming quizzes in all towns, and may drop today's once it has begun. One with no quiz in any
    // town has not been seen: it is not taken as proof that there are none.
    complete: sel.from > sel.today && cards > 0 && cards >= onPage && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
