/** Small text helpers for comparing rows, and what a title or a description says beyond its words. */
import { TOWNS } from "../../../skills/cities";
import type { Source } from "../collect/types";

/** Titles and venues are compared pair by pair: what is worked out of one is kept. */
export function memo<T>(f: (text: string) => T): (text: string) => T {
  const seen = new Map<string, T>();
  return (text) => {
    if (seen.size > 20_000) seen.clear();
    if (!seen.has(text)) seen.set(text, f(text));
    return seen.get(text)!;
  };
}

/** Lower case, emoji and punctuation removed, whitespace collapsed; accents are kept. */
export const norm = (s: unknown): string =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Names many houses share, or that name a part of town: they say nothing about which place it is. */
export const COMMON = new Set([
  ...TOWNS.map(norm),
  ...("københavn k|københavn n|københavn s|københavn v|københavn ø|københavn nv|københavn sv|frederiksberg|indre by|østerbro|nørrebro|vesterbro|" +
    "kongens enghave|valby|vanløse|brønshøj|husum|brønshøj husum|bispebjerg|nordvest|amager|amager øst|amager vest|islands brygge|sydhavnen|nordhavn|ørestad|christianshavn|" +
    "biblioteket|børnebiblioteket|kulturhuset|kirken|teatret|værkstedet|salen|store sal|lille sal|glassalen|caféen|cafeen|scenen|store scene|lille scene|foyeren").split("|"),
]);

/** Whole words only: "rose" is not in "primrose". Both sides are normalised. */
export const containsWords = (long: string, short: string): boolean => ` ${long} `.includes(` ${short} `);

const anyCase = (words: string) => words.replace(/\p{L}/gu, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`);
const NOT = `(?<!(?<!\\p{L})(?:${anyCase("næsten|ikke|snart|første|er")})\\s)`;
const WHY = "(?:pga|p\\.g\\.a|på grund|grundet)(?!\\p{L})";
/**
 * A mark is the title's first word, or last: in brackets, after a dash, colon or comma, or in capitals. English words
 * are titles too, so they count first only in capitals or before a colon or bracket.
 */
function marks(da: string, en: string): RegExp[] {
  const word = `(?:${anyCase(da)}|${anyCase(en)})(?!\\p{L})`;
  const first = `(?:${anyCase(da)}|${en.toUpperCase()}|(?:${anyCase(en)})(?=\\s*[:)\\]]))(?!\\p{L})`;
  return [
    new RegExp(`^[^\\p{L}\\p{N}]*(?:[Oo][Bb][Ss](?!\\p{L})[^\\p{L}\\p{N}]*)?${first}[”"’']?(?:\\s+${WHY}[^:–—]*(?=[:–—]|$))?(?:\\s*\\([^)]*\\)(?=\\s*:))?[\\s!*)\\]:.,–—|/-]*`, "u"),
    new RegExp(`\\s*[([]\\s*${word}[^)\\]]*[)\\]][\\s!.*]*$`, "u"),
    new RegExp(`(?:\\s+[–—|/-]+|\\s*[:!/*,])\\s*${word}(?:\\s+${WHY}.*)?[\\s!.*]*$`, "u"),
    new RegExp(`\\s+${NOT}(?:${da.toUpperCase()}|${en.toUpperCase()})(?!\\p{L})[\\s!.*]*$`, "u"),
  ];
}
const CANCEL_MARKS = marks("aflyst|aflyses", "cancelled|canceled");
const SOLD_MARKS = marks("udsolgt", "sold out");

interface Stripped {
  plain: string;
  cancelled: boolean;
  soldOut: boolean;
}
const strip = memo((title: string): Stripped => {
  let plain = title.trim();
  let cancelled = false;
  let soldOut = false;
  for (let before = ""; before !== plain; ) {
    before = plain;
    for (const [list, set] of [[CANCEL_MARKS, () => (cancelled = true)], [SOLD_MARKS, () => (soldOut = true)]] as const) {
      for (const re of list) {
        const next = plain.replace(re, "").trim();
        if (next !== plain) set();
        plain = next;
      }
    }
  }
  return { plain: plain || title.trim(), cancelled, soldOut };
});
export const saysCancelled = (title: string): boolean => strip(title).cancelled;
export const saysSoldOut = (title: string): boolean => strip(title).soldOut;
/** The title without a mark that says the event is cancelled or sold out. */
export const plainTitle = (title: string): string => strip(title).plain;

/** Absalon's list cuts a text at about 200 characters, mid-word and without a mark. */
const CUTS: readonly Source[] = ["absalon"];

/** At most 300 characters. A text that was cut off ends with "..." after its last whole word. */
export function endText(text: string, source: Source): string {
  const t = text.trim();
  const dots = (s: string) => s.replace(/[\s,;:.…–—-]+$/u, "") + "...";
  const lastWordOff = (s: string) => s.replace(/(?:…|\.\.\.)$/, "").replace(/\s+\S*$/, "");
  const marked = /(?:…|\.\.\.)$/.test(t);
  if (t.length > 300 || (marked && t.length > 298)) return dots(lastWordOff(t.slice(0, 297)));
  // a short text of a source that cuts is whole, such as a club's line-up
  if (!CUTS.includes(source) || t.length < 65) return marked ? dots(t) : t;
  if (!marked && /[.!?"”’»)]$|\p{Extended_Pictographic}️?$/u.test(t)) return t;
  return dots(lastWordOff(t));
}
