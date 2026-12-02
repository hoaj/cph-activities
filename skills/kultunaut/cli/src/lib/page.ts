// Reads what an event's own page adds: its price line, point and text.
import site from "../site";
import { withoutContacts } from "./contacts";

export type Price = { text: string; minDKK: number | null; maxDKK: number | null; free: boolean | null };

/** The page's price line: labelled, or a short one that says it is free. */
const LABELLED = /^Entré(?::\s*(.*))?$/;
const SAYS_FREE = /^(?:fri entré|gratis|free(?: entry)?)(?!\p{L}).{0,40}$/iu;
/** "Gratis billetter", not "Gratis for medlemmer" or "Gratis, men 20 kr i garderobe". */
const FREE = /^(?:fri entré|gratis|free(?: entry)?)(?!\p{L})(?:(?!(?<!\p{L})(?:for|men|under)(?!\p{L}))\D)*$/iu;
const NUMBER = "(?:\\d{1,3}(?:\\.\\d{3})+|\\d+)(?:,\\d{2}|\\.\\d{2}(?!\\d))?";
/** "195-395 kr", "75 kr", "120,-". */
const AMOUNT = new RegExp(`(?<![\\d.,-])(?:(${NUMBER})\\s*[-–]\\s*)?(${NUMBER})(?:\\s*(?:kr|kroner|dkk)(?!\\p{L})|\\s*,-)`, "giu");
/** Theatres list a group's and a companion's prices, and surcharges, beside the ticket prices. */
const NO_TICKET = /^(?:gruppe|ledsager|prisforhøjelse)(?!\p{L})/iu;
/** What no amount may be read beside: numbers that are no amounts (ages aside), fees, discounts, other labels of the kind above. */
const AGE = /(?:under|over|fra)\s+\d{1,2}(?!\d)|\d{1,2}(?:\s*[-–]\s*\d{1,2})?(?:\s*år(?!\p{L})|\+)/giu;
const UNCLEAR = /\d|\+\s*$|(?<!\p{L})(?:rabat|gebyr|inkl|ekskl|men|grupper?|ledsagere?|prisforhøjelse)(?!\p{L})/iu;

const number = (s: string) => Number(s.replace(/\.(?=\d{3})/g, "").replace(",", "."));
const isPrice = (line: string) => LABELLED.test(line) || SAYS_FREE.test(line);
const priceLine = (paragraphs: string[]) => paragraphs.findLast(isPrice);

/** Null when the page has no price line, or an empty one. Numbers only where every part of it is understood. */
export function parsePrice(paragraphs: string[]): Price | null {
  const line = priceLine(paragraphs);
  const text = withoutContacts((line && (LABELLED.exec(line) ? LABELLED.exec(line)![1] : line)) ?? "").trim();
  if (!text) return null;
  if (FREE.test(text)) return { text, minDKK: 0, maxDKK: 0, free: true };
  const unknown = { text, minDKK: null, maxDKK: null, free: null };
  const amounts: number[] = [];
  let end = 0;
  for (const m of text.matchAll(AMOUNT)) {
    // an amount's label is what stands between it and the amount before
    const label = text.slice(end, m.index).replace(/^[\s.,;:/]+/, "");
    end = m.index + m[0].length;
    const plain = label.replace(AGE, "");
    if (NO_TICKET.test(plain)) continue;
    if (UNCLEAR.test(plain)) return unknown;
    amounts.push(...[m[1], m[2]].filter((s) => s !== undefined).map(number));
  }
  // what follows the last amount may only be words: "205 kr + evt. gebyr"
  if (!amounts.length || /\d/.test(text.slice(end).replace(AGE, ""))) return unknown;
  const max = Math.max(...amounts);
  return { text, minDKK: Math.min(...amounts), maxDKK: max, free: max === 0 };
}

/** The event's whole text without the price line and the other dates (`group`, the last lines of `lines`); e-mail addresses and phone numbers removed. */
export function pageText(lines: string[], group: string[], paragraphs: string[]): string | null {
  const own = group.length && lines.slice(-group.length).join("\n") === group.join("\n") ? lines.slice(0, -group.length) : [...lines];
  const price = own.lastIndexOf(priceLine(paragraphs) ?? "");
  if (price >= 0) own.splice(price, 1);
  return withoutContacts(own.join("\n")) || null;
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

/** A link to the organiser's own page: a web address on another site than `site`'s; else null. */
export function homeOf(href: string | null | undefined, site: string): string | null {
  const u = href ? URL.parse(href.trim()) : null;
  return u && /^https?:$/.test(u.protocol) && u.hostname.replace(/^www\./, "") !== new URL(site).hostname.replace(/^www\./, "") ? u.href : null;
}
