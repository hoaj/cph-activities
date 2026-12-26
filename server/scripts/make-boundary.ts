// Remakes the areas of a city that is not divided, server/cities/<city>/areas.geojson (full, for placing events) and
// areas-simple.geojson (20 m, for the browser): its municipalities as one, by their coasts, from OpenStreetMap, which the
// page credits. Copenhagen's districts are made by make-areas.ts.
//   bun server/scripts/make-boundary.ts <city>
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CITIES, type CityId } from "../../skills/cities";
import { USER_AGENT } from "../src/places/geocode";

const MAPSHAPER = "mapshaper@0.8.14";
const id = process.argv[2] as CityId;
const city = CITIES[id];
if (!city) throw new Error(`usage: bun server/scripts/make-boundary.ts <${Object.keys(CITIES).join("|")}>`);
const dir = join(import.meta.dir, "..", "cities", id);

type Polygon = [number, number][][];
async function boundary(name: string): Promise<Polygon[]> {
  const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: name, format: "jsonv2", polygon_geojson: "1", countrycodes: "dk" })}`;
  const r = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!r.ok) throw new Error(`Nominatim answered ${r.status}`);
  const found = ((await r.json()) as any[]).filter((x) => x.type === "administrative" && x.name === name);
  if (found.length !== 1) throw new Error(`${name} is ${found.length} boundaries`);
  const { type, coordinates } = found[0].geojson;
  return type === "MultiPolygon" ? coordinates : [coordinates];
}

const coordinates: Polygon[] = [];
for (const name of city.municipalities) coordinates.push(...(await boundary(name)));
const [xs, ys] = [0, 1].map((i) => coordinates.flatMap((p) => p[0]!.map((at) => at[i]!))) as [number[], number[]];
const least = (n: number[]) => n.reduce((a, b) => Math.min(a, b)), most = (n: number[]) => n.reduce((a, b) => Math.max(a, b));
const postcode = [city.postcodes[0]!].flat()[0];
const properties = { id, name: city.name, postcode: String(postcode), frame: [least(xs), least(ys), most(xs), most(ys)] };

const tmp = mkdtempSync(join(tmpdir(), "make-boundary-"));
try {
  await Bun.write(join(tmp, "in.json"), JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties, geometry: { type: "MultiPolygon", coordinates } }] }));
  for (const [file, simplify] of [["areas.geojson", []], ["areas-simple.geojson", ["-simplify", "dp", "interval=20", "keep-shapes"]]] as const) {
    const p = Bun.spawnSync(["bunx", "--bun", MAPSHAPER, "-i", join(tmp, "in.json"), "-clean", ...simplify, "-o", join(tmp, file), "format=geojson", "precision=0.00001"]);
    if (p.exitCode !== 0) throw new Error(p.stderr.toString());
    const { features } = await Bun.file(join(tmp, file)).json();
    await Bun.write(join(dir, file), `{"type":"FeatureCollection","features":[\n${features.map((f: unknown) => JSON.stringify(f)).join(",\n")}\n]}\n`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
