// The logo files and the picture of a shared link in server/public/, read once at startup (relative to this module, so it works from the image too).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { asset, type Asset } from "./assets";

const dir = join(import.meta.dir, "..", "public");
const load = (file: string, type: string): Asset => asset(new Uint8Array(readFileSync(join(dir, file))), type, "public, max-age=86400");

/** Public routes to their bytes and content type. */
export const ICON_ROUTES: Record<string, Asset> = {
  "/icon.svg": load("icon.svg", "image/svg+xml"),
  "/icon.png": load("icon-512.png", "image/png"),
  "/icon-192.png": load("icon-192.png", "image/png"),
  "/favicon.ico": load("favicon.ico", "image/x-icon"),
  "/og.png": load("og.png", "image/png"),
};
