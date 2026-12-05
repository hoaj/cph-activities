// Remakes server/data/stations.geojson: the S-train and Metro stations on the map, from OpenStreetMap (Overpass).
// An S-train station is OSM's station=light_rail with a Banedanmark code (railway:ref), which leaves out Hovedstadens
// Letbane; a Metro station is station=subway. One of each mode per name; an S-train and a Metro station of the same
// name within 400 m are one station with both. In the order of their names.
//   bun server/scripts/make-stations.ts
import { join } from "node:path";

/** The map's tiles: south, west, north, east. */
const BOX = "55.58,12.42,55.75,12.77";
const QUERY = `[out:json][timeout:60];nwr["station"~"^(light_rail|subway)$"](${BOX});out center tags;`;

type Element = { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags: Record<string, string> };
type Station = { name: string; s: boolean; m: boolean; lng: number; lat: number };

const r = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", body: new URLSearchParams({ data: QUERY }), headers: { "User-Agent": "cph-activities make-stations" } });
if (!r.ok) throw new Error(`Overpass answered ${r.status}`);
const elements: Element[] = (await r.json()).elements;

const metres = (a: Station, b: Station) => Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180));
const stations: Station[] = [];
for (const e of elements) {
  const t = e.tags;
  const s = t.station === "light_rail" && !!t["railway:ref"];
  const m = t.station === "subway" && (t.railway === "station" || t.railway === "halt");
  if (!(s || m) || !t.name) continue;
  const here: Station = { name: t.name, s, m, lng: e.lon ?? e.center!.lon, lat: e.lat ?? e.center!.lat };
  const same = stations.find((o) => o.name === here.name && metres(o, here) < 400);
  if (same) (same.s ||= s), (same.m ||= m);
  else stations.push(here);
}
stations.sort((a, b) => a.name.localeCompare(b.name, "da") || a.lat - b.lat);

const round = (n: number) => Math.round(n * 1e5) / 1e5;
const features = stations.map(({ name, s, m, lng, lat }) => ({
  type: "Feature",
  properties: { name, mode: s && m ? "SM" : s ? "S" : "M" },
  geometry: { type: "Point", coordinates: [round(lng), round(lat)] },
}));
await Bun.write(join(import.meta.dir, "..", "data", "stations.geojson"), `{"type":"FeatureCollection","features":[\n${features.map((f) => JSON.stringify(f)).join(",\n")}\n]}\n`);
console.log(`${features.length} stations: ${features.filter((f) => f.properties.mode !== "M").length} S-train, ${features.filter((f) => f.properties.mode !== "S").length} Metro`);
