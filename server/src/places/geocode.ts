/**
 * A point for a house: Nominatim, then Photon (hoaj/cph-activities#66). Both are asked once per house and the answer
 * is kept for good, as Nominatim's policy requires; it allows a scheduled job 4 requests a minute.
 */
import type { Point } from "../collect/types";
import { norm } from "../events/text";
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
  postcode: string;
}

/** "28-30" is number 28 and 30, "8 D" is 8D. A hit with no letter is the house a lettered one is part of; another letter is another house. */
const hasNumber = (hit: string, number: string, letter: string) =>
  [...hit.matchAll(/(\d+)\s?([A-Za-zÆØÅæøå])?(?![\p{L}\d])/gu)].some((m) => m[1] === number && (!letter || !m[2] || m[2].toUpperCase() === letter));
/** The same name, or the hit says more after it: "Nationalmuseet i København". Never less, which would be a street or a district. */
const sameName = (hit: string, asked: string) => hit === asked || hit.startsWith(`${asked} `);
const samePostcode = (hit: string, asked: string | undefined) => !hit || !asked || hit === asked;

/** Words that make another street of the one after them: "Gammel Kongevej" is no "Kongevej". */
// query.ts has already spelt out "Gl.", "Kgs." and "Skt.", and norm() has taken the periods
const PART_OF_STREET = new Set("gammel gamle ny nye nørre nordre søndre sønder vester vestre øster østre store lille sankt kongens dronningens prinsessens prins h c hc".split(" "));
/** A venue's name of one to three words before the street ("Restaurant Allegade 10"), none of them part of a street's name. */
const venueBefore = (asked: string, street: string): boolean => {
  if (!street || !asked.endsWith(` ${street}`)) return false;
  const before = asked.slice(0, -street.length - 1).split(" ");
  return before.length <= 3 && before.every((w) => !PART_OF_STREET.has(w));
};
/** The same street, or the one after a venue's name; then the postcode must be given and the same. */
const sameStreet = (q: PlaceQuery, h: Hit): boolean =>
  (norm(h.street) === q.name && samePostcode(h.postcode, q.postcode)) || (venueBefore(q.name, norm(h.street)) && !!q.postcode && h.postcode === q.postcode);

const fits = (q: PlaceQuery, h: Hit): boolean =>
  Number.isFinite(h.point.lat) && Number.isFinite(h.point.lng) && areaOf(h.point) !== null &&
  (q.kind === "address" ? hasNumber(h.number, q.number!, q.letter ?? "") && sameStreet(q, h) : sameName(norm(h.name), q.name));

/** Null when neither knows the house. Throws when one cannot be asked, so that nothing is kept for good. */
export async function geocode(q: PlaceQuery, f: typeof fetch = fetch): Promise<Found | null> {
  const n = new URLSearchParams({ q: q.text, format: "jsonv2", addressdetails: "1", limit: "5", countrycodes: "dk", viewbox: "12.43,55.74,12.66,55.60" });
  const nominatim: Hit[] = ((await json(`https://nominatim.openstreetmap.org/search?${n}`, f)) as any[]).map((r) => ({
    point: { lat: Number(r.lat), lng: Number(r.lon) }, name: r.name ?? "", street: r.address?.road ?? r.address?.square ?? r.address?.pedestrian ?? "", number: r.address?.house_number ?? "", postcode: r.address?.postcode ?? "",
  }));
  const first = nominatim.find((h) => fits(q, h));
  if (first) return { point: first.point, by: "nominatim" };
  const p = new URLSearchParams({ q: q.text, lat: "55.6761", lon: "12.5683", limit: "5" });
  const photon: Hit[] = ((await json(`https://photon.komoot.io/api/?${p}`, f)).features as any[]).map((r) => ({
    point: { lat: Number(r.geometry.coordinates[1]), lng: Number(r.geometry.coordinates[0]) }, name: r.properties.name ?? "", street: r.properties.street ?? "", number: r.properties.housenumber ?? "", postcode: r.properties.postcode ?? "",
  }));
  const second = photon.find((h) => fits(q, h));
  return second ? { point: second.point, by: "photon" } : null;
}
