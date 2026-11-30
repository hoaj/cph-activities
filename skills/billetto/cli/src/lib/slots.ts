// Billetto sells some events as many short slots, each a separate hit (11:00, 11:30, 12:00 …): one row per event.
export type Slot = {
  title: string;
  venue: string | null;
  startsAt: string | null;
  endsAt: string | null;
  days?: string[] | null;
  timeMayDiffer?: boolean;
  soldOut?: boolean;
  onSale?: boolean | null;
  point?: { lat: number; lng: number } | null;
  text?: string | null;
};

/** Lower case, punctuation removed, whitespace collapsed. */
export const normaliseTitle = (title: string): string =>
  title.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

/**
 * Hits with the same normalised title, the same venue (or both none) and the same local date (`startsAt` is
 * local `YYYY-MM-DDTHH:MM`) become one event: the first hit's fields, `startsAt` the earliest, `endsAt` the
 * latest (null when the last slot has none), `times` the local HH:MM of every slot sorted, `slots` their count. `soldOut` only when every slot is,
 * `onSale` and `timeMayDiffer` when any is, `days` all of theirs, and the first point and text there is.
 * Order follows the first hit.
 */
export function groupSlots<T extends Slot>(hits: T[]): Array<T & { times: string[]; slots: number }> {
  const groups = new Map<string, T[]>();
  for (const h of hits) {
    const key = JSON.stringify([normaliseTitle(h.title), h.venue, h.startsAt?.slice(0, 10) ?? null]);
    groups.set(key, [...(groups.get(key) ?? []), h]);
  }
  return [...groups.values()].map((g) => {
    const first = g[0]!;
    const starts = g.flatMap((h) => h.startsAt ?? []).sort();
    const ends = g.flatMap((h) => h.endsAt ?? []).sort();
    const lastEnds = g.every((h) => h.startsAt !== starts.at(-1) || h.endsAt !== null);
    const days = [...new Set(g.flatMap((h) => h.days ?? []))].sort();
    const any = (get: (h: T) => unknown) => (g.some((h) => get(h) === true) ? true : get(first));
    const there = (get: (h: T) => unknown) => g.map(get).find((v) => v != null) ?? get(first);
    const has = <K extends keyof Slot>(key: K, value: unknown) => (first[key] === undefined ? {} : { [key]: value });
    return {
      ...first,
      startsAt: starts[0] ?? first.startsAt,
      endsAt: lastEnds ? (ends.at(-1) ?? null) : null,
      ...has("days", days.length ? days : null),
      ...has("timeMayDiffer", any((h) => h.timeMayDiffer)),
      ...has("soldOut", g.every((h) => h.soldOut)),
      ...has("onSale", any((h) => h.onSale)),
      ...has("point", there((h) => h.point)),
      ...has("text", there((h) => h.text)),
      times: starts.map((s) => s.slice(11, 16)),
      slots: g.length,
    };
  });
}
