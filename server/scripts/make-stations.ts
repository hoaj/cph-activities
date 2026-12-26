// Remakes server/cities/kbh/stations.geojson and transit-lines.geojson: the S-train and Metro stations on the map, and their
// tracks, from OpenStreetMap (Overpass).
// An S-train station is OSM's station=light_rail with a Banedanmark code (railway:ref), which leaves out Hovedstadens
// Letbane; a Metro station is station=subway. One of each mode per name; an S-train and a Metro station of the same
// name within 400 m are one station with both. In the order of their names.
// The tracks are the ways of the S-train's routes (route=light_rail named "S-tog …") and the Metro's (route=subway),
// cut at the tiles' box, one line per mode, simplified at 5 m.
//   bun server/scripts/make-stations.ts
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** The map's tiles: south, west, north, east. */
const BOX = "55.58,12.42,55.75,12.77";
const QUERY = `[out:json][timeout:60];nwr["station"~"^(light_rail|subway)$"](${BOX});out center tags;`;
/** Each route, then its ways (not its stops and platforms), cut a little outside the box. */
const TRACKS = `[out:json][timeout:120];(rel["route"="light_rail"]["name"~"^S-tog"](${BOX});rel["route"="subway"](${BOX});)->.r;foreach.r->.one(way(r.one:"")->.w;.one out tags;.w out geom(55.57,12.40,55.76,12.79););`;
const MAPSHAPER = "mapshaper@0.8.14";
const data = join(import.meta.dir, "..", "cities", "kbh");

async function overpass(query: string): Promise<Element[]> {
  const r = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", body: new URLSearchParams({ data: query }), headers: { "User-Agent": "hvaskerder make-stations" } });
  if (!r.ok) throw new Error(`Overpass answered ${r.status}`);
  return (await r.json()).elements;
}

type Element = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; geometry?: ({ lat: number; lon: number } | null)[]; tags: Record<string, string> };
type Station = { name: string; s: boolean; m: boolean; lng: number; lat: number };

const elements = await overpass(QUERY);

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
await Bun.write(join(data, "stations.geojson"), `{"type":"FeatureCollection","features":[\n${features.map((f) => JSON.stringify(f)).join(",\n")}\n]}\n`);
console.log(`${features.length} stations: ${features.filter((f) => f.properties.mode !== "M").length} S-train, ${features.filter((f) => f.properties.mode !== "S").length} Metro`);

// the tracks: a way's geometry has a null where the box cuts it
let mode = "";
const seen = new Set<number>();
const tracks: { type: "Feature"; properties: { mode: string }; geometry: { type: "LineString"; coordinates: number[][] } }[] = [];
for (const e of await overpass(TRACKS)) {
  if (e.type === "relation") mode = e.tags.route === "subway" ? "M" : "S";
  else if (!seen.has(e.id)) {
    seen.add(e.id);
    let line: number[][] = [];
    for (const p of [...(e.geometry ?? []), null]) {
      if (p) line.push([p.lon, p.lat]);
      else (line.length > 1 && tracks.push({ type: "Feature", properties: { mode }, geometry: { type: "LineString", coordinates: line } }), (line = []));
    }
  }
}
const tmp = mkdtempSync(join(tmpdir(), "make-stations-"));
try {
  await Bun.write(join(tmp, "tracks.json"), JSON.stringify({ type: "FeatureCollection", features: tracks }));
  const out = join(tmp, "lines.json");
  const p = Bun.spawnSync(["bunx", "--bun", MAPSHAPER, "-i", join(tmp, "tracks.json"), "-dissolve", "mode", "-simplify", "interval=5", "no-repair", "-o", out, "format=geojson", "precision=0.00001"]);
  if (p.exitCode !== 0) throw new Error(p.stderr.toString());
  const lines = ((await Bun.file(out).json()) as { features: { properties: { mode: string } }[] }).features.sort((a, b) => b.properties.mode.localeCompare(a.properties.mode));
  await Bun.write(join(data, "transit-lines.geojson"), `{"type":"FeatureCollection","features":[\n${lines.map((f) => JSON.stringify(f)).join(",\n")}\n]}\n`);
  console.log(`tracks: ${tracks.length} pieces of ways, ${lines.map((f) => f.properties.mode).join(" and ")}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
