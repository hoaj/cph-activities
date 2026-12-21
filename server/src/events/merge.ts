/** Showings of one event, from several sources: grouped around a lead, which every one of them must match. */
import type { Source } from "../collect/types";
import { addressQuery } from "../places/query";
import { byStart, type Point, type Row, type Showing } from "./showings";
import { COMMON, containsWords, memo, norm, plainTitle } from "./text";

/** Starting values from hoaj/cph-activities#70, measured in #86. */
export const LIMITS = { startMinutes: 30, pointMetres: 300, wordShare: 0.5 };
export type Limits = typeof LIMITS;

/** Who leads: the venue's own programme, then the ticket sellers, then the calendars. */
export const LEAD_ORDER: readonly Source[] = ["kglteater", "visitorservice", "culturebox", "hangaren", "vega", "parken", "rort", "thepond", "icc", "salsaacademy", "jernbanecafeen", "pylonen", "rallys", "femoeren", "ffi", "bellacenter", "bartof", "citizen", "dyremark", "parkrun", "sydhavnensvinbar", "forelsketienfart", "mojo", "nationalmuseet", "rust", "smk", "knockknock", "tivoli", "rundetaarn", "sjaellandsgadebad", "centralhjornet", "ungdomshuset", "stengade", "tapperietbrus", "dialektbar", "cafebopa", "kayakbar", "taphouse", "dortheasbar", "kellervenner", "kareten", "nordhus", "yogo", "inipi", "frederiksbergbadene", "dgibyen", "kbhbadeklub", "saunasvala", "luma", "bodenhoffs", "amagerrecords", "cafeen", "quizforliv", "kappabar", "theglobe", "dac", "designmuseum", "nordatlantens", "vartov", "empirebio", "tophaandbold", "kbhallen", "facebook", "billetto", "teaterbilletter", "kulturkbh", "cykom", "absalon", "swingshoes", "tangodk", "salsavida", "kultunaut", "migogkbh", "brugbyen", "loppemarkeder", "mato", "polomaps"];

/** The lead first. */
export type Group = Showing[];

/** What a title is compared by. */
const titleKey = memo((title: string) => norm(plainTitle(title)));
/** A code of two or three letters in brackets, such as a country's after a name: "Roya (dk)", "Kontravoid (US/CA)". */
const CODE = /\(\s*\p{L}{2,3}(?:\s*[/,&+]\s*\p{L}{2,3})*\s*\)/gu;
const codes = memo((title: string) => (plainTitle(title).match(CODE) ?? []).map(norm).sort().join());
const bareKey = memo((title: string) => norm(plainTitle(title).replace(CODE, " ")));
/** Without their codes, unless both have codes and not the same: "Omvisning (EN)" is not "Omvisning (DA)". */
const keys = (a: string, b: string): [string, string] =>
  codes(a) && codes(b) && codes(a) !== codes(b) ? [titleKey(a), titleKey(b)] : [bareKey(a), bareKey(b)];

const FILLER = new Set("a af and at børn de den der det en er et familier for fra i med of og on på the til ved with år".split(" "));
const words = (title: string): string[] => title.split(" ").filter((w) => !FILLER.has(w) && !/^\d+$/.test(w));
const numbers = (title: string): string => [...new Set(title.match(/\d+/g) ?? [])].sort().join();
/** 3 the same, 2 one contains the other, 1 most words shared, 0 another event. */
type Likeness = 0 | 1 | 2 | 3;

/** The same, or one contains the other, or they share most words (of the shorter, and at least two). "(1-6 år)" is not "(7-12 år)". */
export function likeness(a: string, b: string, limits: Limits = LIMITS): Likeness {
  const [x, y] = keys(a, b);
  if (!x || !y) return 0;
  // "Julefreds Koncert" is "Julefredskoncert" (#187)
  if (x === y || squash(x) === squash(y)) return 3;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  if (s.length >= 5 && containsWords(l, s)) return 2;
  if (numbers(s) && numbers(l) && numbers(s) !== numbers(l)) return 0;
  const [f, m] = [new Set(words(s)), new Set(words(l))];
  const shared = [...f].filter((w) => m.has(w)).length;
  return shared >= 2 && shared > Math.min(f.size, m.size) * limits.wordShare ? 1 : 0;
}

/** Houses of several houses: when the text names more, it is the more that says which. */
const INSTITUTIONS = new Set(["det kongelige teater", "tivoli", "nordisk film biografer", "københavns universitet"]);
/** The house first, then what else the text names: its room, its institution or its street. */
const names = memo((venue: string): string[] => {
  const parts = venue
    .split(/,|\||\s[-–]\s/)
    .map((p) => norm(p).replace(/é/g, "e").replace(/(?:^| )(?:\d+ sal|stuen)$/, "").replace(/^\d{4} (?=københavn)/, ""))
    .filter((p) => p.length >= 3 && !COMMON.has(p))
    .map((p) => {
      const bare = p.replace(/^(?:kulturhuset|spillestedet|teatret|teater) /, "");
      return bare.length >= 3 && !COMMON.has(bare) ? bare : p;
    });
  const houses = parts.filter((p) => !INSTITUTIONS.has(p));
  return houses.length ? houses : parts;
});
const squash = (s: string): string => s.replace(/ /g, "");
/** The two houses' names are the same or one contains the other, or one's house is named in the other's text. */
function sameVenue(a: string | null, b: string | null): boolean {
  const [x, y] = [names(a ?? ""), names(b ?? "")];
  if (!x.length || !y.length) return norm(a) !== "" && norm(a) === norm(b);
  const [p, q] = [x[0]!, y[0]!];
  const named = (part: string, house: string) => squash(part) === squash(house) || (part.includes(" ") && containsWords(house, part));
  return containsWords(p, q) || containsWords(q, p) || x.some((n) => named(n, q)) || y.some((n) => named(n, p));
}

export function metres(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6_371_000;
}

type Placed = Pick<Row, "title" | "venue" | "point" | "address" | "page" | "source">;
/** The same street and number, unless the points say that it is two houses. */
function sameHouse(a: Placed, b: Placed): boolean {
  const key = addressQuery(a)?.key;
  return key !== undefined && key === addressQuery(b)?.key && !(a.point && b.point && metres(a.point, b.point) > HOUSE_METRES);
}
/** Points of one address this far apart are of two houses: a garden as large as Tivoli is one. */
export const HOUSE_METRES = 1000;
function alike(a: Placed, b: Placed, limits: Limits): Likeness {
  const like = likeness(a.title, b.title, limits);
  const missing = (p: Placed) => !p.venue && !p.point;
  if (missing(a) || missing(b)) return like === 3 ? 3 : 0;
  return sameVenue(a.venue, b.venue) || sameHouse(a, b) || (!!a.point && !!b.point && metres(a.point, b.point) <= limits.pointMetres) ? like : 0;
}

/** The lead's title at the group's place, which is the lead's unless it has none. */
const asPlaced = (g: Group): Placed => {
  const placed = g.find((s) => s.row.venue || s.row.point)?.row;
  return { title: g[0]!.row.title, venue: placed?.venue ?? null, point: placed?.point ?? null, address: placed?.address ?? null, page: placed?.page, source: (placed ?? g[0]!.row).source };
};
const minutes = (start: string): number => Date.parse(start + "Z") / 60_000;
const startOf = (g: Group): string | null => g.find((s) => s.start)?.start ?? null;
const identical = (a: Showing, b: Showing): boolean =>
  a.start === b.start && (titleKey(a.row.title) || a.row.title) === (titleKey(b.row.title) || b.row.title) && norm(a.row.venue) === norm(b.row.venue) && norm(a.row.address) === norm(b.row.address);

/**
 * Source by source in lead order: each showing joins the matching group with the nearest start (of several, the one
 * with the likest title), or becomes a lead. A group takes one showing of a source, unless two are identical. Where one
 * has no start, the titles must be the same or one contain the other, and the day may hold no second start of it.
 */
export function group(showings: Showing[], limits: Limits = LIMITS): Group[] {
  const groups: Group[] = [];
  /** The only start that day for this title at this place, within the limit. */
  const oneStart = (p: Placed): boolean => {
    const at = showings.filter((s) => s.start && alike(p, s.row, { ...limits, wordShare: 1 })).map((s) => minutes(s.start!));
    return at.length > 0 && Math.max(...at) - Math.min(...at) <= limits.startMinutes;
  };
  for (const source of LEAD_ORDER) {
    const unique: Showing[][] = [];
    const own = showings.filter((s) => s.row.source === source).sort((a, b) => byStart(a, b) || key(a).localeCompare(key(b)));
    for (const s of own) {
      const same = unique.find((u) => identical(u[0]!, s));
      if (same) same.push(s);
      else unique.push([s]);
    }
    const pairs: { u: Showing[]; g: Group; gap: number; like: Likeness; extra: number }[] = [];
    for (const u of unique) {
      for (const g of groups) {
        const like = alike(asPlaced(g), u[0]!.row, limits);
        if (!like) continue;
        const extra = Math.abs(titleKey(g[0]!.row.title).length - titleKey(u[0]!.row.title).length);
        const [a, b] = [startOf(g), u[0]!.start];
        if (a && b) {
          const gap = Math.abs(minutes(a) - minutes(b));
          if (gap <= limits.startMinutes) pairs.push({ u, g, gap, like, extra });
        } else if (like >= 2 && ((!a && !b) || oneStart(a ? u[0]!.row : asPlaced(g)))) pairs.push({ u, g, gap: Infinity, like, extra });
      }
    }
    pairs.sort((a, b) => (a.gap === b.gap ? 0 : a.gap - b.gap) || b.like - a.like || a.extra - b.extra);
    const placed = new Set<Showing[]>();
    const taken = new Set<Group>();
    for (const { u, g } of pairs) {
      if (placed.has(u) || taken.has(g)) continue;
      g.push(...u);
      placed.add(u);
      taken.add(g);
    }
    groups.push(...unique.filter((u) => !placed.has(u)));
  }
  return groups;
}

/** What a showing says, so that the order does not depend on how the rows came or on their ids. */
const key = (s: Showing): string => [s.row.title, s.row.venue, s.row.address, s.row.id].join("\n");
