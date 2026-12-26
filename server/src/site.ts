/** The website's files: the page in web/, bundled once at start and the same for every city, and what is each city's own (cities/): its words, map and pictures. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { CityId } from "../../skills/cities";
import { cities, originOf, type City } from "../cities";
import type { CityPage } from "../web/city";
import { da } from "../web/i18n";
import type { Box } from "../web/view";
import { asset, type Asset } from "./assets";
import { THEME_CSP, THEME_SCRIPT } from "./theme";

export interface Site {
  /** Each city's page. */
  pages: Record<CityId, Asset>;
  /** By path. */
  files: Map<string, Asset>;
  /** By path, where the file is. Big, so they are read from the disk. */
  map: Map<string, string>;
  /** The page's own. */
  headers: Record<string, string>;
}

const FONTS = ["inter", "space-grotesk"];
const FOREVER = "public, max-age=31536000, immutable";
/** Cloudflare Web Analytics' beacon, and where it sends the page views (see app.ts). */
const INSIGHTS = { script: "https://static.cloudflareinsights.com", connect: "https://cloudflareinsights.com" };
/** Only its own files and the theme's script in its head, so that a text from a source can never load or run anything, and Cloudflare's cookieless counter of page views. The map's worker is a blob and it sets styles. */
const HEADERS = {
  "content-security-policy": `default-src 'none'; script-src 'self' ${THEME_CSP} ${INSIGHTS.script}; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' ${INSIGHTS.connect}; worker-src blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
};

const rootOf = (city: City): string => `/map/${city.map.tag}`;

/** What the page's code gets of its city. `drawn`: where the files of what is drawn over the map are; `picture`: where one of its pictures is. */
export function cityPage(city: City, drawn: Record<keyof City["drawn"], string>, picture: (name: string) => string): CityPage {
  const areas = city.drawn.areas.features.map((f) => ({ id: f.properties.id as string, name: f.properties.name as string, frame: f.properties.frame as Box }));
  const pictureOf = (size: "phone" | "desk") => ({ zoom: city.zooms[size], light: picture(`${size}.webp`), dark: picture(`${size}-dark.webp`) });
  return {
    id: city.id,
    cities: Object.values(cities).map((c) => ({ id: c.id, name: { da: c.words.da.name, en: c.words.en.name }, url: `${originOf(c)}/` })),
    words: city.words,
    areas: areas.length > 1 ? areas : [],
    frame: city.frame ?? areas.reduce<Box>((a, { frame: f }) => [Math.min(a[0], f[0]), Math.min(a[1], f[1]), Math.max(a[2], f[2]), Math.max(a[3], f[3])], [180, 90, -180, -90]),
    box: city.map.box as Box,
    map: { root: rootOf(city), tiles: city.map.tiles, ...drawn },
    pictures: { phone: pictureOf("phone"), desk: pictureOf("desk") },
    oldNames: city.oldNames,
  };
}

/** The page in Danish for one city. Its words are ours (cities/), so they are written as they are. */
export function filled(html: string, city: City, page: string): string {
  const words = city.words.da;
  const [origin, title, description] = [originOf(city), da.title(words), da.description(words)];
  const into: Record<string, string> = {
    origin, title, description,
    credit: words.credit ? ` · <span data-t="mapCredit">${words.credit}</span>` : "",
    city: page.replaceAll("<", "\\u003c"),
    ld: JSON.stringify({ "@context": "https://schema.org", "@type": "WebSite", name: "hvaskerder", url: `${origin}/`, description, inLanguage: ["da", "en"] }),
  };
  return html.replace(/\{\{(\w+)\}\}/g, (_, name: string) => into[name]!);
}

/** The map is a chunk of its own, so that the page is there before it; naming it in the page's head only made the page itself later. */
export async function buildSite(mapDir = join(import.meta.dir, "..", "map")): Promise<Site> {
  const web = join(import.meta.dir, "..", "web");
  const built = await Bun.build({
    entrypoints: [join(web, "app.ts"), join(web, "style.css")], minify: true, splitting: true, external: ["/fonts/*"], publicPath: "/",
    naming: { entry: "assets/[name]-[hash].[ext]", chunk: "assets/[name]-[hash].[ext]", asset: "assets/[name]-[hash].[ext]" },
  });
  const files = new Map<string, Asset>();
  let html = readFileSync(join(web, "index.html"), "utf8").replace("<!--theme-->", () => THEME_SCRIPT);
  for (const out of built.outputs) {
    const path = "/" + out.path.replace(/^\.?\//, "");
    files.set(path, asset(new Uint8Array(await out.arrayBuffer()), out.type.split(";")[0]!, FOREVER));
    if (out.kind === "entry-point" || path.endsWith(".css")) html = html.replace(path.endsWith(".css") ? "./style.css" : "./app.ts", path);
  }
  for (const font of FONTS) files.set(`/fonts/${font}.woff2`, asset(new Uint8Array(readFileSync(Bun.resolveSync(`@fontsource-variable/${font}/files/${font}-latin-wght-normal.woff2`, web))), "font/woff2", "public, max-age=2592000"));
  const map = new Map<string, string>();
  const keep = (name: string, type: string, content: string | Uint8Array<ArrayBuffer>): string => {
    const [base, ext] = name.split(".");
    const path = `/assets/${base}-${new Bun.CryptoHasher("sha256").update(content).digest("hex").slice(0, 8)}.${ext}`;
    files.set(path, asset(content, type, FOREVER));
    return path;
  };
  const pages = Object.fromEntries(Object.values(cities).map((city) => {
    const dir = join(mapDir, city.id);
    for (const f of readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (f.isFile()) map.set(`${rootOf(city)}/${join(f.parentPath, f.name).slice(dir.length + 1)}`, join(f.parentPath, f.name));
    }
    const picture = (name: string) => keep(name, "image/webp", new Uint8Array(readFileSync(join(import.meta.dir, "..", "cities", city.id, "pictures", name))));
    const drawn = (what: keyof City["drawn"]) => keep(`${what}.geojson`, "application/geo+json", JSON.stringify(city.drawn[what]));
    const page = cityPage(city, { areas: drawn("areas"), stations: drawn("stations"), lines: drawn("lines") }, picture);
    return [city.id, asset(filled(html, city, JSON.stringify(page)), "text/html; charset=utf-8", "no-cache")];
  })) as Site["pages"];
  return { pages, files, map, headers: HEADERS };
}

/** The map's files never change under their tag. Bun answers Range itself. */
export const sendMap = (file: string): Response => new Response(Bun.file(file), { headers: { "cache-control": FOREVER } });
