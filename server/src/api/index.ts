/** What the website asks for: one day, whole (hoaj/hvaskerder#70, #89). Types only are the browser's too. */
import { addDays, days } from "../clock";
import { today } from "../collect/schedule";
import { sourcesOf, type Source } from "../collect/types";
import { keysOf, upgraded, type Analysis } from "../analyse";
import type { Event as Built } from "../events";
import { placedDay, type Place, type PlacedDay } from "../places";
import { nameQuery } from "../places/query";
import { asset, type Asset } from "../assets";
import type { Store } from "../store";

export type { Place, Source };
/** Not its `rows`, which are not served, nor the texts and the point its place has. */
export type Event = Pick<Built, "title" | "start" | "end" | "price" | "soldOut" | "description" | "home" | "links"> & {
  id: string;
  placeId: string | null;
  /** Its own place's name, where its place is named after another event there: a library and a children's farm at one address (#309). */
  venue?: string;
  /** What the LLM read out of it (#144); null until it has been asked. */
  analysis: ServedAnalysis | null;
};
/** What the page filters on and shows; lowestPrice only when no source gives a price. */
export type ServedAnalysis = Pick<Analysis, "category" | "subcategory" | "forKids" | "minAge" | "maxAge" | "adultsOnly" | "free" | "lowestPrice">;
export interface Day {
  day: string;
  /** When each source's date was last fetched whole (ISO); null when it never was. */
  /** `at`: the last whole fetch of the date. `ok`: the last try was one, so what is older is so by the schedule. */
  collectedAt: { source: Source; at: string | null; ok: boolean }[];
  places: Place[];
  events: Event[];
}

/** A market is for everyone, whatever the LLM makes of a children's farm or «for hele familien» (#324), unless its title is a children's market's. */
const KIDS_MARKET = /\bbørne(?:loppe|bytte|tøjs?|jule)?-?(?:marked|bazar|basar)|\bfor børn\b|\b(?:kids|children)['’]?s?['’]?\s+(?:\w+\s+)?market|\bfor (?:kids|children)\b/i;
/** «Gratis med entrébillet eller årskort», «Medlemmer: Gratis»: free only to those who have paid for the entrance or are members, so not free, whatever the LLM makes of it. */
const FREE_IF_PAID = /\bgratis (?:med|for|ved køb af|når) (?:\S+ )?(?:entr[eé]|årskort|medlem)|\bmedlem\S*:? gratis\b/i;

/** Each event's analysis, in today's categories; null until it has been asked. */
export function analysesOf(store: Store, placed: PlacedDay): (Analysis | null)[] {
  const keyed = keysOf(placed);
  const analyses = store.analyses(keyed.map((k) => k.key));
  // after PROMPT_VERSION is raised, the answer under the prompt before until it is asked again: the page is not without categories meanwhile
  const before = store.analyses(keyed.filter((k) => !analyses.has(k.key)).map((k) => k.before));
  return keyed.map((k) => {
    const found = analyses.get(k.key) ?? before.get(k.before);
    return found ? upgraded(found) : null;
  });
}

function makeDay(store: Store, day: string): Day {
  const placed = placedDay(store, day);
  const { events, places, placeIds } = placed;
  const analyses = analysesOf(store, placed);
  const age = new Map(store.states(day, day).map((s) => [s.source, { at: s.okAt, ok: s.error === null }]));
  const seen = new Map<string, number>();
  const placeById = new Map(places.map((p) => [p.id, p]));
  return {
    day,
    collectedAt: sourcesOf(store.city).map((source) => ({ source, ...(age.get(source) ?? { at: null, ok: false }) })),
    places,
    // what the analysis says does not belong (a course over weeks, aid, a closed meeting) is not served; its id is counted all the same, so the others' stay
    events: events.flatMap(({ title, start, end, price, soldOut, description, home, links, rows, venue }, i) => {
      const id = `${rows[0]!.id}@${start ?? ""}`;
      const n = (seen.get(id) ?? 0) + 1;
      seen.set(id, n);
      const a = analyses[i];
      if (a?.belongs === false) return [];
      const analysis: ServedAnalysis | null = a ? { category: a.category, subcategory: a.subcategory, forKids: a.forKids && (a.category !== "marked" || KIDS_MARKET.test(title)), minAge: a.minAge, maxAge: a.maxAge ?? null, adultsOnly: a.adultsOnly, free: a.free && FREE_IF_PAID.test(price.text ?? "") ? false : a.free, lowestPrice: a.lowestPrice } : null;
      // what no source gives a time has the one its text says, if any; its id stays, so a link to it does too (#187)
      const told = !start && a?.startTime ? `${a.startTime < "05:00" ? addDays(day, 1) : day}T${a.startTime}` : null;
      const own = venue ? nameQuery(venue) : null;
      const place = placeById.get(placeIds[i] ?? "");
      const named = own && place && own.key !== nameQuery(place.name)?.key ? { venue: own.text } : {};
      return [{ id: n > 1 ? `${id}#${n}` : id, title, start: start ?? told, end, placeId: placeIds[i]!, ...named, price, soldOut, description, home, links, analysis }];
    }),
  };
}

/** A day takes about 0.1 s to make, and while pages are read the store changes twice a second. */
const KEEP_MS = 60_000;

/** A day as it is sent; null when it is none of the 14. */
export function createDays(store: Store, now: () => number = Date.now) {
  const kept = new Map<string, { sent: Asset; version: number; at: number }>();
  return (day: string): Asset | null => {
    const first = today(now());
    if (!days(first).includes(day)) return null;
    for (const d of kept.keys()) if (d < first) kept.delete(d);
    const have = kept.get(day);
    if (have && (have.version === store.version || now() - have.at < KEEP_MS)) return have.sent;
    const version = store.version;
    const sent = asset(JSON.stringify(makeDay(store, day)), "application/json", "no-cache");
    kept.set(day, { sent, version, at: now() });
    return sent;
  };
}
