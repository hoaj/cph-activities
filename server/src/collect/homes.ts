/**
 * The organiser's own page (`home`, «Læs mere»), read again before the event's day: does it say the event is cancelled?
 * A source may list an event as going ahead after its organiser has cancelled it (hoaj/cph-activities#154). A page about
 * the event whose own text has a cancel word is put to the analysis' model, which says whether this showing is cancelled
 * and quotes the page. Only a plain yes, in words the page has, counts: a wrongly dropped event is worse than a
 * cancelled one shown.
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
  /^(?:(?:relaterede|lignende|andre|flere|mere|kommende|related|similar|other|more|upcoming)\s+(?:events?|arrangementer|begivenheder|koncerter|forestillinger|aktiviteter|oplevelser)|se også|du vil (?:måske )?også|you (?:may|might) also)(?!\p{L})/iu;
/**
 * The page's own text: not links (other events' cards, menus) or footers, nor what follows «Relaterede events». What is
 * no link stays: DR's other start of the day, marked «Aflyst», is one. So does a link with a date or a time: another
 * date's card, which tells the model that the page has several.
 */
function ownText(page: string): string[] {
  const own = page.replace(/<(nav|footer)\b[^>]*>[\s\S]*?<\/\1\s*>|<a\b[^>]*\shref\b[^>]*>[\s\S]*?<\/a\s*>/gi, (m, tag) => (!tag && named(plain(m)) ? m : "\n"));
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
export const HOME_PROMPT_VERSION = 2;

/** The same question to the same model under the same prompt has one key: a page read again is asked only when what is sent changes. */
export const homeKey = (input: string, model: string): string => createHash("sha256").update(`home ${HOME_PROMPT_VERSION} ${model}\n${input}`).digest("hex");

export const HOME_PROMPT = `You read an event organiser's web page and tell whether it says that one showing of the event is cancelled. You get the showing (event title, date, start, place) and the page's text around the words that may say so, "…" where lines are left out. Answer with one JSON object, nothing else:
{"cancelled": "yes"|"no"|"unsure", "quote": string}

"yes" only when the page clearly says that THIS showing is cancelled: this event, on this date, and at this start when the page gives several starts. When the showing has several starts, "yes" only when the page says all of them are cancelled.
"no" when the page does not say this showing is cancelled, or what it says is cancelled is something else:
- another date or another start of the event (a series, a tour, several showings a day);
- a part of the programme: a workshop, a support act, a guest, a soloist who is replaced, while the event goes ahead;
- the event in another city or at another venue;
- terms or conditions: refunds or tickets "if the event is cancelled", "unless the event is cancelled";
- a reservation or a warning: "we reserve the right to cancel" ("vi tager forbehold for aflysninger"), "watch our Facebook page for any cancellations";
- the past: "after being cancelled twice, the concert is back";
- a denial: "the rumour that the concert is cancelled is wrong";
- postponed or moved ("udsat", "flyttet", "postponed", "rescheduled"), unless the page also says this showing is cancelled.
When the page gives several dates or starts, or a series ("every Tuesday", "hver tirsdag"), or no date, words such as "tonight", "today", "i aften", "this concert", "denne koncert" or a weekday alone ("onsdagens koncert") do not tell which one is cancelled: not "yes".
"unsure" when it may be this showing, but the page does not make it plain.
quote: for "yes", the page's own words that say this showing is cancelled, copied exactly from the page text, at most 3 lines in a row; otherwise "". Unless the page names this showing's date and no other date, weekday or time, the quote must be ONE line of the page text that itself says it is cancelled and names this showing's date, and, when the day has several starts, this showing's start (each of them, when the showing has several), such as "Koncerten søndag 13. december kl. 19.00 er aflyst." A status ("Aflyst") on one line and a date on another is not enough: it may be the showing above's or below's. A "yes" whose quote does not is not counted.
Danish: "aflyst", "aflyses", "aflysning" mean cancelled; "udsat" means postponed; "afholdt" means held.`;

export type HomeAnswer = { cancelled: "yes" | "no" | "unsure"; quote: string };

/** The model's answer, or null when it is not the shape asked for. */
export function parseHomeAnswer(text: string): HomeAnswer | null {
  try {
    const v = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    return v && ["yes", "no", "unsure"].includes(v.cancelled) && typeof v.quote === "string" ? { cancelled: v.cancelled, quote: v.quote } : null;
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
      model: llm.model, temperature: 0, max_tokens: 300, response_format: { type: "json_object" },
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
type When = { date?: string; time?: string };
/**
 * The dates ("12-06") and times ("19:00") a text names: "6. december", "13th of December", "Dec. 13", "2026-12-06",
 * "06-12-2026", "06.12.2026", "06/12", "20-12", "kl. 19", "klokken 19", "19.30", "7:30 p.m."; "18.12" may be read as either,
 * "19.30" only as a time. A day with no month ("d. 13.", "den 13.", "the 13th", the 13 of "13. og 20. december") is "--13".
 */
function whens(s: string): When[] {
  const day = (d: string, m: number) => (m >= 1 && m <= 12 && +d >= 1 && +d <= 31 ? `${pad(m)}-${pad(d)}` : undefined);
  const at = (h: string | number, m = "0") => (+h <= 24 && +m <= 59 ? `${pad(h)}:${pad(m)}` : undefined);
  const month = (name: string) => 1 + MONTHS.findIndex((m) => name.toLowerCase().startsWith(m));
  const all = (re: RegExp) => [...s.matchAll(re)].map((m) => m.slice(1) as string[]);
  const found: When[] = [
    ...all(/\d{4}-(\d\d)-(\d\d)/g).map(([m, d]) => ({ date: day(d!, +m!) })),
    ...all(/(?<![\d.:/-])(\d{1,2})([./-])(\d{1,2})\2\d{4}/g).map(([d, , m]) => ({ date: day(d!, +m!) })),
    ...all(new RegExp(`(?<!\\d)(\\d{1,2})(?:\\.|st|nd|rd|th)?\\s*(?:of\\s+)?(${MONTH})`, "giu")).map(([d, m]) => ({ date: day(d!, month(m!)) })),
    ...all(new RegExp(`(${MONTH})\\s+(\\d{1,2})(?!\\d|[.:]\\d)`, "giu")).map(([m, d]) => ({ date: day(d!, month(m!)) })),
    ...all(/(?<![\d.:/])(\d{1,2})[./:](\d{1,2})(?!\d|[./]\d|\s*[ap]\.?m(?!\p{L}))/giu).map(([a, b]) => ({ date: day(a!, +b!), time: at(a!, b!) })),
    ...all(/(?<![\d.:])(\d{1,2})(?:[.:](\d\d))?\s*([ap])\.?m\.?(?!\p{L})/giu).map(([h, m, p]) => ({ time: at((+h! % 12) + (/p/i.test(p!) ? 12 : 0), m) })),
    ...all(/(?<!\p{L})(?:kl\.?|klokken)\s*(\d{1,2})(?![\d.:])/giu).map(([h]) => ({ time: at(h!) })),
    ...all(/(?<!(?:kl\.?|klokken)\s*)(?<![\d.:/-])(\d{1,2})-(\d{1,2})(?![\d-])/giu).map(([d, m]) => ({ date: day(d!, +m!) })),
    ...all(/(?<!\p{L})(?:d\.|den)\s*(\d{1,2})\.(?!\d)|(?<![\d\p{L}])(\d{1,2})(?:st|nd|rd|th)(?!\p{L})|(?<![\d.:/-])(\d{1,2})\.\s*(?:og|and|&|,|-|–)\s*(?=\d{1,2}\.)/giu)
      .map((ds) => ds.find(Boolean)!).map((d) => ({ date: +d >= 1 && +d <= 31 ? `--${pad(d)}` : undefined })),
  ];
  return found.filter((w) => w.date || w.time);
}

/** «i aften», «tonight»: a day only the reader knows; «onsdagens», «on Saturday»: a weekday with no date after it. */
const RELATIVE = new RegExp(
  `(?<!\\p{L})(?:(?:i (?:aften|dag|morgen|nat)|tonight|today|tomorrow|this (?:evening|afternoon))(?!\\p{L})|(?:(?:man|tirs|ons|tors|fre|lør|søn)dag|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\\p{L}*(?!\\p{L})(?!,?\\s*(?:d\\.|den|the)?\\s*(?:\\d|${MONTH})))`,
  "iu",
);

const DAYS = ["søn", "man", "tir", "ons", "tor", "fre", "lør", "sun", "mon", "tue", "wed", "thu", "fri", "sat"];
/** «fredag», «Fre.», «Friday»: the day of the week, "w5" (0 is Sunday); «hver tirsdag», «tirsdage», «Tuesdays»: a series, "w*". */
const weekdays = (s: string): When[] =>
  [...s.matchAll(/(?<!\p{L})(hver\s+|every\s+)?(?:(?:søn|man|tirs?|ons|tors?|fre|lør)(?:dag(?:(e(?:ne)?)|ens?)?(?!\p{L})|\.)|(?:sun|mon|tues|wednes|thurs|fri|satur)day(s)?(?!\p{L}))/giu)].map(
    ([m, every, plural, plurals]) => ({ date: every || plural || plurals ? "w*" : `w${DAYS.findIndex((d) => m.toLowerCase().startsWith(d)) % 7}` }),
  );

/**
 * Whether a yes's quote is of the row's showing. It names no date, weekday or time but the showing's (its start or end):
 * «Koncerten den 13. december er aflyst» of the 20th, or «kl. 19.00 er aflyst» of the 14:00, are of another. Unless the
 * text sent names the showing's date and no other date, weekday or series («hver tirsdag»), and no time but the showing's
 * (any time not on a line of another date: a card's start may be lines from its date, a workshop's time is not told
 * from one), and the row has one start, the quote is one line, which names the showing's date and, but for another date
 * alone, each of the row's starts, no other date or time, and no «i aften» or bare weekday: a status on one line is not
 * known to be the date's on the next (#154's «Aflyst» above the 19:00). A row with no start takes the day's start, when
 * the page names one; none, when it names several.
 */
function ofShowing(quote: string, text: string, row: Row): boolean {
  const shows = showings(row);
  const days = [row.date, ...shows.flatMap((s) => (s.start ? [s.start.slice(0, 10)] : []))];
  const dates = days.flatMap((d) => [d.slice(5), `--${d.slice(8)}`, `w${new Date(`${d}T12:00:00Z`).getUTCDay()}`]);
  const starts = startsOf(row);
  const at = (s: string) => [...whens(s), ...weekdays(s)];
  const ownDate = (w: When) => !!w.date && dates.includes(w.date);
  const calendar = (w: When) => ownDate(w) && /^\d/.test(w.date!);
  const lines = text.split("\n");
  const perLine = lines.map(at);
  const dayTimes = [...new Set(perLine.flatMap((ws) => (ws.some((w) => w.date) && !ws.some(ownDate) ? [] : ws.flatMap((w) => (w.time && !w.date ? [w.time] : [])))))];
  if (!starts.length && dayTimes.length > 1) return false;
  const times = starts.length ? [...starts, ...shows.flatMap((s) => (s.end ? [s.end.slice(11)] : []))] : dayTimes;
  const own = (w: When) => ownDate(w) || (!!w.time && times.includes(w.time));
  const said = at(quote);
  if (!said.every(own)) return false;
  const otherDate = perLine.flat().some((w) => w.date && !ownDate(w));
  const otherStart = dayTimes.some((t) => !times.includes(t)) || starts.length > 1;
  if (!otherDate && !otherStart && perLine.flat().some(calendar)) return true;
  const line = lines.some((l) => squash(l).includes(squash(quote)) && at(l).every(own));
  return line && said.some(calendar) && !RELATIVE.test(quote) && (!otherStart || starts.every((t) => said.some((w) => w.time === t)));
}

/** The quote is in the text sent, whitespace aside, in 3 lines in a row at most. */
const quoted = (quote: string, text: string): boolean => text.split("\n").some((_, i, all) => squash(all.slice(i, i + 3).join(" ")).includes(squash(quote)));

/** Cancelled only on a yes whose quote is the page's own words, with a cancel word in them, and of the row's showing. Pure. */
export const quotedYes = (answer: HomeAnswer, text: string, row: Row): boolean =>
  answer.cancelled === "yes" && CANCEL.test(answer.quote) && quoted(answer.quote, text) && ofShowing(answer.quote, text, row);
