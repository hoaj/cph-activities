/**
 * The organiser's own page (`home`, «Læs mere»), read again before the event's day: does it say the event is cancelled?
 * A source may list an event as going ahead after its organiser has cancelled it (hoaj/cph-activities#154). Only a page
 * about this one event, on this date, counts, and only a heading that says so or a plain statement: a wrongly dropped
 * event is worse than a cancelled one shown.
 */
import { addDays } from "../clock";
import type { Row } from "../events";
import { inScope } from "../events/scope";
import { norm, plainTitle, saysCancelled } from "../events/text";
import { USER_AGENT } from "../places/geocode";
import { decode } from "./normalise";
import { today } from "./schedule";

const HOUR = 3600_000;
const TIMEOUT_MS = 20_000;

/** A web page of a named host. Facebook is read only at its own pace (./facebook), and nothing on the server's own network. */
function readable(url: string | null | undefined): url is string {
  if (!url || !/^https?:\/\//i.test(url) || !URL.canParse(url)) return false;
  const host = new URL(url).hostname;
  return host.includes(".") && !/^[\d.]+$|^\[|(?:^|\.)(?:localhost|facebook\.com|fb\.me)$/i.test(host);
}
export const homeOf = (row: Row): string | null => [row.page?.home, row.extra.home].find(readable) ?? null;

/** Today's and tomorrow's pages are read again after 3 hours, the later days' after a day; the earliest first. */
export const homesDue = <R extends Row & { homeReadAt: string | null }>(rows: R[], now: number): R[] =>
  rows.filter((r) => inScope(r) && homeOf(r) && (!r.homeReadAt || Date.parse(r.homeReadAt) <= now - (r.date <= addDays(today(now), 1) ? 3 : 24) * HOUR));

/** The page, or null when it is no web page. Throws when it cannot be read. */
export async function readHome(url: string, f: typeof fetch = fetch): Promise<string | null> {
  const res = await f(url, { headers: { "user-agent": USER_AGENT, accept: "text/html" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (!/html/i.test(type)) return null;
  const bytes = await res.arrayBuffer();
  try {
    return new TextDecoder(/charset=["']?([\w-]+)/i.exec(type)?.[1] ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

const plain = (html: string): string => decode(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

/** The page's title, in its parts ("Trine Therkelsen | DR Koncerthuset"), and its main headings. */
const headings = (html: string): string[] =>
  [...html.matchAll(/<(title|h1)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)].flatMap((m) => (m[1]!.toLowerCase() === "title" ? plain(m[2]!).split(/\s+[|·–—-]\s+/) : [plain(m[2]!)]));

/**
 * The same title, or one is the other's beginning: "Trine Therkelsen" of "Trine Therkelsen: Juleminder". One word must be
 * all of it. Not a name inside the title: a venue's front page is not about «Loppemarked i Kulturhuset Islands Brygge».
 */
function about(heading: string, title: string): boolean {
  const [a, b] = [norm(plainTitle(heading)), norm(plainTitle(title))];
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return !!short && (short === long || (short.includes(" ") && long.startsWith(`${short} `)));
}

const MONTHS = ["jan", "feb", "mar", "apr", "ma[jy]", "jun", "jul", "aug", "sep", "o[ck]t", "nov", "dec"];
/** "6. december", "06.12", "Dec 6", "2026-12-06". */
function namesDate(text: string, date: string): boolean {
  const [, m, d] = date.split("-").map(Number) as [number, number, number];
  const mon = MONTHS[m - 1]!;
  return new RegExp(`(?<!\\d)0?${d}\\.?\\s*${mon}|${mon}\\p{L}*\\.?\\s+0?${d}(?!\\d)|(?<!\\d)0?${d}[./-]0?${m}(?!\\d)|${date}`, "iu").test(text);
}

/** "kl. 19.00", "KL. 14", "19:30"; not the end of "19:30-21:00". */
const TIME = /(?:kl\.?|klokken)\s*(\d{1,2})(?:[.:](\d\d))?(?!\d)|(?<![\d.:/–-]\s?)(\d{1,2}):(\d\d)(?!\d)/giu;
/** The starts the page gives the date: "06. december 2026 KL. 14.00" and "06. december 2026 KL. 19.00" are two showings of one day. */
const timesOn = (text: string[], date: string): Set<string> =>
  new Set(text.filter((s) => namesDate(s, date)).flatMap((s) => [...s.matchAll(TIME)].map((m) => `${(m[1] ?? m[3])!.padStart(2, "0")}:${m[2] ?? m[4] ?? "00"}`)));

/** "Eventet er aflyst", "Grundet sygdom er denne koncert desværre aflyst", "This event has been cancelled". */
const STATES = /(?<!\p{L})(?:(?:er|bliver|blevet)\s+(?:\p{L}+\s+){0,3}aflyst|(?:is|has been|have been)\s+(?:\p{L}+\s+){0,2}cancell?ed)(?!\p{L})/iu;
/**
 * Not when it may be of something else: a date, day or time (one of several, "i aften", "tonight"), a question, terms
 * ("hvis arrangementet aflyses", "unless the event is cancelled"), "ikke", or "Er koncerten aflyst, ...".
 */
const DOUBT = new RegExp(
  "\\d|\\?|^(?:er|bliver)\\s|(?<!\\p{L})(?:hvis|skulle|såfremt|når|ved|ikke|aldrig|if|unless|should|when|not|never|" +
    "i (?:dag|aften|morgen|nat|weekenden)|dagens|aftenens|nattens|morgendagens|weekendens|today|tonight|tomorrow|this (?:evening|afternoon|morning|weekend)|" +
    "januar|februar|marts|april|maj|juni|juli|august|september|oktober|november|december|january|february|march|may|june|july|october|" +
    "jan|feb|mar|apr|jun|jul|aug|sep|sept|okt|oct|nov|dec|(?:man|tirs|ons|tors|fre|lør|søn|mon|tues|wednes|thurs|fri|satur|sun)dag\\p{L}*|(?:mon|tues|wednes|thurs|fri|satur|sun)day\\p{L}*)(?!\\p{L})",
  "iu",
);

/** One sentence per line: a block, or a sentence in it. Inline tags (a bold word in a sentence) are spaces. */
const lines = (html: string): string[] =>
  decode(html.replace(/<\/?(?:a|abbr|b|em|i|mark|small|span|strong|sub|sup|time|u)\b[^>]*>/gi, " ").replace(/<[^>]*>/g, "\n"))
    .split(/\n|(?<=[.!?])\s+(?=\p{Lu})/u)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s && s.length <= 300);

/** Where the page goes on to other events: «Relaterede events», «Se også», «You may also like». */
const OTHERS =
  /^(?:(?:relaterede|lignende|andre|flere|mere|kommende|related|similar|other|more|upcoming)\s+(?:events?|arrangementer|begivenheder|koncerter|forestillinger|aktiviteter|oplevelser)|se også|du vil (?:måske )?også|you (?:may|might) also)(?!\p{L})/iu;
/** The page's own text: not links (other events' cards, menus) or footers, nor what follows «Relaterede events». */
function ownText(page: string): string[] {
  const text = lines(page.replace(/<(a|nav|footer)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "\n"));
  const end = text.findIndex((s) => OTHERS.test(s));
  return end < 0 ? text : text.slice(0, end);
}

/**
 * The page is about this event, names its date, and has a heading or a sentence of its own that says it is cancelled.
 * A sentence counts only when the page gives the date one start at most: of two showings that day it may be of either. Pure.
 */
export function homeSaysCancelled(html: string, title: string, date: string): boolean {
  const page = html.replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->/gi, " ");
  const heads = headings(page).filter((h) => about(h, title));
  if (!heads.length) return false;
  const text = lines(page);
  if (!namesDate(text.join("\n"), date)) return false;
  return heads.some(saysCancelled) || (timesOn(text, date).size <= 1 && ownText(page).some((s) => STATES.test(s) && !DOUBT.test(s)));
}
