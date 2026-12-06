// Pure helpers for one event's own page: the event in its Relay data, its end, and the price line of its text.
import { withoutContacts } from "./contacts";

export type Price = { text: string; minDKK: number | null; maxDKK: number | null; free: boolean | null };

/** The first object anywhere in `v` that `match` accepts. */
export function findObject(v: unknown, match: (o: Record<string, unknown>) => boolean): Record<string, unknown> | undefined {
  if (!v || typeof v !== "object") return undefined;
  if (!Array.isArray(v) && match(v as Record<string, unknown>)) return v as Record<string, unknown>;
  for (const x of Object.values(v)) {
    const found = findObject(x, match);
    if (found) return found;
  }
  return undefined;
}

const CLOCK = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** The Copenhagen HH:MM of the end, when there is one and it is less than a day after the start: a longer event's end is no time of its day. */
export function endTimeOf(start: number | null, end: number | null): string | null {
  if (!start || !end || end <= start || end - start >= 86400) return null;
  return CLOCK.format(new Date(end * 1000));
}

/** A line that labels the price: "Entré: 140 kr.", "🎟 Pris - 100,-", "Tickets: gratis". */
const LABELLED = /^[^\p{L}\d]*(?:entré|entre|entrée|pris|priser|price|billet|billetter|ticket|tickets|admission|indgang)\s*[:–-]\s*(.+)$/iu;
/** "Gratis", "Fri entré", "Free entry": a short line that says it is free. */
const SAYS_FREE = /^[^\p{L}\d]*((?:fri entré|gratis|free(?: entry| entrance)?)(?!\p{L}).{0,40})$/iu;
/** "Gratis billetter", not "Gratis for medlemmer" or "Gratis, men 20 kr i garderobe". */
const FREE = /^(?:fri entré|gratis|free(?: entry| entrance)?)(?!\p{L})(?:(?!(?<!\p{L})(?:for|men|but|under)(?!\p{L}))\D)*$/iu;
const NUMBER = "(?:\\d{1,3}(?:\\.\\d{3})+|\\d+)(?:,\\d{2}|\\.\\d{2}(?!\\d))?";
/** "195-395 kr", "75 kr", "120,-", "DKK 100". */
const AMOUNT = new RegExp(`(?<![\\d.,-])(?:(?:dkk|kr\\.?)\\s*(${NUMBER})|(?:(${NUMBER})\\s*[-–]\\s*)?(${NUMBER})(?:\\s*(?:kr|kroner|dkk)(?!\\p{L})|\\s*,-))`, "giu");
/** What no amount may be read beside: numbers that are no amounts (ages aside), discounts, other labels. */
const AGE = /(?:under|over|fra)\s+\d{1,2}(?!\d)|\d{1,2}(?:\s*[-–]\s*\d{1,2})?(?:\s*år(?!\p{L})|\+)/giu;
const UNCLEAR = /\d|\+\s*$|(?<!\p{L})(?:rabat|medlem(?:mer)?|members?|studerende|students?|grupper?|ledsagere?)(?!\p{L})/iu;

const number = (s: string) => Number(s.replace(/\.(?=\d{3})/g, "").replace(",", "."));

/** The text's first price line, as KultuNaut's pages read theirs: null when there is none. Numbers only where every part of it is understood. */
export function priceOf(description: string | null): Price | null {
  let text = "";
  for (const line of (description ?? "").split("\n").map((l) => l.trim())) {
    const m = LABELLED.exec(line) ?? SAYS_FREE.exec(line);
    if (m) {
      text = withoutContacts(m[1]!).trim();
      break;
    }
  }
  if (!text) return null;
  if (FREE.test(text)) return { text, minDKK: 0, maxDKK: 0, free: true };
  const unknown = { text, minDKK: null, maxDKK: null, free: null };
  const amounts: number[] = [];
  let end = 0;
  for (const m of text.matchAll(AMOUNT)) {
    // an amount's label is what stands between it and the amount before
    const label = text.slice(end, m.index).replace(/^[\s.,;:/]+/, "");
    end = m.index + m[0].length;
    if (UNCLEAR.test(label.replace(AGE, ""))) return unknown;
    amounts.push(...[m[1], m[2], m[3]].filter((s) => s !== undefined).map(number));
  }
  // what follows the last amount may only be words, and none that make it another's price: "140 kr. (inkl. gebyr)", not "60 kr for medlemmer"
  if (!amounts.length || UNCLEAR.test(text.slice(end).replace(AGE, ""))) return unknown;
  const max = Math.max(...amounts);
  return { text, minDKK: Math.min(...amounts), maxDKK: max, free: max === 0 };
}

/** The event's whole text, with e-mail addresses and phone numbers replaced; null when it has none. */
export const descriptionOf = (text: string | null | undefined): string | null => {
  const t = withoutContacts(text ?? "").trim();
  return t || null;
};

/** The event's number from its link (`/events/123/`, a recurring one's `/events/123/456/`: the last) or the number itself. */
export function eventIdOf(s: string): string | null {
  const t = s.trim();
  if (/^\d+$/.test(t)) return t;
  const m = /^(?:https?:\/\/)?(?:www\.|m\.)?facebook\.com\/events\/(\d+)(?:\/(\d+))?\/?(?:[?#].*)?$/i.exec(t);
  return m ? (m[2] ?? m[1]!) : null;
}
