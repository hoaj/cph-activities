// Pure helpers that turn a course with one meeting, from the search and from its own page, into the command's row.
import { inCity, type CityId } from "../../../../cities";

export type Card = {
  id: string;
  url: string;
  title: string;
  location: string | null;
  startDate: string | null;
  fromTime: string | null;
  toTime: string | null;
  numberOfLessons: string | null;
  price: number | null;
};
type Place = { name?: string | null; address?: { streetAddress?: string | null; postalCode?: string | null; addressLocality?: string | null } | null };
export type Course = { ld: { Event: { location?: Place[] | null }[] }; text: string[] | null };
export type Category = { value: string; path?: string | null; children?: { value: string; path?: string | null }[] | null };

export type Row = {
  id: string;
  title: string;
  category: string | null;
  subCategory: string | null;
  date: string;
  time: string | null;
  endTime: string | null;
  venue: string | null;
  address: string | null;
  area: CityId;
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  ticketUrl: string;
  description: string | null;
};

/** The search has one entry for all of a large town's postcodes, by its name. Any other is a postcode of its own ("2500  Valby"). */
export const TOWNS: Record<CityId, readonly string[]> = { kbh: ["København", "Frederiksberg"], svendborg: [] };
/** What the search's postcodes are called for the city. */
export const zipcodesOf = (city: CityId, keys: readonly string[]): string[] => [...TOWNS[city], ...keys.filter((k) => inCity(city, /^\d{4}(?= )/.exec(k)?.[0]))];

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
/** `25. januar, 2027` as 2027-01-25; null for anything else. */
export function dayOf(text: string | null): string | null {
  const m = /^(\d{1,2})\. (\p{L}+), (\d{4})$/u.exec(text?.trim() ?? "");
  const month = MONTHS.indexOf(m?.[2]?.toLowerCase() ?? "") + 1;
  const day = month ? `${m![3]}-${String(month).padStart(2, "0")}-${m![1]!.padStart(2, "0")}` : "";
  return isRealDate(day) ? day : null;
}
const clock = (s: string | null): string | null => (/^\d{2}:\d{2}$/.test(s ?? "") ? s : null);

/** `/oplev-din-by/rundvisninger/politigaarden-2527110022` in its parts; null for the few courses filed directly under a category, whose page is not read. */
export function pathOf(url: string): { category: string; kind: string; slug: string } | null {
  const m = /^\/([a-z0-9-]+)\/([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(url);
  return m && { category: m[1]!, kind: m[2]!, slug: m[3]! };
}

/** Held once, so one signs up and pays for that one time. */
export const isOneOff = (c: Card): boolean => c.numberOfLessons === "1";
export const isOnline = (...texts: (string | null | undefined)[]): boolean => texts.some((t) => /(?<!\p{L})on-?line(?!\p{L})/iu.test(t ?? ""));

/** The street, when the search gives one: a course without says ", København K". */
const streetOf = (c: Card): string => c.location?.replace(/,[^,]*$/, "").trim() ?? "";
/** The department that sells it, by the start of the course's number, which ends its address. */
const departmentOf = (c: Card): string | undefined => /-(\d{4})\d+$/.exec(c.url)?.[1];
const COMMON = new Set(["københavn", "workshop", "rundvisning", "foredrag", "begyndere"]);
const words = (c: Card): string[] => (c.title.toLowerCase().match(/\p{L}{6,}/gu) ?? []).filter((w) => !COMMON.has(w));
/** One tour or talk is often sold by several departments, each with seats of its own and a title of its own: the same day, hours and price, and a word in common. */
const same = (a: Card, b: Card): boolean =>
  a.startDate === b.startDate && a.fromTime === b.fromTime && a.toTime === b.toTime && a.price === b.price &&
  (a.title.trim() === b.title.trim() || (departmentOf(a) !== departmentOf(b) && words(a).some((w) => words(b).includes(w))));
/** The courses, those of one event together: first the one that says the street, then the oldest. */
export function grouped(courses: readonly Card[]): Card[][] {
  const groups: Card[][] = [];
  for (const c of [...courses].sort((a, b) => Number(!streetOf(a)) - Number(!streetOf(b)) || Number(a.id) - Number(b.id))) {
    const group = groups.find((g) => same(g[0]!, c));
    if (group) group.push(c);
    else groups.push([c]);
  }
  return groups;
}

const NAMED: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
/** Its entities as characters, without the soft hyphens the site sets in long words. */
const plain = (s: string | null | undefined): string | null =>
  (s ?? "").replaceAll("\u00ad", "").replace(/&(?:#(\d+)|([a-z]+));/gi, (m, n, name) => (n ? String.fromCodePoint(Number(n)) : (NAMED[name.toLowerCase()] ?? m))).replace(/\s+/g, " ").trim() || null;

/** The words the site has for a course's category, by the start of its address. */
export function categoryOf(url: string, categories: readonly Category[]): { category: string | null; subCategory: string | null } {
  const [, top, kind] = url.split("/");
  const all = categories.flatMap((c) => (c.children ?? []).map((k) => ({ category: c.value, subCategory: k.value, path: k.path })));
  const own = all.find((k) => k.path === `/${top}/${kind}`);
  return { category: own?.category ?? all.find((k) => k.path?.startsWith(`/${top}/`))?.category ?? null, subCategory: own?.subCategory ?? null };
}

/** One event as a row: `group` is who sells it, `full` the ids of those with no seat left, `course` the first one's page; "elsewhere" when that page says another town or online. */
export function toRow(group: Card[], date: string, course: Course | null, full: ReadonlySet<string>, categories: readonly Category[], city: CityId): Row | "elsewhere" {
  const lead = group[0]!;
  const open = group.find((c) => !full.has(c.id)) ?? lead;
  const place = course?.ld.Event[0]?.location?.[0];
  const [name, street, postcode, town] = [place?.name, place?.address?.streetAddress, place?.address?.postalCode, place?.address?.addressLocality].map(plain);
  if (isOnline(name, street) || inCity(city, postcode) === false) return "elsewhere";
  const url = `https://aof.dk${open.url}`;
  return {
    id: lead.id,
    title: plain(lead.title)!,
    ...categoryOf(lead.url, categories),
    date,
    time: clock(lead.fromTime),
    endTime: clock(lead.toTime),
    venue: name ?? null,
    // from the page, whose postcode the search lacks
    address: (course ? [street, [postcode, town].filter(Boolean).join(" ")].filter(Boolean).join(", ") : plain(lead.location?.replace(/^\s*,/, ""))) || null,
    area: city,
    priceDKK: lead.price,
    free: lead.price === null ? null : lead.price === 0,
    priceText: lead.price === null ? null : lead.price === 0 ? "Gratis" : `${lead.price} kr.`,
    soldOut: full.has(open.id) ? true : null,
    cancelled: /(?<!\p{L})aflyst(?!\p{L})/iu.test(lead.title),
    url,
    ticketUrl: url,
    description: course?.text?.flatMap((l) => plain(l) ?? []).join("\n") || null,
  };
}
