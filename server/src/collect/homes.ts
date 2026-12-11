/**
 * The organiser's own page (`home`, «Læs mere»), read again before the event's day: does it say the event is cancelled?
 * A source may list an event as going ahead after its organiser has cancelled it (hoaj/cph-activities#154). A page about
 * the event whose own text has a cancel word is put to the analysis' model, which quotes what the page says is cancelled
 * and what that is of; the code decides (quotedYes). Only the page's own words of this showing count: a wrongly dropped
 * event is worse than a cancelled one shown.
 */
import { createHash } from "node:crypto";
import type { LlmConfig } from "../analyse";
import { addDays } from "../clock";
import type { Row } from "../events";
import { inScope } from "../events/scope";
import { showings } from "../events/showings";
import { norm, plainTitle } from "../events/text";
import { USER_AGENT } from "../places/geocode";
import { decode } from "./normalise";
import { today } from "./schedule";

const HOUR = 3600_000;
const TIMEOUT_MS = 20_000;
/** So much of a page is read: what says it is cancelled is near its top. */
const PAGE_MAX = 2_000_000;
/** Redirects followed, each to a page that may be read. */
const HOPS = 5;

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

/**
 * The page, its first 2 MB, or null when it is no web page or redirects to one that is not read: each redirect is
 * checked as the first address is. Throws when it cannot be read.
 */
export async function readHome(url: string, f: typeof fetch = fetch): Promise<string | null> {
  let res: Response;
  for (let hop = 0; ; hop++) {
    res = await f(url, { headers: { "user-agent": USER_AGENT, accept: "text/html" }, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const to = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!to) break;
    await res.body?.cancel();
    url = URL.canParse(to, url) ? new URL(to, url).href : "";
    if (hop >= HOPS || !readable(url)) return null;
  }
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (!/html/i.test(type)) return (await res.body?.cancel(), null);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body?.getReader();
  while (reader && size < PAGE_MAX) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader?.cancel();
  const bytes = Buffer.concat(chunks).subarray(0, PAGE_MAX);
  try {
    return new TextDecoder(/charset=["']?([\w-]+)/i.exec(type)?.[1] ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

const plain = (html: string): string => decode(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const squash = (s: string): string => s.replace(/\s+/g, " ").trim();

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

const MONTH = "(?:jan|feb|mar|apr|ma[jy]|jun|jul|aug|sep|o[ck]t|nov|dec)\\p{L}*\\.?";
const MONTHS = ["jan", "feb", "mar", "apr", "ma", "jun", "jul", "aug", "sep", "o", "nov", "dec"];
/** Whether a text names a date or a time (whens, below). */
const named = (s: string): boolean => whens(s).length > 0;

/** "aflyst", "aflyses", "aflysning", "annulleret", "cancelled", "canceled", "cancellation". */
const CANCEL = /(?<!\p{L})(?:aflys|annuller|cancell?ed|cancellation)/iu;

/** One sentence per line: a block, or a sentence in it. Inline tags (a bold word in a sentence) are spaces. */
const lines = (html: string): string[] =>
  decode(html.replace(/<\/?(?:a|abbr|b|em|i|mark|small|span|strong|sub|sup|time|u)\b[^>]*>/gi, " ").replace(/<[^>]*>/g, "\n"))
    .split(/\n|(?<=[.!?])\s+(?=\p{Lu})/u)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s && s.length <= 300);

/** Where the page goes on to other events: «Relaterede events», «Se også», «You may also like». */
const OTHERS =
  /^(?:(?:relaterede|lignende|andre|flere|mere|kommende|related|similar|other|more|upcoming)\s+(?:events?|arrangementer|begivenheder|koncerter|forestillinger|aktiviteter|oplevelser)|se også|oplev også|det sker også|anbefalet til dig|anbefalinger|du vil (?:måske )?også|you (?:may|might) also)(?!\p{L})/iu;
/**
 * The page's own text: not links (other events' cards, menus) or footers, nor what follows «Relaterede events». What is
 * no link stays. So does a link with a date or a time, another date's card, which tells the model that the page has
 * several: on one line, so its status is read with its date (DR's other start of the day, «Aflyst» above its date).
 */
function ownText(page: string): string[] {
  const own = page.replace(/<(nav|footer)\b[^>]*>[\s\S]*?<\/\1\s*>|<a\b[^>]*>[\s\S]*?<\/a\s*>/gi, (m, tag) =>
    !tag && named(plain(m)) ? `\n${plain(m)}\n` : tag || /^<a\b[^>]*\shref\b/i.test(m) ? "\n" : m,
  );
  const text = lines(own);
  const end = text.findIndex((s) => OTHERS.test(s));
  return end < 0 ? text : text.slice(0, end);
}

/** What is kept of a page: its headings and its own text. */
export interface HomePage {
  heads: string[];
  text: string[];
}

/** What is kept of a page, or null when nothing of its own has a cancel word: then it says no event is cancelled. Pure. */
export function homePage(html: string): HomePage | null {
  const page = html.replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->/gi, " ");
  const [heads, text] = [headings(page), ownText(page)];
  return [...heads, ...text].some((s) => CANCEL.test(s)) ? { heads, text } : null;
}

/** So many lines on each side of one with a cancel word (what is cancelled), and of a date or a time (its status). */
const NEAR = 3;
const NEAR_WHEN = 1;
const TEXT_MAX = 6000;

/** The starts of the row's showings, as toEvents makes them: a brugbyen row has only the first of the day's times its page lists. */
const startsOf = (row: Row): string[] => [...new Set(showings(row).flatMap((s) => (s.start ? [s.start.slice(11)] : [])))];

/**
 * What the model is asked of a row, and the page's text in it; null when the page is not about the row's event: its
 * title or main heading is not the event's title, or its beginning. Pure.
 */
export function homeQuestion(page: HomePage, row: Row): { input: string; text: string } | null {
  if (!page.heads.some((h) => about(h, row.title))) return null;
  const around = (i: number, n: number) => Array.from({ length: 2 * n + 1 }, (_, j) => i - n + j);
  const keep = new Set(page.text.flatMap((s, i) => (CANCEL.test(s) ? around(i, NEAR) : named(s) ? around(i, NEAR_WHEN) : [])));
  const near = page.text.map((s, i) => (keep.has(i) ? s : "…")).filter((s, i, all) => s !== "…" || all[i - 1] !== "…").join("\n");
  const text = near.length > TEXT_MAX ? near.slice(0, TEXT_MAX) + "…" : near;
  const starts = startsOf(row);
  const day = new Date(`${row.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const input = [
    `Event: ${row.title}`,
    `Date: ${row.date} (${day})`,
    starts.length && `Start: ${starts.join(", ")}`,
    starts.length === 1 && row.endTime && `End: ${row.endTime}`,
    (row.venue || row.address) && `Place: ${[row.venue, row.address].filter(Boolean).join(", ")}`,
    `Page text:\n${text}`,
  ].filter(Boolean).join("\n");
  return { input, text };
}

/** Raised when the prompt or what is sent changes, so every page is asked again. */
export const HOME_PROMPT_VERSION = 6;

/** The same question to the same model under the same prompt has one key: a page read again is asked only when what is sent changes. */
export const homeKey = (input: string, model: string): string => createHash("sha256").update(`home ${HOME_PROMPT_VERSION} ${model}\n${input}`).digest("hex");

export const HOME_PROMPT = `You read an event organiser's web page and report what it says is cancelled. You get one showing (event title, date, start, place) and the page's text around the words that may say so, "…" where lines are left out. You do not decide; you only report. Answer with one JSON object, nothing else:
{"showings": [string], "quote": string, "about": string}

showings: every date and start the page lists for this event, as "YYYY-MM-DD HH:MM" (or "YYYY-MM-DD" with no start), the year taken from the showing when the page leaves it out. [] when it lists none.
quote: the page's exact words, copied character for character, that say something is cancelled ("aflyst", "aflyses", "cancelled"), at most 3 lines in a row; "" when nothing is said to be cancelled.
about: what the quote says is cancelled, one of:
- "event": the event as such, with no date, time or day in the quote ("Eventet er aflyst", "Koncerten er desværre aflyst");
- "date": a showing the quote names by its date or start ("Koncerten 13. december er aflyst", "Aflyst 06. december 2026 KL. 19.00");
- "relative": a day the quote names only by a relative word or a weekday ("i dag", "i aften", "i morgen", "today", "tomorrow", "på lørdag", "onsdagens koncert", "næste weekend", "første gang");
- "part": a part of the programme (a workshop, a support act, a guest, a soloist) while the event goes ahead;
- "condition": terms or a condition ("if the event is cancelled", "medmindre", "i tilfælde af", "vi tager forbehold for aflysninger");
- "past": the past, a denial or a correction ("after being cancelled twice", "is not cancelled after all");
- "other": another event, venue or city than this one;
- "none": nothing is said to be cancelled.
Danish: "aflyst", "aflyses", "aflysning" mean cancelled; "udsat" means postponed (not cancelled); "afholdt" means held.`;

export const ABOUTS = ["event", "date", "relative", "part", "condition", "past", "other", "none"] as const;
export type HomeAnswer = { showings: string[]; quote: string; about: (typeof ABOUTS)[number] };

/** The model's answer, or null when it is not the shape asked for. Pure. */
export function parseHomeAnswer(text: string): HomeAnswer | null {
  try {
    const v = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    return v && ABOUTS.includes(v.about) && typeof v.quote === "string" && Array.isArray(v.showings) && v.showings.every((x: unknown) => typeof x === "string")
      ? { showings: v.showings, quote: v.quote, about: v.about }
      : null;
  } catch {
    return null;
  }
}

/** One question to the analysis' endpoint (src/analyse). Throws when it cannot be asked or answers no shape. */
export async function askHome(llm: LlmConfig, input: string, f: typeof fetch = fetch): Promise<HomeAnswer & { tokens: number }> {
  const res = await f(`${llm.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${llm.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: llm.model, temperature: 0, max_tokens: 500, response_format: { type: "json_object" },
      messages: [{ role: "system", content: HOME_PROMPT }, { role: "user", content: input }],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`LLM answered ${res.status}`);
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { total_tokens?: number } };
  const answer = parseHomeAnswer(body.choices?.[0]?.message?.content ?? "");
  if (!answer) throw new Error("LLM answered no verdict");
  return { ...answer, tokens: body.usage?.total_tokens ?? 0 };
}

const pad = (n: string | number): string => String(+n).padStart(2, "0");
/**
 * The dates ("12-06") and times ("19:00") a text names, each with what it may be read as, in the plain formats: "6. december",
 * "13th of December", "Dec. 13", "2026-12-06", "06-12-2026", "06.12.2026", "06.12.26", "6/12", "kl. 19", "19.30", "19:00";
 * "18.12" may be either.
 */
function whens(s: string): string[][] {
  const day = (d: string, m: string | number) => (+m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 ? `${pad(m)}-${pad(d)}` : "");
  const at = (h: string, m = "0") => (+h <= 24 && +m <= 59 ? `${pad(h)}:${pad(m)}` : "");
  const month = (name: string) => 1 + MONTHS.findIndex((m) => name.toLowerCase().startsWith(m));
  const all = (re: RegExp, read: (...m: string[]) => string[]) => [...s.matchAll(re)].map((m) => read(...(m.slice(1) as string[])).filter(Boolean));
  return [
    ...all(/\d{4}-(\d\d)-(\d\d)/g, (m, d) => [day(d, m)]),
    ...all(/(?<![\d.:/-])(\d{1,2})([./-])(\d{1,2})\2(?:\d{4}|\d\d)(?!\d)/g, (d, _, m) => [day(d, m)]),
    ...all(/(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/g, (d, m) => [day(d, m)]),
    ...all(new RegExp(`(?<!\\d)(\\d{1,2})(?:\\.|st|nd|rd|th)?\\s*(?:of\\s+)?(${MONTH})`, "giu"), (d, m) => [day(d, month(m))]),
    ...all(new RegExp(`(${MONTH})\\s+(\\d{1,2})(?!\\d|[.:]\\d)`, "giu"), (m, d) => [day(d, month(m))]),
    ...all(/(?<![\d.:/])(\d{1,2})([.:])(\d\d)(?!\d|[./]\d)/g, (h, sep, m) => [at(h, m), sep === "." ? day(h, m) : ""]),
    ...all(/(?<!\p{L})kl\.?\s*(\d{1,2})(?![\d.:])/giu, (h) => [at(h)]),
  ].filter((w) => w.length > 0);
}

/**
 * The quote names no date or time but the showing's: its date, its starts and its end. «Koncerten den 13. december er
 * aflyst» is not of the 20th, nor «kl. 19.00 er aflyst» of the 14:00. Which showing a quote with none is of is the model's.
 */
function ofShowing(quote: string, row: Row): boolean {
  const own = [row.date.slice(5), ...showings(row).flatMap((s) => [s.start?.slice(5, 10), s.start?.slice(11), s.end?.slice(11)])];
  return whens(quote).every((w) => w.some((x) => own.includes(x)));
}

/** The quote is in the text sent, whitespace aside, in 3 lines in a row at most. */
const quoted = (quote: string, text: string): boolean => text.split("\n").some((_, i, all) => squash(all.slice(i, i + 3).join(" ")).includes(squash(quote)));

/** The page names a date, or the model a showing, other than the row's own date and starts: the page is of several showings. */
function others(answer: HomeAnswer, text: string, row: Row): boolean {
  const own = [row.date.slice(5), ...showings(row).flatMap((s) => [s.start?.slice(5, 10), s.start?.slice(11), s.end?.slice(11)])];
  const dates = whens(text).filter((w) => w.some((x) => /^\d\d-\d\d$/.test(x)) && !w.some((x) => own.includes(x)));
  const listed = answer.showings.filter((s) => s.slice(0, 10) !== row.date || (s.length > 10 && !own.includes(s.slice(11, 16))));
  // a time on a line of the row's date that is not its own: «06. december 2026 KL. 19.00» on the page of a 14:00
  const times = text.split("\n").filter((l) => whens(l).some((w) => w.includes(row.date.slice(5)))).flatMap((l) => whens(l))
    .filter((w) => w.some((x) => /^\d\d:\d\d$/.test(x)) && !w.some((x) => own.includes(x)));
  return dates.length > 0 || listed.length > 0 || times.length > 0;
}

/**
 * Cancelled when the quote is the page's own words with a cancel word in them, and either names this showing's date (and
 * no other date or time), or is of the event as such on a page of no other showing. The model only reports; this decides. Pure.
 */
export function quotedYes(answer: HomeAnswer, text: string, row: Row): boolean {
  const { quote, about } = answer;
  if (!CANCEL.test(quote) || !quoted(quote, text) || !ofShowing(quote, row)) return false;
  const named = whens(quote);
  if (about === "event") return named.length === 0 && quote.trim().split(/\s+/).length > 1 && startsOf(row).length <= 1 && !others(answer, text, row);
  if (about !== "date" || !named.some((w) => w.includes(row.date.slice(5)))) return false;
  // of a day of several starts, the quote names each of the row's: «Aflyst 06.12 kl. 19.00» is not of a row of 14:00 and 19:00
  const starts = startsOf(row);
  const day = answer.showings.filter((s) => s.slice(0, 10) === row.date && s.length > 10).map((s) => s.slice(11, 16));
  const several = starts.length > 1 || day.some((t) => !starts.includes(t));
  return !several || (starts.length > 0 && starts.every((t) => named.some((w) => w.includes(t))));
}
