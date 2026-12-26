// Pure helpers for Forelsket i en fart's shop: an event is a product whose title starts with its day
// («9. januar 2027: Speeddating 30-40 år») and whose text has its programme («18:50. Dørene åbner.»).
// The place is only on the product's page, which the shop refuses to plain fetch, so it is not read.
import type { CityId } from "../../../../cities";

export const ORIGIN = "https://forelsketienfart.dk";
/** The shop's collection of each city's events. It has Aarhus too (speeddating-aarhus), no other city. */
export const COLLECTIONS: Partial<Record<CityId, string>> = { kbh: "events-kobenhavn" };

export type Offer = { title: string; price: number; in_stock: boolean };
export type Product = { product_id: string; title: string; description: string | null; offers: Offer[] };

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const DAY_MS = 86_400_000;

/**
 * The day a title starts with, as YYYY-MM-DD, and its name after the colon. The title's year counts
 * unless that day is more than a month past: the shop wrote «27. marts 2026» of a 2027 event, so such a
 * day is the next one with that day and month. Null without such a start.
 */
export function titleParts(title: string, today: string): { date: string; name: string } | null {
  const m = /^\s*(\d{1,2})\.\s*(\p{L}+)\s+(\d{4})\s*:\s*(.+)$/u.exec(title);
  const month = m ? MONTHS.indexOf(m[2]!.toLowerCase()) + 1 : 0;
  if (!m || month === 0) return null;
  const earliest = new Date(Date.parse(`${today}T12:00:00Z`) - 31 * DAY_MS).toISOString().slice(0, 10);
  const year = Number(earliest.slice(0, 4));
  for (const y of [Number(m[3]), year, year + 1]) {
    const date = `${y}-${String(month).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
    if (isRealDate(date) && date >= earliest) return { date, name: m[4]!.trim() };
  }
  return null;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/** The lines of a text in HTML: split at blocks and `<br>`, tags dropped, entities decoded, empty lines left out. */
export function linesOf(html: string | null): string[] {
  return (html ?? "")
    .replace(/\s+/g, " ")
    .replace(/<(?:br|\/?(?:p|div|h[1-6]|ul|ol|li))(?:\s[^>]*)?\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (m, dec, hex, name) => (name ? (ENTITIES[name.toLowerCase()] ?? m) : String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16))))
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

/** When the doors open, from the programme's line «18:50. Dørene åbner.»; else null. */
export function doorsOf(lines: string[]): string | null {
  for (const line of lines) {
    const m = /^(?:kl\.?\s*)?(\d{1,2})[:.](\d{2})\.?\s+dørene\s+åbner/iu.exec(line);
    if (m && Number(m[1]) < 24 && Number(m[2]) < 60) return `${m[1]!.padStart(2, "0")}:${m[2]}`;
  }
  return null;
}
