// Reads what an event's own page adds: its price line, point and text.
import site from "../site";

export type Price = { text: string; minDKK: number | null; maxDKK: number | null; free: boolean | null };

const EMAIL = /[\p{L}\p{N}._+-]{1,64}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
/** The page's price line: labelled, or only a word when the event is free. */
const LABELLED = /^Entré(?::\s*(.*))?$/;
const FREE = /^(?:fri entré|gratis(?: adgang| entré)?|free(?: entry)?)[\s.!]*$/i;
const NUMBER = "(?:\\d{1,3}(?:[. ]\\d{3})+|\\d+)(?:[.,]\\d{2})?(?!\\d)";
const NUMBERS = `(${NUMBER}(?:\\s*(?:[-–/]|,|og|eller|til)\\s*${NUMBER})*)`;
/** "195-395 kr", "60, 80 og 100 kr", "120,-", "kr. 75". */
const AMOUNT = new RegExp(`(?<![\\d.,])(?:${NUMBERS}(?:\\s*(?:kr|kroner|dkk)(?!\\p{L})|\\s*,-)|(?<!\\p{L})(?:kr|dkk)\\.?\\s*${NUMBERS})`, "giu");
/** What one visitor can't buy a ticket for: a group's or a companion's price, a surcharge, a discount, a fee. */
const NO_TICKET = /(?<!\p{L})(?:grupper?|ledsagere?|prisforhøjelse|rabat|gebyr)(?!\p{L})|\+\s*$/iu;

const number = (s: string) => Number(s.replace(/[. ](?=\d{3})/g, "").replace(",", "."));
const isPrice = (line: string) => LABELLED.test(line) || FREE.test(line);
/** The price line among the event's paragraphs; the organiser's text is in none of them. */
const priceLine = (paragraphs: string[]) => paragraphs.findLast(isPrice);

/** Null when the page has no price line, or an empty one. */
export function parsePrice(paragraphs: string[]): Price | null {
  const line = priceLine(paragraphs);
  const text = (line && (LABELLED.exec(line) ? LABELLED.exec(line)![1] : line))?.replace(EMAIL, "[e-mail]").trim();
  if (!text) return null;
  if (FREE.test(text)) return { text, minDKK: 0, maxDKK: 0, free: true };
  // each amount's label is what stands between it and the amount before; what is free has none
  let end = 0;
  const amounts = [...text.matchAll(AMOUNT)].flatMap((m) => {
    const label = text.slice(end, m.index).split(/gratis/i).at(-1)!;
    end = m.index + m[0].length;
    return NO_TICKET.test(label) ? [] : [...(m[1] ?? m[2])!.matchAll(new RegExp(NUMBER, "g"))].map((n) => number(n[0]));
  });
  if (!amounts.length) return { text, minDKK: null, maxDKK: null, free: null };
  const max = Math.max(...amounts);
  return { text, minDKK: Math.min(...amounts), maxDKK: max, free: max === 0 };
}

/** The event's whole text without the price line and the other dates (`group`, the last lines of `lines`); e-mail addresses removed. */
export function pageText(lines: string[], group: string[], paragraphs: string[]): string | null {
  const own = group.length && lines.slice(-group.length).join("\n") === group.join("\n") ? lines.slice(0, -group.length) : [...lines];
  const price = own.lastIndexOf(priceLine(paragraphs) ?? "");
  if (price >= 0) own.splice(price, 1);
  return own.join("\n").replace(EMAIL, "[e-mail]") || null;
}

/** "Lat: 55.6734", "Lon: 12.5827". Null when a number is missing or 0. */
export function pointOf(lines: string[]): { lat: number; lng: number } | null {
  const of = (label: string) => Number(lines.find((l) => l.startsWith(`${label}:`))?.slice(label.length + 1));
  const lat = of("Lat");
  const lng = of("Lon");
  return lat && lng ? { lat, lng } : null;
}

/** The event's number, from its page on kultunaut.dk or on its own; null when it is neither. */
export function eventId(input: string): string | null {
  const s = input.trim();
  if (/^\d+$/.test(s)) return s;
  let url: URL;
  try {
    url = new URL(s, site.origin);
  } catch {
    return null;
  }
  if (url.origin !== site.origin || !url.pathname.startsWith("/perl/arrmore/")) return null;
  const id = url.searchParams.get("ArrNr");
  return id !== null && /^\d+$/.test(id) ? id : null;
}
