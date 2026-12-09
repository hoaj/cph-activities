/** The website's files: the page in web/, bundled once at start, and the map data (data/map.json). */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tag } from "../data/map.json";
import { asset, type Asset } from "./assets";

export interface Site {
  /** By path. */
  files: Map<string, Asset>;
  /** By path, where the file is. Big, so they are read from the disk. */
  map: Map<string, string>;
  /** The page's own. */
  headers: Record<string, string>;
}

const FONTS = ["inter", "space-grotesk"];
const FOREVER = "public, max-age=31536000, immutable";
/** Where Mapbox's map is read from, as its docs list them for a Content-Security-Policy. */
const MAPBOX = "https://api.mapbox.com https://*.tiles.mapbox.com https://events.mapbox.com";
/** Cloudflare Web Analytics' beacon, and where it sends the page views (see app.ts). */
const INSIGHTS = { script: "https://static.cloudflareinsights.com", connect: "https://cloudflareinsights.com" };
/** Only its own files, so that a text from a source can never load or run anything, and Cloudflare's cookieless counter of page views; with a Mapbox token, its map's data too, and the WebAssembly its Standard style builds with (no `eval`). The map's worker is a blob and it sets styles. */
const pageHeaders = (mapbox: boolean) => ({
  "content-security-policy": `default-src 'none'; script-src 'self'${mapbox ? " 'wasm-unsafe-eval'" : ""} ${INSIGHTS.script}; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'${mapbox ? ` ${MAPBOX}` : ""} ${INSIGHTS.connect}; worker-src blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
});

/** `mapboxToken`: a public Mapbox token, put in the page, which then uses Mapbox's map; without one, ours. Each map is a chunk of its own, loaded only when it is used. */
export async function buildSite(mapDir = join(import.meta.dir, "..", "map"), mapboxToken = ""): Promise<Site> {
  const web = join(import.meta.dir, "..", "web");
  const built = await Bun.build({
    entrypoints: [join(web, "app.ts"), join(web, "style.css")], minify: true, splitting: true, external: ["/fonts/*"], publicPath: "/",
    naming: { entry: "assets/[name]-[hash].[ext]", chunk: "assets/[name]-[hash].[ext]", asset: "assets/[name]-[hash].[ext]" },
    define: { MAPBOX_TOKEN: JSON.stringify(mapboxToken) },
  });
  const files = new Map<string, Asset>();
  let html = readFileSync(join(web, "index.html"), "utf8");
  for (const out of built.outputs) {
    const path = "/" + out.path.replace(/^\.?\//, "");
    files.set(path, asset(new Uint8Array(await out.arrayBuffer()), out.type.split(";")[0]!, FOREVER));
    if (out.kind === "entry-point" || path.endsWith(".css")) html = html.replace(path.endsWith(".css") ? "./style.css" : "./app.ts", path);
  }
  for (const font of FONTS) files.set(`/fonts/${font}.woff2`, asset(new Uint8Array(readFileSync(Bun.resolveSync(`@fontsource-variable/${font}/files/${font}-latin-wght-normal.woff2`, web))), "font/woff2", "public, max-age=2592000"));
  files.set("/", asset(html, "text/html; charset=utf-8", "no-cache"));
  const map = new Map<string, string>();
  for (const f of readdirSync(mapDir, { recursive: true, withFileTypes: true })) {
    if (f.isFile()) map.set(`/map/${tag}/${join(f.parentPath, f.name).slice(mapDir.length + 1)}`, join(f.parentPath, f.name));
  }
  return { files, map, headers: pageHeaders(mapboxToken !== "") };
}

/** The map's files never change under their tag. Bun answers Range itself. */
export const sendMap = (file: string): Response => new Response(Bun.file(file), { headers: { "cache-control": FOREVER } });
