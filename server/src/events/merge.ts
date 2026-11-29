/** Showings of one event, from several sources: grouped around a lead, which every one of them must match. */
import type { Source } from "../collect/types";
import { byStart, type Point, type Showing } from "./showings";
import { containsWords, norm, plainTitle } from "./text";

/** Starting values from hoaj/cph-activities#70, measured in #86. */
export const LIMITS = { startMinutes: 30, pointMetres: 300, wordShare: 0.5 };
export type Limits = typeof LIMITS;

/** Who leads: the venue's own programme, then the ticket sellers, then the calendars. */
export const LEAD_ORDER: readonly Source[] = ["kglteater", "visitorservice", "culturebox", "hangaren", "billetto", "teaterbilletter", "kulturkbh", "absalon", "kultunaut", "brugbyen"];

/** The lead first. */
export type Group = Showing[];

const FILLER = new Set("a af and at de den der det en er et for fra i med of og on på the til ved with".split(" "));
const words = (title: string): string[] => title.split(" ").filter((w) => !FILLER.has(w));

/** The same, or one contains the other, or they share most words (of the shorter, and at least two). */
export function sameTitle(a: string, b: string, limits: Limits = LIMITS): boolean {
  const x = norm(plainTitle(a));
  const y = norm(plainTitle(b));
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  if (s.length >= 5 && containsWords(l, s)) return true;
  const [f, m] = [new Set(words(s)), new Set(words(l))];
  const shared = [...f].filter((w) => m.has(w)).length;
  return shared >= 2 && shared > Math.min(f.size, m.size) * limits.wordShare;
}

/** A venue text names a venue, and perhaps its house or room: any of those may be the other source's name for it. */
const names = (venue: string | null): string[] =>
  (venue ?? "")
    .split(/,|\||\s[-–]\s/)
    .map((p) => norm(p).replace(/^(?:kulturhuset|spillestedet|teatret|teater) /, ""))
    .filter((p) => p.length >= 3);
const sameVenue = (a: string | null, b: string | null): boolean => names(a).some((x) => names(b).some((y) => containsWords(x, y) || containsWords(y, x)));

export function metres(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6_371_000;
}

type Placed = { title: string; venue: string | null; point?: Point | null };
function sameEvent(a: Placed, b: Placed, limits: Limits): boolean {
  const missing = (p: Placed) => !p.venue && !p.point;
  if (missing(a) || missing(b)) return norm(plainTitle(a.title)) === norm(plainTitle(b.title));
  if (!sameTitle(a.title, b.title, limits)) return false;
  return sameVenue(a.venue, b.venue) || (!!a.point && !!b.point && metres(a.point, b.point) <= limits.pointMetres);
}

const minutes = (start: string): number => Date.parse(start + "Z") / 60_000;
const startOf = (g: Group): string | null => g.find((s) => s.start)?.start ?? null;
/** Minutes between two starts; Infinity when one has none. */
const apart = (a: string | null, b: string | null): number => (a === b ? 0 : a && b ? Math.abs(minutes(a) - minutes(b)) : Infinity);
const identical = (a: Showing, b: Showing): boolean =>
  a.row.source === b.row.source && a.start === b.start && norm(a.row.title) === norm(b.row.title) && norm(a.row.venue) === norm(b.row.venue);

/**
 * Source by source in lead order: each showing joins the matching group with the nearest start, or becomes a lead.
 * A group takes one showing of a source, unless two are identical. A showing with no start joins a group that has one
 * (or the other way round) only when nothing else of that title and place is on that day, and the titles are the same or one contains the other.
 */
export function group(showings: Showing[], limits: Limits = LIMITS): Group[] {
  const groups: Group[] = [];
  for (const source of LEAD_ORDER) {
    const unique: Showing[][] = [];
    const own = showings.filter((s) => s.row.source === source).sort((a, b) => byStart(a, b) || a.row.id.localeCompare(b.row.id));
    for (const s of own) {
      const same = unique.find((u) => identical(u[0]!, s));
      if (same) same.push(s);
      else unique.push([s]);
    }
    const pairs: { u: Showing[]; g: Group; gap: number }[] = [];
    for (const u of unique) {
      const matching = groups.filter((g) => sameEvent(g[0]!.row, u[0]!.row, limits));
      for (const g of matching) {
        const gap = apart(startOf(g), u[0]!.start);
        const alone = matching.length === 1 && unique.filter((o) => sameEvent(g[0]!.row, o[0]!.row, limits)).length === 1;
        // without a time to agree on, sharing most words is too little
        const alike = () => sameEvent(g[0]!.row, u[0]!.row, { ...limits, wordShare: 1 });
        if (gap <= limits.startMinutes || (gap === Infinity && alone && alike())) pairs.push({ u, g, gap });
      }
    }
    pairs.sort((a, b) => a.gap - b.gap);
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
