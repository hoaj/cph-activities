/** Each past day's events, as the website showed them, with their place and analysis: kept for good before prune drops their rows. */
import { keysOf } from "./analyse";
import { placedDay } from "./places";
import type { Store } from "./store";

/** Archives every day before `before` that still has rows. A day archived again replaces what it had. */
export function archivePast(store: Store, before: string, at: string): void {
  for (const day of store.pastDates(before)) {
    const placed = placedDay(store, day);
    const keys = keysOf(placed).map((k) => k.key);
    const analyses = store.analyses(keys);
    const places = new Map(placed.places.map((p) => [p.id, p]));
    store.archiveDay(day, placed.events.map((event, i) => ({ event, place: places.get(placed.placeIds[i] ?? "") ?? null, analysis: analyses.get(keys[i]!) ?? null })), at);
  }
}
