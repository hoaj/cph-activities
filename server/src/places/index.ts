/**
 * Places: where each event is held (hoaj/cph-activities#70, #88). A row's point is its source's own, else the
 * hand-made table's, else what the store has for its house. `findPlaces` fills the store.
 */
import { readFileSync } from "node:fs";
import { PAGED } from "../collect/pages";
import type { Point, Source } from "../collect/types";
import { toEvents, type Event, type Row } from "../events";
import { metres } from "../events/merge";
import { inScope } from "../events/scope";
import type { Log } from "../log";
import type { Store } from "../store";
import { areaOf, type AreaId } from "./areas";
import { geocode, type Found } from "./geocode";
import { nameQuery, placeQuery, type PlaceQuery } from "./query";

/** Houses the geocoders do not know or get wrong, and the fixed venues: key -> point. Checked by hand. */
const TABLE = new Map<string, Point>(
  (JSON.parse(readFileSync(new URL("../../data/places.json", import.meta.url), "utf8")) as { key: string; lat: number; lng: number }[]).map((p) => [p.key, { lat: p.lat, lng: p.lng }]),
);

/** The rows with the point of their house, where their source gives none. */
export function placed(rows: Row[], known: Map<string, Point | null>): Row[] {
  return rows.map((r) => {
    if (r.point) return r;
    const q = placeQuery(r);
    const point = q && (TABLE.get(q.key) ?? known.get(q.key));
    return point ? { ...r, point } : r;
  });
}

/** Points of one house further apart than this are of several houses. */
const ONE_HOUSE_METRES = 150;
/** The point the others are closest to. */
function middle(points: Point[]): Point {
  const sum = (p: Point) => points.reduce((n, o) => n + metres(p, o), 0);
  return points.reduce((best, p) => (sum(p) < sum(best) ? p : best));
}

export interface FindOptions {
  now?: () => number;
  geocode?: (q: PlaceQuery) => Promise<Found | null>;
  /** Waits between two geocodings. Default 15 seconds: Nominatim allows a scheduled job 4 requests a minute. */
  pause?: () => Promise<void>;
  stopped?: () => boolean;
}

/** Finds a point for every house of a row in scope that has none: another row's own point there, else the geocoders. */
export async function findPlaces(store: Store, from: string, log: Log, o: FindOptions = {}): Promise<void> {
  const at = () => new Date((o.now ?? Date.now)()).toISOString();
  const rows = store.rowsFrom(from);
  const known = store.places();
  const own = new Map<string, Point[]>();
  for (const r of rows) {
    if (!r.point || areaOf(r.point) === null) continue;
    for (const key of new Set([placeQuery(r)?.key, r.venue ? nameQuery(r.venue)?.key : undefined])) if (key) own.set(key, [...(own.get(key) ?? []), r.point]);
  }
  const missing = new Map<string, PlaceQuery>();
  for (const r of rows) {
    // a row whose page is still to be read may get its point or its address from it
    const waits = (PAGED as readonly Source[]).includes(r.source) && !r.pageRead;
    const q = r.point || waits || !inScope(r) ? null : placeQuery(r);
    if (q && !TABLE.has(q.key) && !known.get(q.key)) missing.set(q.key, q);
  }
  let asked = false;
  for (const q of missing.values()) {
    const points = own.get(q.key);
    const point = points && middle(points);
    // a name is one house only when its points are together: "Operaen" is two
    if (point && (q.kind === "address" || points.every((p) => metres(p, point) <= ONE_HOUSE_METRES))) {
      store.savePlace(q.key, q.text, point, "own", at());
      continue;
    }
    if (known.has(q.key)) continue; // asked before, and nobody knew
    if (asked) await (o.pause ?? (() => Bun.sleep(15_000)))();
    if (o.stopped?.()) return;
    asked = true;
    const found = await (o.geocode ?? geocode)(q);
    store.savePlace(q.key, q.text, found?.point ?? null, found?.by ?? "none", at());
    log(found ? "place_found" : "place_missed", { key: q.key, text: q.text, ...(found && { by: found.by }) });
  }
}

export interface PlacedDay {
  events: Event[];
  places: Place[];
  /** Each event's place; null when its rows say nothing of where it is. */
  placeIds: (string | null)[];
}
/** A day as the website shows it. */
export function placedDay(store: Store, day: string): PlacedDay {
  const events = toEvents(placed(store.rows(day), store.places()), day);
  return { events, ...placesOf(events) };
}

export interface Place {
  /** Its house's, the same from one collection to the next. */
  id: string;
  name: string;
  address: string | null;
  point: Point | null;
  area: AreaId | null;
}

/** Two places of one name this far apart are two. */
const ONE_PLACE_METRES = 300;

/** The places of a day's events, and for each event the id of its own; null when its rows say nothing of where it is. */
export function placesOf(events: Event[]): { places: Place[]; placeIds: (string | null)[] } {
  const parent = events.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  const join = (i: number, j: number) => void (parent[Math.max(root(i), root(j))] = Math.min(root(i), root(j)));
  const at = events.map((e) => ({ own: placeQuery({ venue: e.venue, address: e.address }), name: e.venue ? nameQuery(e.venue) : null, point: e.point }));
  const byAddress = new Map<string, number>();
  at.forEach((a, i) => {
    if (a.own?.kind !== "address") return;
    const first = byAddress.get(a.own.key);
    if (first === undefined) byAddress.set(a.own.key, i);
    else join(i, first);
  });
  const byName = new Map<string, number[]>();
  at.forEach((a, i) => a.name && byName.set(a.name.key, [...(byName.get(a.name.key) ?? []), i]));
  for (const same of byName.values()) {
    const placed = same.filter((i) => at[i]!.point);
    for (const i of placed) for (const j of placed) if (i < j && metres(at[i]!.point!, at[j]!.point!) <= ONE_PLACE_METRES) join(i, j);
    // one that has no point is there too, when there is only one such place
    const roots = new Set(placed.map(root));
    for (const i of same) if (!at[i]!.point && roots.size <= 1) join(i, placed[0] ?? same[0]!);
  }
  const groups = new Map<number, number[]>();
  at.forEach((a, i) => (a.own || a.point) && groups.set(root(i), [...(groups.get(root(i)) ?? []), i]));
  const most = <T>(values: T[], key: (v: T) => string): T | undefined => {
    const n = new Map<string, number>();
    for (const v of values) n.set(key(v), (n.get(key(v)) ?? 0) + 1);
    return values.toSorted((a, b) => n.get(key(b))! - n.get(key(a))! || (key(a) < key(b) ? -1 : 1))[0];
  };
  const placeIds: (string | null)[] = events.map(() => null);
  const places = [...groups.values()].map((g): Place => {
    const points = g.flatMap((i) => at[i]!.point ?? []);
    const point = points.length ? middle(points) : null;
    const address = most(g.filter((i) => at[i]!.own?.kind === "address"), (i) => at[i]!.own!.key);
    const named = most(g.filter((i) => at[i]!.name), (i) => at[i]!.name!.key);
    const id = address !== undefined ? at[address]!.own!.key : named !== undefined ? at[named]!.name!.key : `p:${point!.lat},${point!.lng}`;
    for (const i of g) placeIds[i] = id;
    return {
      id,
      name: named !== undefined ? at[named]!.name!.text : address !== undefined ? events[address]!.address! : (events[g[0]!]!.venue ?? events[g[0]!]!.address ?? ""),
      address: address !== undefined ? events[address]!.address : null,
      point,
      area: point && areaOf(point),
    };
  });
  return { places, placeIds };
}
