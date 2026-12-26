// The logo files in server/public/ and each city's picture of a shared link, read once at startup (relative to this module, so it works from the image too).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CITY_IDS, type CityId } from "../../skills/cities";
import { asset, type Asset } from "./assets";

const load = (file: string, type: string, folder = "public"): Asset => asset(new Uint8Array(readFileSync(join(import.meta.dir, "..", folder, file))), type, "public, max-age=86400");

/** Public routes to their bytes and content type. */
export const ICON_ROUTES: Record<string, Asset> = {
  "/icon.svg": load("icon.svg", "image/svg+xml"),
  "/icon.png": load("icon-512.png", "image/png"),
  "/icon-192.png": load("icon-192.png", "image/png"),
  "/favicon.ico": load("favicon.ico", "image/x-icon"),
};

/** `/og.png` of each city: it says which. */
export const OG = Object.fromEntries(CITY_IDS.map((id) => [id, load("og.png", "image/png", join("cities", id, "pictures"))])) as Record<CityId, Asset>;
