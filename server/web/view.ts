/** What the live map (map.ts) and the picture before it (picture.ts) have in common: where it opens, and its pins. */
import { t } from "./i18n";
import { AREAS, type Place } from "./model";

export type Box = [number, number, number, number];
/** The box around the areas chosen; none chosen is the whole city. */
export const frameOf = (ids: string[]): Box => AREAS.filter((a) => !ids.length || ids.includes(a.id)).reduce<Box>((a, { frame: f }) => [Math.min(a[0], f[0]), Math.min(a[1], f[1]), Math.max(a[2], f[2]), Math.max(a[3], f[3])], [180, 90, -180, -90]);
export const CITY = frameOf([]);
/** What there are tiles for: west, south, east, north. Outside it the map is empty. */
export const BOX: Box = [12.42, 55.58, 12.77, 55.75];
/** Where a point is in the world's square, 0 to 1 each way (Web Mercator). */
export const mercator = (lng: number, lat: number) => ({ x: (lng + 180) / 360, y: (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2 });
export const square = ([w, s, e, n]: Box) => ({ a: mercator(w, n), b: mercator(e, s) });
/** Where a map is: what is in its middle. */
export interface View { center: [number, number]; zoom: number }
/** What each picture of the map shows, and the zoom it is made at (scripts/make-pictures.ts), near the ones its screens open at, so that its names are nearly their right size. A phone's map is tall and shows a little past the box. */
export const PICTURED: Record<"phone" | "desk", { zoom: number; box: Box }> = { phone: { zoom: 10.45, box: [BOX[0], BOX[1] - 0.03, BOX[2], BOX[3] + 0.03] }, desk: { zoom: 11.3, box: BOX } };

/** The page is dark, as the system is or by the visitor's choice (src/theme.ts). */
export const isDark = () => document.documentElement.dataset.theme === "dark";

export interface Padding { top: number; right: number; bottom: number; left: number }
export interface Pin { place: Place; n: number; on: boolean; color: string; now: boolean }
/** `onLocated`: the visitor's place was looked for; `denied`: they said no, and the map will not get it. `peek`: what a pin under the mouse shows of its place, before it is pressed; null, nothing. */
export interface Options { padding: () => Padding; onPin: (id: string) => void; onEmpty: () => void; onLocated: (denied: boolean) => void; peek: (id: string) => HTMLElement | null }

/** What the map is made with, beside its style. */
export const common = () => ({
  // a phone's map is a strip over the sheet: the city fits under the buttons only if the map may show more than the tiles
  maxBounds: matchMedia("(max-width: 760px)").matches ? [BOX[0] - 0.2, BOX[1] - 0.08, BOX[2] + 0.2, BOX[3] + 0.08] as Box : BOX,
  attributionControl: false as const, // index.html has ours
  dragRotate: false,
  pitchWithRotate: false,
  touchPitch: false,
  locale: { "Map.Title": t.mapTitle },
});

/** A place's button on the map, live or a picture. */
export function pinButton(id: string, o: Options): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  // MapLibre calls a marker that says nothing an image
  el.setAttribute("role", "button");
  el.dataset.place = id;
  el.addEventListener("click", (e) => (e.stopPropagation(), o.onPin(id)));
  return el;
}
/** As its events are now. */
export function dress(el: HTMLElement, { place, n, on, color, now }: Pin): void {
  el.classList.add("pin");
  el.classList.toggle("on", on);
  el.classList.toggle("now", now);
  el.style.setProperty("--c", color);
  el.setAttribute("aria-label", `${place.name || place.address || t.where}, ${t.pin(n)}`);
  el.style.zIndex = String(on ? 60 : Math.min(n, 40));
}
