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
}

const FONTS = ["inter", "space-grotesk"];
const FOREVER = "public, max-age=31536000, immutable";
/** Only its own files, so that a text from a source can never load or run anything. MapLibre's worker is a blob and it sets styles. */
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; worker-src blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
export const PAGE_HEADERS = { "content-security-policy": CSP, "referrer-policy": "strict-origin-when-cross-origin", "x-content-type-options": "nosniff" };

export async function buildSite(mapDir = join(import.meta.dir, "..", "map")): Promise<Site> {
  const web = join(import.meta.dir, "..", "web");
  const built = await Bun.build({ entrypoints: [join(web, "app.ts"), join(web, "style.css")], minify: true, external: ["/fonts/*"], publicPath: "/", naming: "assets/[name]-[hash].[ext]" });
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
  return { files, map };
}

/** The map's files never change under their tag. Bun answers Range itself. */
export const sendMap = (file: string): Response => new Response(Bun.file(file), { headers: { "cache-control": FOREVER } });
