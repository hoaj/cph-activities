/**
 * Places: where each event is held (hoaj/cph-activities#70, #88). A row's point is its source's own, else the
 * hand-made table's, else what the store has for its house. `findPlaces` fills the store.
 */
import { readFileSync } from "node:fs";
import { PAGED } from "../collect/pages";
import type { Point, Source } from "../collect/types";
import { toEvents, type Event, type Row } from "../events";
import { HOUSE_METRES, metres } from "../events/merge";
import { inScope } from "../events/scope";
import type { Log } from "../log";
import type { Store } from "../store";
import { areaOf, type AreaId } from "./areas";
import { geocode, type Found } from "./geocode";
import { maySend, nameQuery, placeQuery, readAddress, type PlaceQuery } from "./query";

interface Entry {
  key: string;
  /** Only for this source's rows: a name that another house has too. */
  source?: Source;
  lat?: number;
  lng?: number;
  /** Instead of a point: why it has none (several branches, no fixed place, no address to be found). */
  none?: string;
}
/** Houses the geocoders do not know or get wrong, and the fixed venues. Checked by hand. */
const TABLE = new Map<string, Point | null>(
  (JSON.parse(readFileSync(new URL("../../data/places.json", import.meta.url), "utf8")) as Entry[]).map((p) => [`${p.source ?? ""} ${p.key}`, p.none ? null : { lat: p.lat!, lng: p.lng! }]),
);
/** Null when the table says that it has no point: it is not asked for either. */
export const inTable = (row: Row, q: PlaceQuery): Point | null | undefined => {
  const own = TABLE.get(`${row.source} ${q.key}`);
  return own === undefined ? TABLE.get(` ${q.key}`) : own;
};

/** The rows with the point of their house, where their source gives none. */
export function placed(rows: Row[], known: Map<string, Point | null>): Row[] {
  return rows.map((r) => {
    if (ownPoint(r)) return r;
    const q = placeQuery(r);
    const table = q ? inTable(r, q) : null;
    const point = (table === undefined ? known.get(q!.key) : table) ?? null;
    return point || r.point ? { ...r, point } : r;
  });
}
/** A source's point outside the two municipalities is none: the map cannot be moved there. */
const ownPoint = (r: Row): boolean => !!r.point && areaOf(r.point) !== null;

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
  /** Waits until the geocoders may be asked again. */
  pause: () => Promise<void>;
  /** Houses that could not be asked for, kept from one looking to the next: they come last. */
  failed?: Set<string>;
  stopped?: () => boolean;
}
/** So many houses in a row that could not be asked for end the looking: the geocoder is down, not the house odd. */
const FAILURES = 3;

/**
 * Finds a point for every house of a row in scope that has none: another row's own point there, else the geocoders.
 * A house that cannot be asked for is passed over until the next time; three in a row throw.
 */
export async function findPlaces(store: Store, from: string, log: Log, o: FindOptions): Promise<void> {
  const at = () => new Date((o.now ?? Date.now)()).toISOString();
  const rows = store.rowsFrom(from);
  const known = store.places();
  const own = new Map<string, Point[]>();
  for (const r of rows) {
    if (!r.point || areaOf(r.point) === null) continue;
    for (const key of new Set([placeQuery(r)?.key, r.venue ? nameQuery(r.venue)?.key : undefined])) if (key) own.set(key, [...(own.get(key) ?? []), r.point]);
  }
  const missing = new Map<string, { q: PlaceQuery; send: boolean }>();
  for (const r of rows) {
    // a row whose page is still to be read may get its point or its address from it
    const waits = (PAGED as readonly Source[]).includes(r.source) && !r.pageRead;
    const q = ownPoint(r) || waits || !inScope(r) ? null : placeQuery(r);
    // of a house that several rows are of, a row whose text may be sent
    if (q && inTable(r, q) === undefined && !known.get(q.key) && !missing.get(q.key)?.send) missing.set(q.key, { q, send: maySend(r) });
  }
  let failures = 0;
  const failed = o.failed ?? new Set<string>();
  for (const { q, send } of [...missing.values()].sort((a, b) => Number(failed.has(a.q.key)) - Number(failed.has(b.q.key)))) {
    const points = own.get(q.key);
    const point = points && middle(points);
    // a name is one house only when its points are together: "Operaen" is two. An address is, but for a point that is off.
    const near = (p: Point) => metres(p, point!) <= (q.kind === "address" ? HOUSE_METRES : ONE_HOUSE_METRES);
    if (point && (q.kind === "address" ? points.filter(near).length * 2 > points.length : points.every(near))) {
      store.savePlace(q.key, q.text, point, "own", at());
      continue;
    }
    if (!send || known.has(q.key)) continue; // an organiser's own text, or asked before and nobody knew
    await o.pause();
    if (o.stopped?.()) return;
    try {
      const found = await (o.geocode ?? geocode)(q);
      store.savePlace(q.key, q.text, found?.point ?? null, found?.by ?? "none", at());
      log(found ? "place_found" : "place_missed", { key: q.key, text: q.text, ...(found && { by: found.by }) });
      failures = 0;
      failed.delete(q.key);
    } catch (e) {
      failed.add(q.key);
      log("place_failed", { key: q.key, message: (e as Error).message.slice(0, 200) });
      if (++failures === FAILURES) throw e;
    }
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
  /** Its house's. Of one day: another day's rows may say more of the same house. */
  id: string;
  name: string;
  address: string | null;
  point: Point | null;
  area: AreaId | null;
}

/** Two places of one name this far apart are two. */
const ONE_PLACE_METRES = 300;
/** Which area a postcode is, where it is one: for a place with an address and no point. */
const areaOfPostcode = (postcode: string | undefined): AreaId | null =>
  !postcode ? null : /^(?:1[89]|20)\d\d$/.test(postcode) && postcode <= "2000" ? "frederiksberg" : ({ "2150": "nordhavn", "2500": "5", "2700": "7", "2720": "6" }[postcode] ?? null);

/** The places of a day's events, and for each event the id of its own; null when its rows say nothing of where it is. */
export function placesOf(events: Event[]): { places: Place[]; placeIds: (string | null)[] } {
  const parent = events.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  const join = (i: number, j: number) => void (parent[Math.max(root(i), root(j))] = Math.min(root(i), root(j)));
  const at = events.map((e) => {
    // each row's address is read as its own source writes them
    const read = e.rows.map(readAddress).find((a) => a !== null);
    return { address: read?.q ?? null, text: read?.text ?? null, name: e.venue ? nameQuery(e.venue) : nameQuery(e.address ?? ""), point: e.point };
  });
  const by = (key: (a: (typeof at)[number]) => string | undefined) => {
    const groups = new Map<string, number[]>();
    at.forEach((a, i) => {
      const k = key(a);
      if (k !== undefined) groups.set(k, [...(groups.get(k) ?? []), i]);
    });
    return groups.values();
  };
  const near = (i: number, j: number, m: number) => metres(at[i]!.point!, at[j]!.point!) <= m;
  /** Those with a point are joined when near; one without is there too, when there is only one such place. */
  const joinAll = (same: number[], within: number, pointless: (i: number) => boolean) => {
    const placed = same.filter((i) => at[i]!.point);
    for (const i of placed) for (const j of placed) if (i < j && near(i, j, within)) join(i, j);
    const one = new Set(placed.map(root)).size <= 1;
    const without = same.filter((i) => !at[i]!.point && pointless(i));
    for (const i of without) join(i, one ? (placed[0] ?? without[0]!) : without[0]!);
  };
  for (const same of by((a) => a.address?.key)) joinAll(same, HOUSE_METRES, () => true);
  // an address that is another's says that the name is another house's
  for (const same of by((a) => a.name?.key)) joinAll(same, ONE_PLACE_METRES, (i) => !at[i]!.address);
  for (const same of by((a) => (a.point && !a.address && !a.name ? pin(a.point) : undefined))) joinAll(same, ONE_PLACE_METRES, () => true);

  const groups = new Map<number, number[]>();
  at.forEach((a, i) => (a.address || a.name || a.point) && groups.set(root(i), [...(groups.get(root(i)) ?? []), i]));
  const most = (of: number[], key: (i: number) => string): number | undefined => {
    const n = new Map<string, number>();
    for (const i of of) n.set(key(i), (n.get(key(i)) ?? 0) + 1);
    return of.toSorted((a, b) => n.get(key(b))! - n.get(key(a))! || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))[0];
  };
  const placeIds: (string | null)[] = events.map(() => null);
  const found = [...groups.values()].map((group) => {
    const points = group.flatMap((i) => at[i]!.point ?? []).sort((a, b) => a.lat - b.lat || a.lng - b.lng);
    const point = points.length ? middle(points) : null;
    const address = most(group.filter((i) => at[i]!.address), (i) => at[i]!.address!.key);
    const named = most(group.filter((i) => at[i]!.name), (i) => at[i]!.name!.key);
    const id = address !== undefined ? at[address]!.address!.key : named !== undefined ? at[named]!.name!.key : `p:${pin(point!)}`;
    const texts = group.flatMap((i) => events[i]!.venue ?? events[i]!.address ?? []).sort();
    const name = named !== undefined ? at[named]!.name!.text : (texts[0] ?? "");
    const full = address === undefined ? null : group.filter((i) => at[i]!.address?.key === id).map((i) => at[i]!.text!).sort()[0]!;
    return { group, place: { id, name, address: full, point, area: point ? areaOf(point) : address === undefined ? null : areaOfPostcode(at[address]!.address!.postcode) } satisfies Place };
  });
  // two houses of one name or address on one day: the point says which
  const count = new Map<string, number>();
  for (const { place } of found) count.set(place.id, (count.get(place.id) ?? 0) + 1);
  const places = found.map(({ group, place }): Place => {
    const id = count.get(place.id)! > 1 && place.point ? `${place.id}@${pin(place.point)}` : place.id;
    for (const i of group) placeIds[i] = id;
    return { ...place, id };
  });
  return { places, placeIds };
}
const pin = (p: Point): string => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
