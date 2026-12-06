// Pure helpers that turn the calendar's list items and their WordPress details into the command's rows.

const ORIGIN = "https://migogkbh.dk";

export type Item = { href: string | null; title: string | null; places: string[]; categories: string[] };

export type Detail = {
  slug: string;
  link: string;
  title: { rendered: string };
  content?: { rendered: string } | null;
  several_days?: string | null;
  only_show_start_time?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  tickets_0_price?: string | number | null;
  tickets_0_link?: string | null;
  tickets_0_hide_free_label_from_ticket_link?: string | null;
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string | null;
  district: string | null;
  address: null;
  area: "cph";
  categories: string[];
  priceDKK: number | null;
  free: true | null;
  soldOut: null;
  cancelled: boolean;
  url: string;
  ticketUrl: string | null;
  description: string | null;
};

/**
 * Places the calendar names that are a district, a town or a region, not a house: an event that names only
 * these has no place to show on a map. Checked by hand against the site's whole list of places.
 */
const DISTRICTS = new Set(
  [
    "albertslund", "alsace", "amager", "amagerbro", "bagsværd", "bellahøj", "biografer landet over", "birkerød", "brøndby",
    "brønshøj", "carlsberg byen", "charlottenlund", "christiania", "christianshavn", "dragør", "emdrup", "enghave", "farum",
    "folehaven", "frederiksberg", "gentofte", "gladsaxe", "hellerup", "herlev", "hundested", "hvidovre", "indre by", "ishøj",
    "islands brygge", "kastrup", "klampenborg", "københavn", "kødbyen", "lyngby", "malmø", "nordhavn", "nordsjælland",
    "nordvest", "nørrebro", "refshaleøen", "rundt om i landet", "sundby", "sydhavn", "sydhavnen", "taastrup", "tårnby",
    "valby", "vanløse", "vesterbro", "vigerslev", "værløse", "ørestad", "ørestaden", "østerbro",
  ],
);
/** "København S", "København NV": a postal district. */
const POSTAL = /^københavn\s+(?:k|n|nv|s|sv|v|ø)$/;

export const isDistrict = (place: string): boolean => {
  const p = place.replace(/\s+/g, " ").trim().toLowerCase();
  return DISTRICTS.has(p) || POSTAL.test(p);
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** The event's slug from its page's link (`/kalender/begivenhed/<slug>/`); null for any other link. */
export function slugOf(href: string | null): string | null {
  if (!href) return null;
  try {
    const u = new URL(href, ORIGIN);
    if (u.origin !== ORIGIN) return null;
    return /^\/kalender\/begivenhed\/([^/]+)\/?$/.exec(u.pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** "2026-12-06 16:00:00" (Copenhagen time, as the site stores it) as a date and a clock; null for anything else. */
export function momentOf(s: string | null | undefined): { date: string; time: string } | null {
  const m = /^(\d{4}-\d{2}-\d{2})[ T]([01]\d|2[0-3]):([0-5]\d)(?::\d{2})?$/.exec((s ?? "").trim());
  return m && isRealDate(m[1]!) ? { date: m[1]!, time: `${m[2]}:${m[3]}` } : null;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—" };
const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m;
    const n = e[1]!.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });

/** Plain text of WordPress's HTML: tags dropped, entities decoded, whitespace collapsed. */
export const plain = (html: string): string =>
  decode(html.replace(/<[^>]*>/g, " ")).replace(/[​-‍﻿]/g, "").replace(/\s+/g, " ").trim();

/** The longest description a row keeps. */
export const DESCRIPTION_MAX = 600;
export function describe(html: string | null | undefined): string | null {
  const t = plain(html ?? "");
  if (!t) return null;
  if (t.length <= DESCRIPTION_MAX) return t;
  const head = t.slice(0, DESCRIPTION_MAX - 1);
  const at = head.lastIndexOf(" ");
  return `${(at > DESCRIPTION_MAX / 2 ? head.slice(0, at) : head).replace(/[\s,;:.\-–—]+$/, "")}…`;
}

/** The cheapest ticket the event states, in kroner; null when it states none. */
export function priceOf(p: string | number | null | undefined): number | null {
  if (typeof p === "number") return Number.isFinite(p) && p >= 0 ? p : null;
  const m = /^\s*(\d+(?:[.,]\d{1,2})?)\s*$/.exec(p ?? "");
  return m ? Number(m[1]!.replace(",", ".")) : null;
}

const httpUrl = (s: string | null | undefined): string | null => {
  try {
    const u = new URL(s ?? "");
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
};

/** Hours from one Copenhagen clock to another (both local, so a summer-time change may shift it by one). */
const hoursBetween = (a: { date: string; time: string }, b: { date: string; time: string }): number =>
  (Date.parse(`${b.date}T${b.time}:00Z`) - Date.parse(`${a.date}T${a.time}:00Z`)) / 3_600_000;

const CANCELLED = /^\s*(?:aflyst|cancell?ed)\b/i;

export type Outcome = { row: Row } | { skip: "severalDays" | "unreadable" };

/** One list item and its details as a row; a multi-day event is skipped, an item that cannot be read is unreadable. */
export function toRow(item: Item, detail: Detail | undefined): Outcome {
  const slug = slugOf(item.href);
  if (!slug || !detail) return { skip: "unreadable" };
  if (detail.several_days === "1") return { skip: "severalDays" };
  const start = momentOf(detail.start_time);
  const title = item.title?.trim() || plain(detail.title.rendered);
  if (!start || !title) return { skip: "unreadable" };
  const end = detail.only_show_start_time === "1" ? null : momentOf(detail.end_time);
  // a run over more than a day that the site did not mark as one (a weekend market): no single day to show it on
  if (end && hoursBetween(start, end) > 24) return { skip: "severalDays" };
  const places = item.places.map((p) => p.trim()).filter(Boolean);
  const stated = priceOf(detail.tickets_0_price);
  // a 0 the site does not show as "Gratis" is a ticket field left empty
  const price = stated === 0 && detail.tickets_0_hide_free_label_from_ticket_link === "1" ? null : stated;
  return {
    row: {
      id: slug,
      title,
      date: start.date,
      time: start.time,
      // an end before or at the start is no end
      endTime: end && `${end.date} ${end.time}` > `${start.date} ${start.time}` ? end.time : null,
      venue: places.find((p) => !isDistrict(p)) ?? null,
      district: places.find(isDistrict) ?? null,
      address: null,
      area: "cph",
      categories: item.categories.map((c) => c.trim()).filter(Boolean),
      priceDKK: price,
      free: price === 0 ? true : null,
      soldOut: null,
      cancelled: CANCELLED.test(title),
      url: httpUrl(detail.link) ?? `${ORIGIN}/kalender/begivenhed/${slug}/`,
      ticketUrl: httpUrl(detail.tickets_0_link),
      description: describe(detail.content?.rendered),
    },
  };
}

export type Selection = { today: string; from: string; to: string; includeCancelled: boolean; limit: number; stoppedEarly: boolean };

/** The rows of the period, soonest first, and whether they are all the calendar has for it. */
export function selectEvents(items: readonly Item[], details: ReadonlyMap<string, Detail>, sel: Selection) {
  const seen = new Set<string>();
  const rows: Row[] = [];
  const skipped = { severalDays: 0, unreadable: 0 };
  for (const item of items) {
    const slug = slugOf(item.href);
    if (slug && seen.has(slug)) continue;
    if (slug) seen.add(slug);
    const out = toRow(item, slug ? details.get(slug) : undefined);
    if ("skip" in out) {
      skipped[out.skip]++;
      continue;
    }
    const { row } = out;
    if (row.date < sel.from || row.date > sel.to) continue;
    if (row.cancelled && !sel.includeCancelled) continue;
    rows.push(row);
  }
  rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"} ${a.id}`.localeCompare(`${b.date} ${b.time ?? "99:99"} ${b.id}`));
  return {
    source: "MigogKBH (migogkbh.dk/kalender)",
    total: rows.length,
    // A day before today is never complete: the calendar's list is made for what is to come, and nothing says it
    // keeps every past event, so the collector must not delete stored rows on its word.
    complete: !sel.stoppedEarly && skipped.unreadable === 0 && sel.from >= sel.today && rows.length <= sel.limit,
    skipped,
    events: rows.slice(0, sel.limit),
  };
}
