/** Copenhagen here means Københavns + Frederiksberg Kommune, which is one area on KultuNaut. */
export const COPENHAGEN = "Kbh. og Frederiksberg";

const plain = (s: string) => s.trim().toLowerCase().replace(/-(?:storkommune|kommune|postby)$/, "");

/**
 * KultuNaut's own name for the asked area: exactly, or without what it is, so "Svendborg" is "Svendborg-storkommune".
 * Null when it has none: the site would leave the filter out without a word and answer with all of Denmark.
 */
export const areaNamed = (asked: string, known: readonly string[]): string | null =>
  known.find((a) => a.toLowerCase() === asked.trim().toLowerCase()) ?? known.find((a) => plain(a) === plain(asked)) ?? null;
