/**
 * What an LLM reads out of each event, once (hoaj/hvaskerder#144): its category, whether it is for children,
 * its price, its language, indoors or out, and whether it belongs on the website. Asked once per input: the same text
 * of the same event on another day, or from another collection, is never asked again.
 */
import type { City } from "../../cities/city";
import { createHash } from "node:crypto";
import { days } from "../clock";
import type { Event } from "../events";
import type { Log } from "../log";
import { placedDay, type PlacedDay } from "../places";
import type { Store } from "../store";

export const CATEGORIES = ["koncert", "klub", "scene", "kunst", "marked", "mad", "workshop", "wellness", "sport", "spil", "leg", "andet"] as const;
export type Category = (typeof CATEGORIES)[number];
/** Each category's kinds, the chips inside it on the page; an event of none of them has none. */
export const SUBCATEGORIES = {
  koncert: ["rock-pop", "jazz", "klassisk", "faellessang", "folk"],
  klub: ["klubnat", "fest", "dansefest"],
  scene: ["teater", "comedy", "opera", "foredrag"],
  kunst: ["udstilling", "rundvisning", "byvandring"],
  marked: ["jul", "loppe", "design", "mad"],
  mad: ["faellesspisning", "smagning", "middag", "kursus"],
  workshop: ["tegning", "keramik", "tekstil", "skrivning", "krea"],
  wellness: ["yoga", "sauna", "meditation"],
  sport: ["loeb", "dans", "traening", "tilskuer"],
  spil: ["quiz", "braetspil", "barspil"],
  leg: ["legestue", "ferie", "unge"],
  andet: ["snak", "dating"],
} as const satisfies Record<Category, readonly string[]>;
/** A category, or a category's kind, of an older prompt, and where it is now: answers under the prompt before are served until asked again. Before 9: comedy, foredrag, udstilling; before 11: film, and the kinds that moved or merged. */
const BEFORE: Record<string, [Category, string | null]> = {
  comedy: ["scene", "comedy"], foredrag: ["scene", "foredrag"], udstilling: ["kunst", null],
  film: ["scene", null], "film/opera": ["scene", "opera"], "koncert/hiphop": ["koncert", "rock-pop"], "scene/dans": ["scene", "opera"], "scene/litteratur": ["scene", "foredrag"],
  "kunst/museum": ["kunst", "udstilling"], "workshop/reparation": ["workshop", "tekstil"], "spil/bingo": ["spil", "quiz"],
  "sport/yoga": ["wellness", "yoga"], "sport/meditation": ["wellness", "meditation"], "andet/ceremoni": ["wellness", "meditation"], "andet/legestue": ["leg", "legestue"],
};
/** An answer under an older prompt in today's categories; today's as it is. */
export function upgraded<A extends { category: string; subcategory?: string | null }>(a: A): A & { category: Category; subcategory: string | null } {
  const [category, subcategory] = BEFORE[`${a.category}/${a.subcategory}`] ?? BEFORE[a.category] ?? [a.category as Category, a.subcategory ?? null];
  return { ...a, category, subcategory };
}
export const LANGUAGES = ["da", "en", "none"] as const;
export type Language = (typeof LANGUAGES)[number];
/** Who may go: only "open" belongs on the website. */
export const ACCESS = ["open", "members", "course", "service", "aid", "advert"] as const;
export type Access = (typeof ACCESS)[number];

export interface Analysis {
  category: Category;
  /** One of its category's SUBCATEGORIES, or null when none fits. */
  subcategory: string | null;
  /** Made for children or families. */
  forKids: boolean;
  /** The youngest age it is for, in whole years, when it says. */
  minAge: number | null;
  /** The oldest age it is for, in whole years, when it says: babyrytmik for 3-9 months is 0 to 0. */
  maxAge: number | null;
  /** 18 and over, or plainly for adults only. */
  adultsOnly: boolean;
  /** Free to go to; null when nothing says. */
  free: boolean | null;
  /** The lowest price for an adult in DKK, when it says. */
  lowestPrice: number | null;
  /** What is spoken or read at it; "none" when language does not matter (music, a market, a dance floor). */
  language: Language;
  /** null when nothing says. */
  outdoor: boolean | null;
  /** One short sentence on what it is and who may go, asked first (since PROMPT_VERSION 8; before, only for `belongs` false). */
  reason: string;
  /** What it is and who may go (since PROMPT_VERSION 8). */
  access?: Access;
  /** An event anyone may go to: `access` "open" (asked for itself before PROMPT_VERSION 8). One that does not belong is not served. */
  belongs: boolean;
  /** When the text says the event begins, "HH:MM"; the start of an event that no source gives one (#187). */
  startTime: string | null;
}

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

/** Raised when the prompt or the answer's shape changes, so every event is asked again. */
export const PROMPT_VERSION = 12;
const TEXT_MAX = 1500;

export const promptOf = (city: City): string => `You read one event ${city.words.en.at} and answer with one JSON object, nothing else:
{"category": string, "subcategory": string|null, "forKids": boolean, "minAge": number|null, "maxAge": number|null, "adultsOnly": boolean, "free": boolean|null, "lowestPrice": number|null, "language": "da"|"en"|"none", "outdoor": boolean|null, "reason": string, "access": "open"|"members"|"course"|"service"|"aid"|"advert", "startTime": string|null}

category, exactly one of, each thing in one only; subcategory, exactly one of those listed under it, or null when none fits:
- "koncert": music to listen to: a concert, live music, a jazz night, a choir's concert. File a Christmas or New Year's concert by its music, not by the season or the church it is in. A DJ night is klub; a sound bath or a ceremonial song circle is wellness
  - "rock-pop": rock, pop, indie, punk, metal, a band at a music venue, a tribute band, hip hop, rap, electronic music played live, a pop singer's Christmas concert
  - "jazz": jazz, blues, soul, funk, swing, a big band, a jam session, a jazz singer's Christmas concert
  - "klassisk": an orchestra, chamber music, a choir's concert, organ and church music, opera arias or tenor songs in concert, Messiah, a classical New Year's gala
  - "faellessang": only when the audience sings: fællessang, morgensang, højskolesang, karaoke, babysalmesang, a children's sing-along, a band that plays for the room to sing. A concert by a singer is not faellessang, even a cosy Christmas one
  - "folk": folk, world music, a fiddler (spillemand), viser, Nordic, Arabic or Latin music, an acoustic singer-songwriter, a listening room
- "klub": nightlife only: a club night, a DJ, a party, a social dance night. A church's, seniors' or youth club is not klub; a dinner with no party after is mad
  - "klubnat": at a nightclub or with a DJ line-up: techno, house, trance, a rave, a nightclub's New Year. The place decides: a nightclub is klubnat, anywhere else is fest
  - "fest": a party at a bar, a restaurant, a hotel, a university or a venue that is not a nightclub: a New Year's Eve party, a julefrokost or Christmas party anyone may buy a ticket to
  - "dansefest": a social dance night: salsa, bachata, swing, tango, a ball (bal), a dance jam, also with a short class first. A dance class alone is sport
- "scene": live on a stage, to watch or to listen to: theatre, comedy, opera, ballet, a musical, a talk, a reading; also any screening: a film, a film club, a church cinema, a children's film (subcategory null), an opera or ballet broadcast on a cinema screen (opera), and a planetarium show
  - "teater": theatre, a comic play (komedie, farce), children's and family theatre even when funny or improvised, a musical story for children, a revue (revy), a drag show, circus, a performance
  - "comedy": comedy to watch: stand-up, a comedy club night, a comedy open mic, improv comedy, a comedian's show or a roast, a satirical music act, a live comedy podcast recording. Not a comic play (teater), not a drag show (teater), not drag bingo (spil)
  - "opera": opera, operetta, ballet and dance to watch, a musical on a stage, and opera or ballet broadcast on a cinema screen
  - "foredrag": a talk, a debate, a lecture, a conversation on a stage, an author meeting, a book launch, reading aloud (højtlæsning, fælleslæsning), also in a sauna, a book club, poetry, a poetry slam, story time, a planetarium show
- "kunst": art and the city's history to look at: a museum, an exhibition, an art installation, a guided tour, a tower climb, a guided walk
  - "udstilling": an exhibition, an opening (fernisering), a gallery, an art installation, an open studio to see artists' work, a museum's own day, free entry, an evening at a museum (a LATE), a museum game; also an exhibition of a painting group's work («Kunstgruppen X udstiller»)
  - "rundvisning": a guided tour inside a building, a museum, a historic home or an exhibition; a tower climb
  - "byvandring": a walk outdoors with a guide: a city, mystery or murder, history or sound walk, a guided bird or nature walk
- "marked": a market with stalls: a Christmas market, a flea or swap market, a craft or design market, a food market
  - "jul": a Christmas or winter market, Christmas in Tivoli, a Christmas tree sale with stalls
  - "loppe": a flea market (loppemarked), a swap market (byttemarked), vintage, second hand
  - "design": a craft, art or design market
  - "mad": a food market, street food
- "mad": food or drink is the point: a tasting, a dinner, eating together, a baking or cooking course (never workshop)
  - "faellesspisning": eating together: fællesspisning, a folk kitchen (folkekøkken), a long table, a community dinner, a Christmas Eve dinner open to all
  - "smagning": a tasting of wine, champagne, beer, spirits or food
  - "middag": a dinner, a brunch, a New Year's menu or a feast to book, a food experience
  - "kursus": a one-time cooking, baking or chocolate course
- "workshop": making an object yourself: crafts, painting, drawing, ceramics, sewing, knitting, writing, a repair café; also a painting or drawing group's own meeting to paint or draw together, even with no teacher («Vi maler…», «kom og vær med»). Not cooking (mad), not dance (sport), not yoga (wellness)
  - "tegning": drawing, painting, croquis, print making, watercolour, paint and wine, a painting or drawing group's meeting to paint
  - "keramik": ceramics, clay, pottery
  - "tekstil": knitting, crochet, sewing, embroidery, weaving, a knitting café, mending, a repair café, upcycling
  - "skrivning": a writing workshop or circle, songwriting
  - "krea": an open workshop, crafts and decorations, paper flowers, beads, collage, flowers, a krea café, a family workshop
- "wellness": calm for body and mind: yoga and pilates of any kind, a sauna or a saunagus (aufguss), a bath house, winter or ice bathing, spa, massage, meditation, mindfulness, breathwork, a retreat, a sound bath, a cacao or other ceremony. Never sport, even at a gym, a sports centre or a sports hall. In a sauna or a badstue, go by what the text offers: literature, an author, a reader or a library as host is scene/foredrag, a concert koncert; heat, a gus master, towels or a dip is sauna, also a saunagus with music, a story or a theme
  - "yoga": yoga and pilates, whatever the pace (yin, flow, power), also with a walk or mindfulness
  - "sauna": a sauna, a saunagus, a bath house, a spa, massage, winter bathing, an ice bath, a morning dip in the harbour
  - "meditation": meditation, mindfulness, breathwork, a retreat day, a silent walk, a sound bath or sound journey, a cacao or other ceremony, a spiritual session, a ceremonial song circle
- "sport": moving your body for sport or play, and a match to watch: a run, a run club, a walk to move, a dance class, a gym, a ball game, skating. Yoga, pilates, sauna and meditation are wellness; a holiday camp or a youth base is leg, whatever it does
  - "loeb": a run, parkrun, a running club, a social run, a walk to move
  - "dans": dancing yourself: a dance class or workshop, free, morning or conscious dance, dancing with a baby in your arms
  - "traening": training or a sport played yourself: a gym, badminton, table tennis, an open hall, skating, training with a baby, a club or training bike ride (never "loeb")
  - "tilskuer": a match, a race, a final, a battle or a contest to watch, a breakdance battle too
- "spil": games: a quiz (a football quiz too), bingo, banko, board, card and dice games, chess, role-playing, Magic, Warhammer, darts, shuffleboard, pétanque
  - "quiz": a quiz, a pub quiz, bingo, banko, music bingo, drag bingo
  - "braetspil": board games, card and dice games, chess, role-playing and miniature games, a games night
  - "barspil": darts, shuffleboard, pétanque, billiards, table football
- "leg": only play, or a holiday or youth programme, for children or young people that is not one activity of another category: a play room, a baby or toddler session, a children's Christmas party, a holiday camp, a youth base. A holiday camp or a youth base is leg whatever it does (sport, dance, crafts); children's theatre is scene, a family workshop workshop, a children's concert koncert
  - "legestue": a play room, a toddler or baby session (tumlestue, babyrytmik), a children's Christmas party (juletræsfest), a treasure hunt or a children's afternoon at a library
  - "ferie": a holiday camp or holiday programme for children up to about 12 (FerieCamp, LæseCamp), a sports or dance camp in the holidays
  - "unge": an open offer only for young people of about 13 to 20, in the holidays too: a youth base (Ungebase), open gaming
- "andet": meeting people, and anything that fits no other category (subcategory null then): a language café, church coffee, an open church, a community gathering, dating, a festival of mixed things
  - "snak": a language café, a talk club, church coffee, an IT café, an open church, meeting people, a gathering at a church, open on Christmas Eve or Day for those alone
  - "dating": speed dating, activity dating, a dating or singles event, a party or a dinner for singles
forKids: true when it is made for children or families, false when children may come but it is not for them.
minAge and maxAge: the youngest and the oldest age it is for, in whole years, each when the text says or plainly shows it, else null (a play for 3-8 years: 3 and 8; "fra 5 år": 5 and null; "for 4-10-årige": 4 and 10). Ages in months are not years: a month count is the age in whole years it falls in (babies 3-7 months: 0 and 0; 9-15 months: 0 and 1; 18-36 mdr.: 1 and 3). A school grade is its age (0. klasse is 6, 3. klasse is 9). Made for the whole family or for all ages, with no age given ("for hele familien", "alle aldre", "for store og små", a family show, a family day): 0 and null.
adultsOnly: true for 18+ or what is plainly only for adults (a whisky tasting, a club night); false otherwise.
free: true when going is free (free entry, "gratis", "fri entré"), false when it costs, null when nothing says.
lowestPrice: the lowest full price for one adult in DKK as a number, when it says; null otherwise.
language: "en" when it is held in English, "da" in Danish, "none" when language does not matter (music, a market, a dance floor, an exhibition without talks). A Danish text about a talk, a play or a tour means "da" unless it says English. A film: the language spoken in it, when known.
outdoor: true when it is outside, false inside, null when nothing says.
reason: first, one short sentence in Danish on what it is and who may go and how: anyone, anyone with a ticket, anyone who signs up for that one time, anyone of a group, or only the organiser's members or the invited.
access, from the reason, exactly one of:
- "open": anyone may go, by coming, with a ticket, or signed up for that one time (a one-day course, a workshop, a chess afternoon, a dinner, a retreat); also what is made for a group that anyone of it may join (women, FLINTA, queer people, singles of an age, children of an age, young adults, parents with babies, people with stress or grief), and when members pay less. What recurs is open when anyone may come that day (a weekly concert, a play room, a knitting café, a drop-in class, a run club, a club night, a quiz). What is open for a time is open (an exhibition, a market). In a church: a concert, carols, a sing-along, an open church, a morning song (morgensang), a morning prayer, babysalmesang, church coffee, a church cinema, a dinner anyone may come to
- "members": only the organiser's members or its closed circle may go (a club's, an association's or a gym's members only, a congregation's own dinner, a housing association's residents, a school's, a day care's or a workplace's own event), by invitation only, a private party. Who a text is written to decides it, whatever it says of signing up or paying: a text that greets the organiser's own people as a group it knows ("Dear all", "Kære alle", "Hi everyone" of a class), speaks of the school, the office or the house as theirs ("many of you will have noticed"), or is signed by a class, a year of students (BA29), the staff or a board, is "members", even when it is listed with tickets
- "course": a course or class one signs up for over several times (a title with "forløb", a course of 5 weeks, a season's training, a weekly choir or team one joins)
- "service": a church service itself only: a mass, a gudstjeneste, a højmesse. Never a morning song, a morning prayer, an open church, carols, babysalmesang or church coffee
- "aid": aid or counselling, even when anyone may come (legal aid, homework help, a food handout, help for the homeless)
- "advert": an advert, or a web page that is no one event (a page listing many events)
startTime: when the text plainly says when this event begins, that time as "HH:MM" in 24 hours: the music's or the show's start rather than the doors', the doors' when that is all it says, a programme's first item. null when it names no time, or only the time of something else (a table booked before it, a deadline, an arrival of others).`;

/** "Planted text " -> "planted text": what does not change the meaning does not change the key. */
const squash = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();
const unique = (xs: string[]): string[] => [...new Set(xs.map(squash).filter(Boolean))];

/** What the model reads of an event: no date or time, so a series is asked once. */
export function inputOf(e: Event, place: { name: string; address: string | null } | null): string {
  const texts = e.rows.flatMap((r) => [r.page?.text, r.extra.text, r.page?.description, r.extra.description]).map(squash).filter(Boolean);
  const text = [...texts, squash(e.description)].sort((a, b) => b.length - a.length)[0] ?? "";
  const lines: [string, string][] = [
    ["Title", squash(e.title)],
    // the event's own words first: a house's name of the day follows the other events there
    ["Place", unique([e.venue || place?.name || "", e.address || place?.address || ""]).join(", ")],
    ["Price", unique([e.price.text ?? "", e.price.kind === "free" ? "free" : ""]).join("; ")],
    ["Source categories", unique(e.rows.flatMap((r) => r.categories)).join(", ")],
    ["Audience", unique(e.rows.flatMap((r) => r.audience)).join(", ")],
    ["Age from", unique(e.rows.map((r) => (r.ageFrom == null ? "" : String(r.ageFrom)))).join(", ")],
    ["Text", text.length > TEXT_MAX ? text.slice(0, TEXT_MAX) + "…" : text],
  ];
  return lines.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n");
}

/** The same input under the same prompt has one key, whatever the model: to ask everything again, raise PROMPT_VERSION. */
const hashOf = (version: number, input: string): string => createHash("sha256").update(`${version}\n${input}`).digest("hex");
export const keyOf = (input: string): string => hashOf(PROMPT_VERSION, input);

/** Each event's input and key, in the day's order; `before`, its key under the prompt before, whose answer is served until it is asked again. */
export function keysOf({ events, places, placeIds }: PlacedDay): { input: string; key: string; before: string }[] {
  const byId = new Map(places.map((p) => [p.id, p]));
  return events.map((e, i) => {
    const input = inputOf(e, byId.get(placeIds[i] ?? "") ?? null);
    return { input, key: keyOf(input), before: hashOf(PROMPT_VERSION - 1, input) };
  });
}

const isNumberOrNull = (v: unknown): v is number | null => v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0);
const isBoolOrNull = (v: unknown): v is boolean | null => v === null || typeof v === "boolean";

/** "19.00", "9:30" -> "19:00", "09:30"; anything else is no time, not a wrong answer. */
function clockTime(v: unknown): string | null {
  const m = typeof v === "string" ? /^(\d{1,2})[:.](\d{2})$/.exec(v.trim()) : null;
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1]!.padStart(2, "0")}:${m[2]}` : null;
}

/** The model's answer, or null when it is not the shape asked for. */
export function parseAnalysis(text: string): Analysis | null {
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const { category, subcategory, forKids, minAge, maxAge, adultsOnly, free, lowestPrice, language, outdoor, access, reason, startTime } = v;
  if (!(CATEGORIES as readonly unknown[]).includes(category) || !(LANGUAGES as readonly unknown[]).includes(language) || !(ACCESS as readonly unknown[]).includes(access)) return null;
  if (typeof forKids !== "boolean" || typeof adultsOnly !== "boolean") return null;
  if (!isNumberOrNull(minAge) || !isNumberOrNull(maxAge) || !isNumberOrNull(lowestPrice) || !isBoolOrNull(free) || !isBoolOrNull(outdoor)) return null;
  return {
    category: category as Category, subcategory: (SUBCATEGORIES[category as Category] as readonly unknown[]).includes(subcategory) ? (subcategory as string) : null, forKids, minAge: minAge === null ? null : Math.round(minAge), maxAge: maxAge === null ? null : Math.round(maxAge), adultsOnly, free,
    lowestPrice, language: language as Language, outdoor, access: access as Access, belongs: access === "open", reason: typeof reason === "string" ? reason.slice(0, 200) : "",
    startTime: clockTime(startTime),
  };
}

/** One question to an OpenAI-compatible chat endpoint (DeepInfra by default). Throws when it cannot be asked or answers no shape. */
export async function ask(llm: LlmConfig, city: City, input: string, f: typeof fetch = fetch): Promise<{ analysis: Analysis; tokens: number }> {
  const res = await f(`${llm.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${llm.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: llm.model, temperature: 0, max_tokens: 400, response_format: { type: "json_object" },
      messages: [{ role: "system", content: promptOf(city) }, { role: "user", content: input }],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`LLM answered ${res.status}`);
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { total_tokens?: number } };
  const analysis = parseAnalysis(body.choices?.[0]?.message?.content ?? "");
  if (!analysis) throw new Error("LLM answered no analysis");
  return { analysis, tokens: body.usage?.total_tokens ?? 0 };
}

export function llmFromEnv(env: Record<string, string | undefined>): LlmConfig | null {
  if (!env.LLM_API_KEY) return null;
  return { apiKey: env.LLM_API_KEY, baseUrl: env.LLM_BASE_URL ?? "https://api.deepinfra.com/v1/openai", model: env.LLM_MODEL ?? "deepseek-ai/DeepSeek-V4-Flash" };
}

export interface AnalyseOptions {
  llm: LlmConfig;
  log: Log;
  now: () => number;
  stopped: () => boolean;
  ask?: typeof ask;
  /** Questions at once. Default 4. */
  concurrency?: number;
  /** Failed questions by key, kept between lookings: a key that has failed TRIES times is not asked again. */
  tries?: Map<string, number>;
}

/** So many failures in a row end a looking: the endpoint is down, or the key is wrong. */
export const FAILURES = 3;
/** So many failures of one event, and it is not asked again until the server starts anew: the model cannot answer it. */
export const TRIES = 3;

/**
 * Asks for each event of the 14 days from `from` that has no analysis, one question per input. Logs what does not
 * belong. Throws at three failures in a row; returns how many were asked and answered.
 */
export async function analyseDays(store: Store, from: string, o: AnalyseOptions): Promise<{ asked: number; answered: number; tokens: number }> {
  const todo = new Map<string, { input: string; title: string; source: string }>();
  const tries = o.tries ?? new Map<string, number>();
  for (const day of days(from)) {
    // a day takes some 0.1 s to build: the server answers in between
    await new Promise((r) => setTimeout(r));
    const placed = placedDay(store, day);
    const keys = keysOf(placed);
    const have = store.analyses(keys.map((k) => k.key));
    keys.forEach(({ input, key }, i) => {
      const e = placed.events[i]!;
      if (!have.has(key) && !todo.has(key) && (tries.get(key) ?? 0) < TRIES) todo.set(key, { input, title: e.title, source: e.rows[0]!.source });
    });
  }
  let asked = 0, answered = 0, tokens = 0, inARow = 0;
  let broken: Error | undefined;
  const queue = [...todo];
  const worker = async () => {
    while (queue.length && !broken && !o.stopped()) {
      const [key, { input, title, source }] = queue.shift()!;
      asked++;
      try {
        const r = await (o.ask ?? ask)(o.llm, store.city, input);
        store.saveAnalysis(key, r.analysis, o.llm.model, new Date(o.now()).toISOString());
        answered++;
        tokens += r.tokens;
        inARow = 0;
        tries.delete(key);
        if (!r.analysis.belongs) o.log("not_belonging", { source, title, reason: r.analysis.reason });
      } catch (e) {
        const n = (tries.get(key) ?? 0) + 1;
        tries.set(key, n);
        o.log("analyse_failed", { source, title, message: (e as Error).message.slice(0, 200), ...(n >= TRIES && { gaveUp: true }) });
        if (++inARow >= FAILURES) broken = e as Error;
      }
    }
  };
  await Promise.all(Array.from({ length: o.concurrency ?? 4 }, worker));
  if (asked) o.log("analysed", { asked, answered, tokens, left: queue.length });
  if (broken) throw broken;
  return { asked, answered, tokens };
}
