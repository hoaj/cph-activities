// Pure helpers that turn an item in Nordatlantens Brygge's calendar, and its own page, into the command's rows.

export const VENUE = "Nordatlantens Brygge";
export const ADDRESS = "Strandgade 91, 1401 København K";
const ORIGIN = "https://www.nordatlantens.dk";

type Text = string | null | undefined;
export type Entry = { href: string | null; title: string | null; kind: string | null; teaser: string | null; days: string[]; hours: string[] };
export type Page = {
  facts: { label: string | null; value: string | null }[];
  button: string | null;
  ticket: string | null;
  text: string[] | null;
  practical: string[] | null;
  links: { href: string | null; text: string | null }[];
};

export type Row = {
  id: string;
  title: string;
  category: string | null;
  date: string;
  time: string | null;
  endTime: string | null;
  firstDate: string;
  lastDate: string;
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
/** On one line, without the zero-width joiners the site's editor leaves behind. */
const line = (s: Text): string => (s ?? "").replace(/\u200d/g, "").replace(/\s+/g, " ").trim();

const MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const pad = (n: number | string) => String(n).padStart(2, "0");
const clock = (h: string, min = "00"): string | null => (Number(h) < 24 && Number(min) < 60 ? `${pad(h)}:${min}` : null);

/** `januar 12, 2027 19:30` or `jan. 12, 2027` as its day and its time; null without a real day. */
export function dateOf(text: Text): { date: string; time: string | null } | null {
  const m = /^(\p{L}{3,9})\.? (\d{1,2}), (\d{4})(?: (\d{1,2}):(\d{2}))?$/u.exec(line(text));
  if (!m) return null;
  const date = `${m[3]}-${pad(MONTHS.indexOf(m[1]!.toLowerCase().slice(0, 3)) + 1)}-${pad(m[2]!)}`;
  return isRealDate(date) ? { date, time: m[4] ? clock(m[4], m[5]) : null } : null;
}

/** The first and the last day; null when they cannot be read. */
export function daysOf(days: readonly string[]): { first: string; last: string } | null {
  const first = dateOf(days[0])?.date;
  const last = dateOf(days.at(-1))?.date;
  return first && last && last >= first ? { first, last } : null;
}

export const slugOf = (href: Text): string | null => /\/arrangement\/([a-z0-9-]+)\/?$/i.exec(href ?? "")?.[1] ?? null;

export const isExhibition = (e: Pick<Entry, "kind">): boolean => /udstilling/i.test(e.kind ?? "");

/** "ÅBENT MELLEM JUL OG NYTÅR" is the house's opening hours, not an event; "Åbent hus" is one. */
export const isOpeningHours = (title: Text): boolean =>
  /^(?:(?:vi )?(?:har |holder )?(?:åbent|lukket) (?:mellem|i|hele|over|til|fra|den|alle)(?!\p{L})|(?:jule|påske|sommer|ferie)(?:åbent|lukket)(?!\p{L})|(?:\p{L}+ )?åbningstider)/iu.test(line(title));

const MEMBERS = /(?:kun|forbeholdt|udelukkende) (?:for )?medlemmer|medlems(?:møde|aften|arrangement)|generalforsamling/i;
// In the text only a sentence about the event itself counts: "60 kr. kun for medlemmer" is a price.
const MEMBERS_TEXT = /(?:arrangementet|aftenen|foredraget|koncerten|filmen|visningen|workshoppen|festen|turen|adgang(?:en)?|deltagelse) er (?:kun |udelukkende |forbeholdt )(?:åben(?:t)? )?(?:for )?medlemmer/i;
/** An event only members may come to. A lower price for members is not that. */
export const isMembersOnly = (title: Text, teaser: Text, price: Text, text = ""): boolean =>
  MEMBERS.test(line(title)) || MEMBERS.test(line(teaser)) || /^(?:kun|forbeholdt) (?:for )?medlemmer/i.test(line(price)) || MEMBERS_TEXT.test(text);

// A status put before or after the title: "UDSOLGT: En aften", "En aften – AFLYST", "En aften (udsolgt)".
const WORD = String.raw`(udsolgt|sold[\s-]?out|aflyst|cancell?ed|udskudt|postponed|udsat(?! for))(?!\p{L})`;
const isSoldOut = (word: string) => /^(?:udsolgt|sold)/i.test(word);
const LEADING = new RegExp(String.raw`^[(\[]?\s*${WORD}\s*(?:[)\]]\s*[-–—:!|]*|[-–—:!|]+)\s*`, "iu");
const TRAILING = new RegExp(String.raw`(?:\s*[-–—:|]\s*${WORD}[\s!.]*|\s*[(\[]\s*${WORD}[^)\]]*[)\]][\s!.]*)$`, "iu");
const FIRST = new RegExp(String.raw`^[^\p{L}\d]*${WORD}`, "iu");

/** The title without its status words, and the status they gave. */
export function statusOf(raw: Text): { title: string; soldOut: true | null; cancelled: boolean } {
  let title = line(raw);
  let soldOut: true | null = null;
  let cancelled = false;
  for (;;) {
    const m = LEADING.exec(title) ?? TRAILING.exec(title);
    if (!m) break;
    if (isSoldOut((m[1] ?? m[2])!)) soldOut = true;
    else cancelled = true;
    title = (title.slice(0, m.index) + title.slice(m.index + m[0].length)).trim();
  }
  return { title, soldOut, cancelled };
}

/**
 * `60 / 80 kr` is the members' price and the ordinary one, in either order (`395 kr / 316 kr`): the higher is what
 * anyone pays. Free only when it is so for all: `Gratis adgang med kulturpas` is not.
 */
export function priceOf(text: Text): Pick<Row, "priceDKK" | "free" | "priceText"> {
  const priceText = line(text) || null;
  const amounts = [...(/kr|dkk|,-/i.test(priceText ?? "") ? priceText! : "").matchAll(/(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{2})?/g)].map((m) => Number(m[1]!.replace(/\./g, "")));
  if (amounts.length) {
    const priceDKK = Math.max(...amounts);
    return { priceDKK, free: priceDKK > 0 ? false : null, priceText };
  }
  const free = /^(?:gratis|fri)(?: (?:adgang|entré))?(?: for alle)?(?:,? \(?(?:obligatorisk |kræver )?tilmelding\)?)?[.!]?$/i.test(priceText ?? "");
  return { priceDKK: free ? 0 : null, free: free || null, priceText };
}

const inKommuner = (postcode: number) => (postcode >= 1000 && postcode <= 2450) || [2500, 2700, 2720].includes(postcode);

/** Towns a place without a postcode may name. */
const OUTSIDE = /(?<!\p{L})(?:kastrup|tårnby|dragør|hellerup|lyngby|roskilde|helsingør|humlebæk|malmø|malmö|lund|odense|aarhus|århus|aalborg|ålborg|t[oó]rshavn|reykjav[ií]k|nuuk)(?!\p{L})/iu;

/** The house, unless the page's `Hvor` names another place; null for one outside Københavns and Frederiksberg Kommune. */
export function placeOf(where: Text): { venue: string; address: string | null } | null {
  const text = line(where);
  if (!text || /nordatlantens brygge|strandgade 91/i.test(text)) return { venue: VENUE, address: ADDRESS };
  const postcode = /(?<!\d)(\d{4}) \p{Lu}/u.exec(text)?.[1];
  if (postcode ? !inKommuner(Number(postcode)) : OUTSIDE.test(text)) return null;
  // "Planted Kirke, Plantevej 1, 1401 København K"; a name alone has no address
  const [name, ...rest] = text.split(/,\s*/);
  return { venue: name!, address: rest.join(", ") || null };
}

function daysBetween(first: string, last: string): string[] {
  const days = [];
  const d = new Date(`${first}T12:00:00Z`);
  for (; d.toISOString().slice(0, 10) <= last; d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  return days;
}

type Showing = Pick<Row, "date" | "time" | "endTime" | "ticketUrl">;

/** The showings the page sells a ticket each for: `Torsdag 15. oktober 2026 kl. 19.30`, `KØB BILLET FREDAG 16/10 KL. 18`. */
export function ticketShowings(links: Page["links"], days: readonly string[]): Showing[] {
  const found = new Map<string, Showing>();
  for (const { href, text } of links) {
    const m = /(?<!\d)(\d{1,2})(?:\/(\d{1,2})|\. (\p{L}{3})).*?\bkl\.? ?(\d{1,2})(?:[.:](\d{2}))?/iu.exec(line(text));
    if (!m) continue;
    const month = m[2] ? Number(m[2]) : MONTHS.indexOf(m[3]!.toLowerCase()) + 1;
    const date = days.find((d) => d.slice(5) === `${pad(month)}-${pad(m[1]!)}`);
    const time = clock(m[4]!, m[5]);
    if (date && time && !found.has(`${date} ${time}`)) found.set(`${date} ${time}`, { date, time, endTime: null, ticketUrl: href });
  }
  return [...found.values()];
}

/** `alle dage under Copenhagen Light Festival kl. 17-22`: the hours of what is on several days. */
export function dailyHours(text: string): { time: string | null; endTime: string | null } {
  const m = /(?:alle dage|hver dag|dagligt)[^.]{0,80}?\bkl\.? ?(\d{1,2})(?:[.:](\d{2}))? ?[-–] ?(\d{1,2})(?:[.:](\d{2}))?/i.exec(text);
  return { time: m ? clock(m[1]!, m[2]) : null, endTime: m ? clock(m[3]!, m[4]) : null };
}

function showingsOf(e: Entry, page: Page, first: string, last: string, text: string): Showing[] {
  const days = daysBetween(first, last);
  const ticketUrl = /^https?:\/\//.test(page.ticket ?? "") ? page.ticket : null;
  // A festival's page may sell tickets to single events of it: those are not the festival.
  const sold = /festival/i.test(e.kind ?? "") ? [] : ticketShowings(page.links, days);
  if (sold.length > 1) return sold;
  if (first === last) {
    const [start, end] = [dateOf(e.hours[0])?.time ?? null, dateOf(e.hours[1])?.time ?? null];
    // a day whose hour is not filled in is midnight to the site
    const time = start === "00:00" ? null : start;
    return [{ date: first, time, endTime: end === start ? null : end, ticketUrl }];
  }
  // The calendar gives no hours for what is on several days; the text may.
  return days.map((date) => ({ date, ...dailyHours(text), ticketUrl }));
}

/** One item with its page as rows, one per showing; none for a members' event or one outside the two kommuner. */
export function rowsOf(e: Entry, page: Page): Row[] {
  const days = daysOf(e.days);
  const slug = slugOf(e.href);
  const { title, ...status } = statusOf(e.title);
  if (!days || !slug || !title) return [];
  const fact = (label: RegExp) => page.facts.find((f) => label.test(line(f.label)))?.value;
  const price = fact(/^pris/i);
  const place = placeOf(fact(/^hvor/i));
  const text = [e.teaser, ...(page.text ?? []), ...(page.practical ?? [])].map(line).filter(Boolean).join("\n");
  if (!place || isMembersOnly(title, e.teaser, price, text)) return [];
  // "Udsolgt" as the price or on the button, "AFLYST! ..." first in the teaser, "AFLYST KONCERT" as the title
  const said = [e.title, e.teaser, price, page.button].map((s) => FIRST.exec(line(s))?.[1]).filter((w) => w !== undefined);
  return showingsOf(e, page, days.first, days.last, text).map(({ date, time, endTime, ticketUrl }) => ({
    id: [slug, date, time?.replace(":", "")].filter(Boolean).join("-"),
    title,
    category: line(e.kind) || null,
    date,
    time,
    endTime,
    firstDate: days.first,
    lastDate: days.last,
    ...place,
    area: "cph",
    ...priceOf(price),
    soldOut: status.soldOut || said.some(isSoldOut) || null,
    cancelled: status.cancelled || said.some((w) => !isSoldOut(w)),
    url: `${ORIGIN}/arrangement/${slug}`,
    ticketUrl,
    description: text || null,
  }));
}

/** The events on in the period, whose pages are then read, soonest first; `unreadable` counts items that may be on in it but cannot be read. */
export function eventsIn(items: readonly Entry[], from: string, to: string): { events: Entry[]; unreadable: number } {
  const events = new Map<string, Entry>();
  let unreadable = 0;
  for (const e of items) {
    if (isExhibition(e) || isOpeningHours(e.title)) continue;
    const days = daysOf(e.days);
    if (days && (days.first > to || days.last < from)) continue;
    const slug = slugOf(e.href);
    // without its kind it may be an exhibition
    if (!days || !slug || !line(e.kind) || !statusOf(e.title).title) unreadable++;
    else events.set(slug, e);
  }
  return { events: [...events.values()].sort((a, b) => daysOf(a.days)!.first.localeCompare(daysOf(b.days)!.first)), unreadable };
}

export type Selection = { today: string; from: string; to: string; query?: string; includeCancelled: boolean; limit: number; unreadable: number; allRead: boolean };

export function selectEvents(all: readonly Row[], sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const rows = all.filter(
    (r) =>
      r.date >= sel.from &&
      r.date <= sel.to &&
      (!r.cancelled || sel.includeCancelled) &&
      words.every((w) => fold(`${r.title} ${r.category ?? ""} ${r.description ?? ""}`).includes(w)),
  );
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
  return {
    source: "Nordatlantens Brygge (nordatlantens.dk)",
    total: rows.length,
    // The calendar is of what is on and what comes, and may drop today's once it is over.
    complete: sel.from > sel.today && sel.allRead && sel.unreadable === 0 && rows.length <= sel.limit,
    unreadable: sel.unreadable,
    events: rows.slice(0, sel.limit),
  };
}
