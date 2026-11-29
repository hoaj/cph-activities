/** Small text helpers for comparing rows, and what a title or a description says beyond its words. */
import { cleanText } from "../collect/normalise";
import type { Source } from "../collect/types";

/** Lower case, emoji and punctuation removed, whitespace collapsed; accents are kept. */
export const norm = (s: unknown): string =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Whole words only: "rose" is not in "primrose". Both sides are normalised. */
export const containsWords = (long: string, short: string): boolean => ` ${long} `.includes(` ${short} `);

const CANCELLED = "aflyst|aflyses";
const SOLD_OUT = "udsolgt";
/** English marks only in capitals: "Cancelled" is also a title. */
const EN_CANCELLED = "CANCELLED|CANCELED";
const EN_SOLD_OUT = "SOLD OUT";
const anyCase = (words: string) => words.replace(/\p{L}/gu, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`);
/** A mark stands first, in brackets last, after a dash or colon last, or last in capitals. Not "næsten udsolgt". */
const marks = (da: string, en: string): RegExp[] => {
  const any = `(?:${anyCase(da)}|${en})`;
  const why = "(?:\\s+(?:pga|p\\.g\\.a|på grund|grundet)(?!\\p{L}).*)?";
  return [
    new RegExp(`^[\\s*!([]*${any}(?!\\p{L})(?:[\\s*!]*[)\\]:–—|/-]+[\\s*!]*|[\\s*!]*$|!+\\s*|\\s*[*]+[\\s*!]*)`, "u"),
    new RegExp(`\\s*[([]\\s*${any}(?!\\p{L})[^)\\]]*[)\\]][\\s!.*]*$`, "u"),
    new RegExp(`(?:\\s+[–—|-]+|\\s*[:!/*])\\s*${any}(?!\\p{L})${why}[\\s!.*]*$`, "u"),
    new RegExp(`\\s+(?:${da.toUpperCase()}|${en})(?!\\p{L})[\\s!.*]*$`, "u"),
  ];
};
const CANCEL_MARKS = marks(CANCELLED, EN_CANCELLED);
const SOLD_MARKS = marks(SOLD_OUT, EN_SOLD_OUT);

function strip(title: string): { plain: string; cancelled: boolean; soldOut: boolean } {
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
}
export const saysCancelled = (title: string): boolean => strip(title).cancelled;
export const saysSoldOut = (title: string): boolean => strip(title).soldOut;
/** The title without a mark that says the event is cancelled or sold out. */
export const plainTitle = (title: string): string => strip(title).plain;

/** Billetto's lists cut a text at about 70 characters and Absalon's at about 200, mid-word and without a mark. */
const CUTS: readonly Source[] = ["billetto", "absalon"];

/** At most 300 characters. A text that was cut off ends with "..." after its last whole word. */
export function endText(text: string, source: Source): string {
  const t = cleanText(text, 298);
  const dots = (s: string) => s.replace(/[\s,;:.…–—-]+$/u, "") + "...";
  const marked = /(?:…|\.\.\.)$/.test(t);
  if (t !== cleanText(text, Infinity)) return dots(t);
  if (!CUTS.includes(source)) return marked ? dots(t) : t;
  // a club's line-up is short and whole; a longer text of these two that does not end like a sentence was cut
  if (!marked && (t.length < 65 || /[.!?"”’»)]$/.test(t) || /\p{Extended_Pictographic}️?$/u.test(t))) return t;
  return dots(t.replace(/(?:…|\.\.\.)$/, "").replace(/\s+\S*$/, ""));
}
