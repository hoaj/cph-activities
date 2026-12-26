// One-off: draws a city's map to its pictures/, light and dark, which the page shows until the live map is there. Run it again when the
// map's look (web/maplibre.ts, web/map.ts), its areas, stations or tiles change. Needs the map data (get-map.ts).
// Uses the system Chrome headless (SITE_CLI_CHROME, else the macOS default), no dependency.
//   bun server/scripts/make-pictures.ts <city>
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cities, type City } from "../cities";
import { cityPage, sendMap } from "../src/site";

const city = (cities as Partial<Record<string, City>>)[process.argv[2] ?? ""];
if (!city) throw new Error(`usage: bun server/scripts/make-pictures.ts <${Object.keys(cities).join("|")}>`);
const drawn = { areas: "/areas.geojson", stations: "/stations.geojson", lines: "/lines.geojson" };
const { root } = cityPage(city, drawn, () => "").map;
const pictures = join(import.meta.dir, "..", "cities", city.id, "pictures");

const web = join(import.meta.dir, "..", "web");
const chrome = process.env.SITE_CLI_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const tmp = mkdtempSync(join(tmpdir(), "make-pictures-"));
const page = join(tmp, "page.ts");
// the whole box, at the zoom each is made at
writeFileSync(page, `
import maplibregl from ${JSON.stringify(Bun.resolveSync("maplibre-gl", web))};
import { style } from ${JSON.stringify(join(web, "maplibre.ts"))};
import { badge } from ${JSON.stringify(join(web, "map.ts"))};
import { PICTURED, square } from ${JSON.stringify(join(web, "view.ts"))};
await document.fonts.load("700 16px Inter");
for (const [size, { zoom, box: bounds }] of Object.entries(PICTURED)) for (const dark of [false, true]) {
  const name = size + (dark ? "-dark" : "");
  const { a, b } = square(bounds), world = 512 * 2 ** zoom;
  const box = document.createElement("div");
  box.style.cssText = \`width:\${Math.round((b.x - a.x) * world)}px;height:\${Math.round((b.y - a.y) * world)}px\`;
  document.body.append(box);
  const map = new maplibregl.Map({ container: box, style: style(dark), bounds, interactive: false, attributionControl: false, pixelRatio: 2, fadeDuration: 0, canvasContextAttributes: { preserveDrawingBuffer: true } });
  map.on("styleimagemissing", ({ id }) => /^(S|M|SM)(-dark)?$/.test(id) && map.addImage(id, badge(id), { pixelRatio: 2 }));
  await map.once("idle");
  const blob = await new Promise((done) => map.getCanvas().toBlob(done, "image/webp", 0.75));
  await fetch("/made/" + name, { method: "POST", body: blob });
  map.remove();
  box.remove();
}
await fetch("/done", { method: "POST" });
`);
const built = await Bun.build({ entrypoints: [page], target: "browser", publicPath: "/" });
const js = await built.outputs.find((o) => o.kind === "entry-point")!.text();
const inter = Bun.file(Bun.resolveSync("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2", web));
mkdirSync(pictures, { recursive: true });
const done = Promise.withResolvers<void>();
const server = Bun.serve({
  port: 0,
  async fetch(req) {
    const path = decodeURIComponent(new URL(req.url).pathname);
    if (path === "/page.js") return new Response(js, { headers: { "content-type": "text/javascript" } });
    if (path === "/inter.woff2") return new Response(inter);
    if (path.startsWith(`${root}/`)) return sendMap(join(import.meta.dir, "..", "map", city.id, path.slice(root.length + 1)));
    const of = (Object.keys(drawn) as (keyof typeof drawn)[]).find((k) => drawn[k] === path);
    if (of) return Response.json(city.drawn[of]);
    if (path.startsWith("/made/")) {
      const file = join(pictures, `${path.slice("/made/".length)}.webp`);
      console.log(file, await Bun.write(file, await req.arrayBuffer()));
    }
    if (path === "/done") done.resolve();
    return new Response(path === "/" ? `<!doctype html><html lang="da"><style>@font-face{font-family:Inter;font-weight:100 900;src:url(/inter.woff2)}body{margin:0}</style><body><script type="application/json" id="city">${JSON.stringify(cityPage(city, drawn, () => ""))}</script><script type="module" src="/page.js"></script>` : null, { headers: { "content-type": "text/html" } });
  },
});
const browser = Bun.spawn([chrome, "--headless=new", "--no-sandbox", "--no-first-run", `--user-data-dir=${join(tmp, "profile")}`, "--window-size=2200,2000", `http://localhost:${server.port}/`], { stdout: "ignore", stderr: "ignore" });
const late = setTimeout(() => done.reject(new Error("no pictures after 50 s")), 50_000);
try {
  await done.promise;
} finally {
  clearTimeout(late);
  browser.kill();
  await browser.exited;
  server.stop(true);
  rmSync(tmp, { recursive: true, force: true });
}
