/** What the website asks for: one day, whole (hoaj/cph-activities#70, #89). Types only are the browser's too. */
import { addDays } from "../clock";
import { DAYS, today } from "../collect/schedule";
import { SOURCES, type Source } from "../collect/types";
import type { Event as Built } from "../events";
import { placedDay, type Place } from "../places";
import { asset, type Asset } from "../assets";
import type { Store } from "../store";

export type { Place, Source };
/** Not its `rows`, which are not served, nor the texts and the point its place has. */
export type Event = Pick<Built, "title" | "start" | "end" | "price" | "soldOut" | "description" | "home" | "links"> & { id: string; placeId: string | null };
export interface Day {
  day: string;
  /** When each source's date was last fetched whole (ISO); null when it never was. */
  collectedAt: { source: Source; at: string | null }[];
  places: Place[];
  events: Event[];
}

/** What a link may be: a web address. */
const web = (url: string): boolean => /^https?:\/\//i.test(url) && URL.canParse(url);

function makeDay(store: Store, day: string): Day {
  const { events, places, placeIds } = placedDay(store, day);
  const age = new Map(store.states(day, day).map((s) => [s.source, s.okAt]));
  const seen = new Map<string, number>();
  return {
    day,
    collectedAt: SOURCES.map((source) => ({ source, at: age.get(source) ?? null })),
    places,
    events: events.map(({ title, start, end, price, soldOut, description, home, links, rows }, i) => {
      const id = `${rows[0]!.id}@${start ?? ""}`;
      const n = (seen.get(id) ?? 0) + 1;
      seen.set(id, n);
      return { id: n > 1 ? `${id}#${n}` : id, title, start, end, placeId: placeIds[i]!, price, soldOut, description, home: home && web(home) ? home : null, links: links.filter((l) => web(l.url)) };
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
    if (!Array.from({ length: DAYS }, (_, i) => addDays(first, i)).includes(day)) return null;
    for (const d of kept.keys()) if (d < first) kept.delete(d);
    const have = kept.get(day);
    if (have && (have.version === store.version || now() - have.at < KEEP_MS)) return have.sent;
    const version = store.version;
    const sent = asset(JSON.stringify(makeDay(store, day)), "application/json", "no-cache");
    kept.set(day, { sent, version, at: now() });
    return sent;
  };
}
