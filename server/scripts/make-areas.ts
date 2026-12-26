// Remakes server/cities/kbh/areas.geojson (full, for placing events) and areas-simple.geojson (10 m, for the browser):
// Copenhagen's ten districts, with Nordhavn (a district quarter, postcode 2150) cut out of Østerbro as its own, and
// Frederiksberg, from Københavns Kommune's open WFS (hoaj/hvaskerder#67). In the order of their postcodes.
//   bun server/scripts/make-areas.ts
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MAPSHAPER = "mapshaper@0.8.14";
const WFS = "https://wfs-kbhkort.kk.dk/k101/ows?service=WFS&version=1.0.0&request=GetFeature&outputFormat=json";
/** The names the page shows, by the municipality's `bydel_nr`. */
const NAMES: Record<string, string> = {
  1: "Indre By", 2: "Østerbro", 3: "Nørrebro", 4: "Vesterbro/Kongens Enghave", 5: "Valby", 6: "Vanløse", 7: "Brønshøj-Husum", 8: "Bispebjerg",
  9: "Amager Øst", 10: "Amager Vest", frederiksberg: "Frederiksberg", nordhavn: "Nordhavn",
};
/** Each area's first postcode: the page lists them so. */
const POSTCODES: Record<string, string> = {
  1: "1000", 4: "1500", frederiksberg: "1800", 2: "2100", nordhavn: "2150", 3: "2200", 9: "2300", 10: "2300", 8: "2400", 5: "2500", 7: "2700", 6: "2720",
};
const ORDER = Object.keys(NAMES).sort((a, b) => POSTCODES[a]!.localeCompare(POSTCODES[b]!) || NAMES[a]!.localeCompare(NAMES[b]!, "da"));

type Ring = [number, number][];
type Feature = { type: "Feature"; properties: Record<string, unknown>; geometry: { type: "Polygon"; coordinates: Ring[] } | { type: "MultiPolygon"; coordinates: Ring[][] } };

const tmp = mkdtempSync(join(tmpdir(), "make-areas-"));
const data = join(import.meta.dir, "..", "cities", "kbh");

async function layer(query: string): Promise<{ features: Feature[]; [k: string]: unknown }> {
  const r = await fetch(`${WFS}&${query}`);
  if (!r.ok) throw new Error(`${query} answered ${r.status}`);
  return (await r.json()) as { features: Feature[] };
}

/** [west, south, east, north] of the largest part, so that Indre By is framed without its three sea forts. */
function frame(g: Feature["geometry"]): number[] {
  const outer = (g.type === "MultiPolygon" ? g.coordinates : [g.coordinates]).map((p) => p[0]!);
  const size = (ring: Ring) => Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length]![1] - ring[(i + 1) % ring.length]![0] * y, 0));
  const largest = outer.sort((a, b) => size(b) - size(a))[0]!;
  const xs = largest.map((p) => p[0]);
  const ys = largest.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

async function make(file: string, simplify: string[]) {
  const out = join(tmp, file);
  const p = Bun.spawnSync([
    "bunx", "--bun", MAPSHAPER, "-i", join(tmp, "districts.json"), join(tmp, "frederiksberg.json"), join(tmp, "nordhavn.json"), "combine-files", "snap", "snap-interval=2",
    "-erase", "target=districts", "source=nordhavn", "-merge-layers", "target=districts,frederiksberg,nordhavn", "force", "-proj", "from=EPSG:25832", "-clean", "gap-fill-area=100000m2", ...simplify,
    "-proj", "wgs84", "-o", out, "format=geojson", "precision=0.00001",
  ]);
  if (p.exitCode !== 0) throw new Error(p.stderr.toString());
  const { features } = (await Bun.file(out).json()) as { features: Feature[] };
  const areas = features
    .map((f) => {
      const id = f.properties.nordhavn ? "nordhavn" : f.properties.kommunekode === "0147" ? "frederiksberg" : String(f.properties.bydel_nr);
      return { type: "Feature", properties: { id, name: NAMES[id], postcode: POSTCODES[id], frame: frame(f.geometry) }, geometry: f.geometry };
    })
    .sort((a, b) => ORDER.indexOf(a.properties.id) - ORDER.indexOf(b.properties.id));
  if (areas.map((a) => a.properties.id).join() !== ORDER.join()) throw new Error(`unexpected areas: ${areas.map((a) => a.properties.id)}`);
  await Bun.write(join(data, file), `{"type":"FeatureCollection","features":[\n${areas.map((a) => JSON.stringify(a)).join(",\n")}\n]}\n`);
}

try {
  await Bun.write(join(tmp, "districts.json"), JSON.stringify(await layer("typeName=k101:bydel")));
  const nordhavn = await layer(`typeName=k101:kvarter&CQL_FILTER=${encodeURIComponent("kvarternavn='Nordhavn'")}`);
  if (nordhavn.features.length !== 1) throw new Error(`Nordhavn is ${nordhavn.features.length} quarters`);
  await Bun.write(join(tmp, "nordhavn.json"), JSON.stringify({ ...nordhavn, features: nordhavn.features.map((f) => ({ ...f, properties: { nordhavn: 1 } })) }));
  await Bun.write(join(tmp, "frederiksberg.json"), JSON.stringify(await layer(`typeName=k101:kommunegraense&CQL_FILTER=${encodeURIComponent("kommunekode='0147'")}`)));
  await make("areas.geojson", []);
  await make("areas-simple.geojson", ["-simplify", "dp", "interval=10", "keep-shapes", "-clean"]);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
