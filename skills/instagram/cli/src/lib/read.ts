// The events a post announces, read by a model from its text and its pictures: a bar often writes the date on the
// poster only, and a programme goes on over several. The model gives the words the date comes from, and the code checks the date against the weekdays they name (dated).
import { z } from "zod";

export interface Llm {
  baseUrl: string;
  apiKey: string;
  model: string;
}
type Env = Record<string, string | undefined>;

/** The website's model settings (server/README.md), with a model that reads pictures. Null without a key. */
export const llmFrom = (env: Env): Llm | null =>
  env.LLM_API_KEY ? { apiKey: env.LLM_API_KEY, baseUrl: env.LLM_BASE_URL ?? "https://api.deepinfra.com/v1/openai", model: env.LLM_VISION_MODEL ?? "google/gemma-4-31B-it" } : null;

/** Raised when the prompt or the answer's shape changes, so every post is read again. */
export const PROMPT_VERSION = 2;
/** An event on more dates than this is left out: a run or an exhibition, not an evening. */
export const MAX_DATES = 3;
const DAY = 86_400_000;
/** No post announces an event further ahead: such a date is a misread year. */
const AHEAD = 180;

const PROMPT = `You read one Instagram post of a bar, a venue or an events guide in Copenhagen, its text and its pictures (often posters), and answer with one JSON object, nothing else:
{"events": [{"title": string, "dates": [string], "dateWords": string, "time": string|null, "endTime": string|null, "venue": string|null, "account": string|null, "price": number|null, "free": boolean|null, "cancelled": boolean, "words": string}]}

An event is something people come to at a set time on a date the post gives: a quiz, a concert, a bingo, a market, a workshop, a dinner. List every one the post announces, each once; a weekly round-up lists many. Not events, so left out: opening hours, a menu or a drink on offer, a new product, a greeting, a look back at what has been, an advert, a podcast, free transport, and anything whose date neither the text nor the picture gives. Then "events" is [].
title: short, as the post names it, without date, price or place ("Movie Quiz").
dates: each date it is on, YYYY-MM-DD, looked up in the calendar in the message: "Wed" in "Week 51" is that week's Wednesday; "Sat-Sun" and "Thu and Sun" are two dates; "i dag"/"today" is the day of posting, "på søndag" the first Sunday after it. A date with no year is the first such date on or after the day of posting. Never guess a date.
dateWords: the words that give the date, copied from the text or a picture ("TUESDAY 22ND DECEMBER").
time and endTime: when it starts and ends, "HH:MM" in 24 hours, when the post says; else null.
venue: the place where it is held, its name as people write it, when that is not the account's own place. A place the text only tags is named from its tag: "Kayak Bar" for @kayakbar, "Original Coffee" for @originalcoffee. null when it is held at the account's own place, or when the post does not say where.
account: that place's Instagram account without @, when the post tags it; else null.
price: the lowest price in DKK for one, when it says; else null. free: true when going is free, false when it costs, else null.
cancelled: true when the post says this event is cancelled or moved away from the date ("aflyst", "cancelled", "udsat"); else false. A cancelled event is listed too, on its date.
words: the post's own words about this event, copied from the text, at most 300 characters.`;

const text = z.string().trim().nullish().transform((s) => s || null);
const clock = z.string().nullish().transform((s) => (s && /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : null));
const event = z.object({
  title: z.string().trim().min(1),
  dates: z.array(z.string()),
  dateWords: text,
  time: clock,
  endTime: clock,
  venue: text,
  account: text,
  price: z.number().nullable().catch(null),
  free: z.boolean().nullable().catch(null),
  cancelled: z.boolean().catch(false),
  words: text,
});
export type PostEvent = z.output<typeof event>;
const answer = z.object({ events: z.array(z.unknown()) });

const iso = (t: number): string => new Date(t).toISOString().slice(0, 10);
export const copenhagen = (t: number | string): string => new Date(t).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const WEEKDAYS = [/\bsun(?:day)?s?\b|\bsøn(?:dag)?\b/i, /\bmon(?:day)?s?\b|\bman(?:dag)?\b/i, /\btues?(?:day)?s?\b|\btir(?:s?dag)?\b/i, /\bwed(?:nesday)?s?\b|\bons(?:dag)?\b/i, /\bthu(?:rs?(?:day)?)?s?\b|\btors?(?:dag)?\b/i, /\bfri(?:day)?s?\b|\bfre(?:dag)?\b/i, /\bsat(?:urday)?s?\b|\blør(?:dag)?\b/i];

/** Six weeks from the Monday before the posting, each with its week number: a model looks a weekday up more surely than it counts. */
function calendar(posted: string): string {
  const day = Date.parse(posted);
  const monday = day - ((new Date(day).getUTCDay() + 6) % 7) * DAY;
  return Array.from({ length: 6 }, (_, w) => {
    const start = monday + w * 7 * DAY;
    const thursday = new Date(start + 3 * DAY);
    const week = Math.ceil(((thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / DAY + 1) / 7);
    return `week ${week}: ${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d, i) => `${d} ${iso(start + i * DAY)}`).join(" ")}`;
  }).join("\n");
}

/**
 * Whether the event's dates can be true: real ones, from the day of posting on, few, with words that give them; and
 * when those words name weekdays, the first and the last date fall on one of them.
 */
export function dated(e: PostEvent, posted: string): boolean {
  const { dates, dateWords } = e;
  if (!dateWords || !dates.length || dates.length > MAX_DATES) return false;
  const last = iso(Date.parse(posted) + AHEAD * DAY);
  if (!dates.every((d) => /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) && iso(Date.parse(d)) === d && d >= posted && d <= last)) return false;
  if (!WEEKDAYS.some((w) => w.test(dateWords))) return true;
  const sorted = [...dates].sort();
  return [sorted[0]!, sorted.at(-1)!].every((d) => WEEKDAYS[new Date(d).getUTCDay()]!.test(dateWords));
}

/** A list of a dozen takes the model most of a minute. An account's posts are asked at once, and the collector gives a run 300 s. */
const MODEL_MS = 90_000;
const PICTURE_MAX = 5_000_000;
/** A monthly programme is a few slides; what is past these is mostly photos. */
const PICTURES = 5;
async function picture(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`the picture answered ${res.status}`);
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > PICTURE_MAX) throw new Error("the picture is too large");
  return `data:${res.headers.get("content-type") ?? "image/jpeg"};base64,${Buffer.from(bytes).toString("base64")}`;
}

/** Asks the model for a post's events and keeps those whose dates can be true. Throws when it cannot be asked. */
export async function readEvents(llm: Llm, user: string, post: { time: string; text: string | null; images: string[] }): Promise<PostEvent[]> {
  const posted = copenhagen(post.time);
  const weekday = new Date(posted).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  const content: unknown[] = [{ type: "text", text: `Posted: ${weekday} ${posted}\nAccount: @${user}\nCalendar:\n${calendar(posted)}\nText:\n${post.text ?? ""}` }];
  // without its first picture a post may lack its date, so that one failing fails the post; a later slide is left out
  const slides = await Promise.all(post.images.slice(0, PICTURES).map((url, i) => (i ? picture(url).catch(() => null) : picture(url))));
  const urls = slides.filter((s) => s !== null);
  content.push(...urls.map((url) => ({ type: "image_url", image_url: { url } })));
  const res = await fetch(`${llm.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${llm.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: llm.model, temperature: 0, max_tokens: 8000, response_format: { type: "json_object" }, messages: [{ role: "system", content: PROMPT }, { role: "user", content }] }),
    signal: AbortSignal.timeout(MODEL_MS),
  });
  if (!res.ok) throw new Error(`the model answered ${res.status}`);
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  // one event the model gave no title or dates costs that event, not the post's others
  return answer.parse(JSON.parse(body.choices?.[0]?.message?.content ?? "")).events.flatMap((e) => event.safeParse(e).data ?? []).filter((e) => dated(e, posted));
}
