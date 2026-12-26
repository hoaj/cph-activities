/** Each past day's events, as the website showed them, with their place and analysis: kept for good before prune drops their rows. */
import { inputOf, keyOf, keysOf, type Analysis } from "./analyse";
import type { Source } from "./collect/types";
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

/** An archived event as the weekly check of the analysis (maintainer/analysis.md) grades it: what the model read, and what it answered. */
export interface Judged {
  title: string;
  start: string | null;
  sources: Source[];
  /** What the model was asked, as `inputOf` makes it now. */
  input: string;
  analysis: Analysis | null;
  /** Whether `analysis` is the answer under today's PROMPT_VERSION: false for one asked under an older prompt. */
  current: boolean;
}

/** An archived day for the weekly check. Not its rows, which do not leave the server: only the text the model read. */
export function judgedDay(store: Store, day: string): Judged[] {
  const kept = store.archived(day);
  const inputs = kept.map((k) => inputOf(k.event, k.place));
  const answered = store.analyses(inputs.map(keyOf));
  return kept.map((k, i) => ({
    title: k.event.title, start: k.event.start, sources: [...new Set(k.event.rows.map((r) => r.source))],
    // the same answer, not only an answer: a series asked again after a new prompt has both
    input: inputs[i]!, analysis: k.analysis, current: k.analysis !== null && JSON.stringify(answered.get(keyOf(inputs[i]!))) === JSON.stringify(k.analysis),
  }));
}
