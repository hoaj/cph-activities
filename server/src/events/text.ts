/** Small text helpers for comparing rows. */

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

const MARK = /^\W*(?:aflyst|aflyses|cancelled|canceled|udsolgt|sold out)\b\W*|\W*\b(?:aflyst|aflyses|cancelled|canceled|udsolgt|sold out)\W*$/giu;
export const saysCancelled = (title: string): boolean => /^\W*(?:aflyst|aflyses|cancell?ed)\b|\b(?:aflyst|aflyses|cancell?ed)\W*$/iu.test(title);
export const saysSoldOut = (title: string): boolean => /^\W*(?:udsolgt|sold out)\b|\b(?:udsolgt|sold out)\W*$/iu.test(title);
/** The title without a mark that says the event is cancelled or sold out. */
export const plainTitle = (title: string): string => title.replace(MARK, "").trim() || title.trim();

/**
 * A text the source cut off ends with "..." after its last whole word. Billetto's lists cut at about 70 characters and
 * Absalon's at about 200, with no mark, so a text that does not end like a sentence counts as cut, unless it is short
 * (a club's line-up).
 */
export function endText(text: string): string {
  const t = text.trim();
  const trim = (s: string) => s.replace(/[\s,;:.…–—-]+$/u, "") + "...";
  if (/(?:…|\.\.\.)$/.test(t)) return trim(t);
  if (t.length < 65 || /[.!?"”’»)]$/.test(t)) return t;
  return trim(t.replace(/\s+\S*$/, ""));
}
