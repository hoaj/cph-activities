/**
 * A point for a house: Nominatim, then Photon (hoaj/cph-activities#66). Both are asked once per house and the answer
 * is kept for good, as Nominatim's policy requires; it allows a scheduled job 4 requests a minute.
 */
import type { Point } from "../collect/types";
import { containsWords, norm } from "../events/text";
import { areaOf } from "./areas";
import type { PlaceQuery } from "./query";

export interface Found {
  point: Point;
  by: "nominatim" | "photon";
}

export const USER_AGENT = "cph-activities/1.0 (+https://github.com/hoaj/cph-activities)";
const TIMEOUT_MS = 20_000;

async function json(url: string, f: typeof fetch): Promise<any> {
  const res = await f(url, { headers: { "user-agent": USER_AGENT, accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}

interface Hit {
  point: Point;
  name: string;
  street: string;
  number: string;
}

/** "28-30" and "8 D" are number 28, 30 and 8. */
const hasNumber = (hit: string, number: string) => ([...hit.matchAll(/\d+/g)].some((m) => m[0] === number));
/** The same name, or one names the other whole: "Nationalmuseet" and "Nationalmuseet i København". */
const sameName = (a: string, b: string) => a !== "" && b !== "" && (a === b || containsWords(a, b) || containsWords(b, a));

const fits = (q: PlaceQuery, h: Hit): boolean =>
  Number.isFinite(h.point.lat) && Number.isFinite(h.point.lng) && areaOf(h.point) !== null &&
  (q.kind === "address" ? hasNumber(h.number, q.number!) && norm(h.street) === q.name : sameName(norm(h.name), q.name));

/** Null when neither knows the house. Throws when one cannot be asked, so that nothing is kept for good. */
export async function geocode(q: PlaceQuery, f: typeof fetch = fetch): Promise<Found | null> {
  const n = new URLSearchParams({ q: q.text, format: "jsonv2", addressdetails: "1", limit: "5", countrycodes: "dk", viewbox: "12.43,55.74,12.66,55.60" });
  const nominatim: Hit[] = ((await json(`https://nominatim.openstreetmap.org/search?${n}`, f)) as any[]).map((r) => ({
    point: { lat: Number(r.lat), lng: Number(r.lon) }, name: r.name ?? "", street: r.address?.road ?? r.address?.square ?? r.address?.pedestrian ?? "", number: r.address?.house_number ?? "",
  }));
  const first = nominatim.find((h) => fits(q, h));
  if (first) return { point: first.point, by: "nominatim" };
  const p = new URLSearchParams({ q: q.text, lat: "55.6761", lon: "12.5683", limit: "5" });
  const photon: Hit[] = ((await json(`https://photon.komoot.io/api/?${p}`, f)).features as any[]).map((r) => ({
    point: { lat: Number(r.geometry.coordinates[1]), lng: Number(r.geometry.coordinates[0]) }, name: r.properties.name ?? "", street: r.properties.street ?? "", number: r.properties.housenumber ?? "",
  }));
  const second = photon.find((h) => fits(q, h));
  return second ? { point: second.point, by: "photon" } : null;
}
