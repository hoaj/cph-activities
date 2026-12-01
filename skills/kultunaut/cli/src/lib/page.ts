// Reads what an event's own page adds: its price line, point and text.
import site from "../site";

export type Price = { text: string; minDKK: number | null; maxDKK: number | null; free: boolean | null };

/** The page's price line begins with the label alone; a sentence that begins with the word does not. */
const PRICE_LINE = /^Entré(?::\s*(.*))?$/;
const EMAIL = /[\p{L}\p{N}._+-]{1,64}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const NUMBER = "\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:,\\d{1,2})?";
/** "195-395 kr", "75 kr", "120,-". */
const AMOUNT = new RegExp(`(?:(${NUMBER})\\s*[-–]\\s*)?(${NUMBER})(?:\\s*(?:kr|dkk)(?!\\p{L})|\\s*,-)`, "giu");
/** Theatres list a group's and a companion's prices, and surcharges, beside the ticket prices. */
const NOT_ONE_VISITORS = /^(?:gruppe|ledsager|prisforhøjelse)(?!\p{L})/iu;
const FREE = /^(?:(?:fri entré|gratis(?: adgang| entré)?|free(?: entry)?)[\s.!]*)$/i;

const number = (s: string) => Number(s.replace(/\.(?=\d{3})/g, "").replace(",", "."));

/** The price in the last of the page's lines that is its price line; null when there is none or it is empty. */
export function parsePrice(lines: string[]): Price | null {
  const text = lines.map((l) => PRICE_LINE.exec(l)).filter((m) => m !== null).at(-1)?.[1]?.trim();
  if (!text) return null;
  if (FREE.test(text)) return { text, minDKK: 0, maxDKK: 0, free: true };
  // each amount's label is what stands between it and the amount before
  let end = 0;
  const amounts = [...text.matchAll(AMOUNT)].flatMap((m) => {
    const label = text.slice(end, m.index).replace(/^[\s.,;]+/, "");
    end = m.index + m[0].length;
    return NOT_ONE_VISITORS.test(label) ? [] : [m[1], m[2]].filter((s) => s !== undefined).map(number);
  });
  if (!amounts.length) return { text, minDKK: null, maxDKK: null, free: null };
  const max = Math.max(...amounts);
  return { text, minDKK: Math.min(...amounts), maxDKK: max, free: max === 0 };
}

/** The event's whole text without the price line and the other dates (`group`, the last lines of `lines`); e-mail addresses removed. */
export function pageText(lines: string[], group: string[]): string | null {
  const own = group.length && lines.slice(-group.length).join("\n") === group.join("\n") ? lines.slice(0, -group.length) : [...lines];
  const price = own.findLastIndex((l) => PRICE_LINE.test(l));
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
