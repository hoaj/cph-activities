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
/** A date or a time: "6. december", "Dec 6", "06.12", "2026-12-06", "kl. 19", "19:30". */
const WHEN = new RegExp(`(?<!\\d)\\d{1,2}\\.?\\s*${MONTH}|${MONTH}\\s+\\d{1,2}(?!\\d)|(?<!\\d)\\d{1,2}[./:]\\d{1,2}(?!\\d)|\\d{4}-\\d\\d-\\d\\d|(?<!\\p{L})kl\\.?\\s*\\d`, "iu");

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
  const own = page.replace(/<(nav|footer)\b[^>]*>[\s\S]*?<\/\1\s*>|<a\b[^>]*\shref\b[^>]*>[\s\S]*?<\/a\s*>/gi, (m, tag) => (!tag && WHEN.test(plain(m)) ? m : "\n"));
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
  const keep = new Set(page.text.flatMap((s, i) => (CANCEL.test(s) ? around(i, NEAR) : WHEN.test(s) ? around(i, NEAR_WHEN) : [])));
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
export const HOME_PROMPT_VERSION = 1;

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
When the page gives several dates or starts, words such as "tonight", "today", "i aften", "this concert" or "denne koncert" do not tell which one is cancelled: not "yes".
"unsure" when it may be this showing, but the page does not make it plain.
quote: for "yes", the page's own words that say this showing is cancelled, copied exactly from the page text, at most 3 lines in a row; otherwise "". When the page gives several dates, the quote must name this showing's date; when it gives several starts, this showing's start (each of them, when the showing has several), such as "Aflyst\\nKoncertsalen\\n06. december 2026 KL. 19.00". A "yes" whose quote does not is not counted.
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
/** The dates ("12-06") and times ("19:00", or "19" with no minutes) a text names; "18.12" may be read as either, "19.30" only as a time. */
function whens(s: string): When[] {
  const day = (d: string, m: number) => (m >= 1 && m <= 12 && +d >= 1 && +d <= 31 ? `${pad(m)}-${pad(d)}` : undefined);
  const at = (h: string, m?: string) => (+h <= 24 && (m === undefined || +m <= 59) ? pad(h) + (m === undefined ? "" : `:${pad(m)}`) : undefined);
  const month = (name: string) => 1 + MONTHS.findIndex((m) => name.toLowerCase().startsWith(m));
  const all = (re: RegExp) => [...s.matchAll(re)].map((m) => m.slice(1) as string[]);
  const found: When[] = [
    ...all(/\d{4}-(\d\d)-(\d\d)/g).map(([m, d]) => ({ date: day(d!, +m!) })),
    ...all(new RegExp(`(?<!\\d)(\\d{1,2})\\.?\\s*(${MONTH})`, "giu")).map(([d, m]) => ({ date: day(d!, month(m!)) })),
    ...all(new RegExp(`(${MONTH})\\s+(\\d{1,2})(?!\\d|[.:]\\d)`, "giu")).map(([m, d]) => ({ date: day(d!, month(m!)) })),
    ...all(/(?<![\d.:/])(\d{1,2})[./:](\d{1,2})(?!\d)/g).map(([a, b]) => ({ date: day(a!, +b!), time: at(a!, b!) })),
    ...all(/(?<!\p{L})kl\.?\s*(\d{1,2})(?![\d.:])/giu).map(([h]) => ({ time: at(h!) })),
  ];
  return found.filter((w) => w.date || w.time);
}

/**
 * Whether a yes's quote is of the row's showing. It names no date or time but the showing's (its start or end):
 * «Koncerten den 13. december er aflyst» of the 20th, or «kl. 19.00 er aflyst» of the 14:00, are of another. When the
 * text sent names another date, the quote names the showing's; when it names another start on a line with a date (DR's
 * «06. december 2026 KL. 19.00» of the 14:00; not opening hours or a workshop's time), or the row has several starts, the
 * quote names each of them. A row with no start has no time to compare.
 */
function ofShowing(quote: string, text: string, row: Row): boolean {
  const shows = showings(row);
  const dates = [row.date, ...shows.flatMap((s) => (s.start ? [s.start.slice(0, 10)] : []))].map((d) => d.slice(5));
  const starts = startsOf(row);
  const times = [...starts, ...shows.flatMap((s) => (s.end ? [s.end.slice(11)] : []))];
  const ownDate = (w: When) => !!w.date && dates.includes(w.date);
  const ownTime = (w: When, of = times) => !!w.time && of.some((t) => t.startsWith(w.time!));
  const said = whens(quote);
  if (said.some((w) => !ownDate(w) && !ownTime(w) && !(w.time && !times.length))) return false;
  const named = text.split("\n").map(whens);
  const otherDate = named.flat().some((w) => w.date && !ownDate(w));
  const otherStart = named.some((ws) => ws.some((w) => w.date) && ws.some((w) => w.time && !w.date && !ownTime(w)));
  return (!otherDate || said.some(ownDate)) && (!(otherStart || starts.length > 1) || starts.every((t) => said.some((w) => ownTime(w, [t]))));
}

/** The quote is in the text sent, whitespace aside, in three lines in a row at most. */
const quoted = (quote: string, text: string): boolean => text.split("\n").some((_, i, all) => squash(all.slice(i, i + 3).join(" ")).includes(squash(quote)));

/** Cancelled only on a yes whose quote is the page's own words, with a cancel word in them, and of the row's showing. Pure. */
export const quotedYes = (answer: HomeAnswer, text: string, row: Row): boolean =>
  answer.cancelled === "yes" && CANCEL.test(answer.quote) && quoted(answer.quote, text) && ofShowing(answer.quote, text, row);
