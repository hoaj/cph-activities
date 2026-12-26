/**
 * What the sources' files (./sources) share to make a skill's rows into Items. Pure: no I/O, so the shapes the skills
 * return are tested against recorded outputs. The skills' outputs are read loosely (`any`): a shape that changed is a
 * Drift the skill's own Contract reports before it reaches here.
 */
import type { Item } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Raw = any;

/** The longest description an item keeps. */
export const DESCRIPTION_MAX = 300;
const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  aelig: "æ", oslash: "ø", aring: "å", AElig: "Æ", Oslash: "Ø", Aring: "Å", eacute: "é", Eacute: "É", auml: "ä", ouml: "ö", uuml: "ü",
};
export const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1]!.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e] ?? m;
  });

/** Plain text: tags dropped, entities decoded, whitespace collapsed, cut at a word boundary with "…" (at most `max` characters). "" when there is nothing. */
export function cleanText(s: unknown, max = DESCRIPTION_MAX): string {
  if (typeof s !== "string") return "";
  const t = decode(s.replace(/<(?:\/?[a-z]|!)[^>]*>/gi, " ")).replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const head = t.slice(0, max - 1);
  // cut on the last space when the next character is not the rest of the same word
  const at = t[max - 1] === " " ? max - 1 : head.lastIndexOf(" ");
  const base = at > max * 0.5 ? head.slice(0, at) : head;
  return base.replace(/[\s,;:.\-–—]+$/, "") + "…";
}
/** extra.description: the cleaned text of the first non-empty parts, joined; undefined when there is none. */
export const describe = (...parts: unknown[]): { description?: string; text?: string } => {
  const d = cleanText(parts.map((p) => cleanText(p, 1000)).filter(Boolean).join(" "));
  const text = parts.map((p) => cleanText(p, Infinity)).filter(Boolean).join(" ");
  return d ? { description: d, ...(text !== d && { text }) } : {};
};
export const num = (x: unknown): number | null => (typeof x === "number" ? x : null);
export const hhmm = (s: unknown): string | null => (typeof s === "string" && /^\d\d:\d\d/.test(s) ? s.slice(0, 5) : null);

/** "20-120 kr." -> {min:20, max:120}; text without a kr. or dkk unit gives nothing (a pointer, not a price). */
export function parsePrice(text: string | null | undefined): { min: number | null; max: number | null } {
  if (!text || !/kr|dkk/i.test(text)) return { min: null, max: null };
  const ns = [...text.matchAll(/(\d+(?:[.,]\d+)?)/g)].map((m) => Number(m[1]!.replace(",", ".")));
  return ns.length ? { min: Math.min(...ns), max: Math.max(...ns) } : { min: null, max: null };
}

export const base = (o: Partial<Item> & Pick<Item, "id" | "source" | "title" | "date">): Item => ({
  kind: "event", time: null, endTime: null, venue: null, address: null, area: "kbh", priceText: null, priceMin: null,
  priceMax: null, free: null, ageFrom: null, audience: [], categories: [], indoor: null, url: null, extra: {}, ...o,
});

/** A stable id from what identifies a row when the source gives none (no list position: it shifts). */
export const rowId = (source: string, date: string, time: string | null, title: string, venue?: string | null) =>
  `${source}:${date}:${time ?? "-"}:${title}${venue ? ":" + venue : ""}`;

/** "Kl. 10-17." in a text: the end of what begins at `time`, when the text gives one for that start only. */
export function endInText(time: string | null, text: string | null | undefined): string | null {
  if (!time || !text) return null;
  const at = (h: string, mm = "00") => `${h.padStart(2, "0")}:${mm}`;
  const ends = new Set<string>();
  for (const m of text.matchAll(/\bkl\.?\s*(\d{1,2})(?:[.:](\d{2}))?\s*[-–]\s*(\d{1,2})(?:[.:](\d{2}))?(?!\d)/gi)) {
    if (at(m[1]!, m[2]) === time && Number(m[3]) <= 24) ends.add(at(m[3]!, m[4]));
  }
  return ends.size === 1 ? [...ends][0]! : null;
}

/** A title that sells a subscription or a season pass, not one event: the map holds only what is free or paid per time. An "abonnementskoncert" also sells single tickets, so it stays. */
const SUBSCRIPTION = /(?:^|[^\p{L}])(?:(?:års|sæson)?abonnement|season (?:pass|ticket))(?!\p{L})|^(?:års|sæson)kort(?!\p{L})/iu;

/** The same row fetched twice (brugbyen's three audiences): one item, audiences joined. Subscriptions are left out. */
export function dedupe(items: Item[]): Item[] {
  const seen = new Map<string, Item>();
  const out: Item[] = [];
  for (const it of items) {
    if (SUBSCRIPTION.test(it.title)) continue;
    const k = it.id + "|" + it.date;
    const prev = seen.get(k);
    if (prev) {
      prev.audience = [...new Set([...prev.audience, ...it.audience])];
      continue;
    }
    seen.set(k, it);
    out.push(it);
  }
  return out;
}
