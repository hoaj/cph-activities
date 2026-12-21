/** What is on the map (maplibre.ts): the areas, the stations, the pins and the card at a pin. */
import type maplibregl from "maplibre-gl";
import type { LayerSpecification } from "maplibre-gl";
import areas from "../data/areas-simple.geojson" with { type: "json" };
import stations from "../data/stations.geojson" with { type: "json" };
import lines from "../data/transit-lines.geojson" with { type: "json" };
import { t } from "./i18n";
import { AREAS, type Place } from "./model";

type Box = [number, number, number, number];
/** The box around the areas chosen; none chosen is the whole city. */
const frameOf = (ids: string[]): Box => AREAS.filter((a) => !ids.length || ids.includes(a.id)).reduce<Box>((a, { frame: f }) => [Math.min(a[0], f[0]), Math.min(a[1], f[1]), Math.max(a[2], f[2]), Math.max(a[3], f[3])], [180, 90, -180, -90]);
const CITY = frameOf([]);
/** What there are tiles for: west, south, east, north. Outside it the map is empty. */
const BOX: Box = [12.42, 55.58, 12.77, 55.75];
const CARD = 520;
/** Between the pin and the card. */
const GAP = 20;
const still = matchMedia("(prefers-reduced-motion: reduce)");
/** A move's time, none when the visitor asks for less motion. */
const ms = (n: number): number => (still.matches ? 0 : n);
/** A mouse, which can point at a pin before it presses it; not a finger. */
const pointer = matchMedia("(hover: hover) and (pointer: fine)");

/** The S-train's and the Metro's colours, for their stations and lines; quieter than the events' pins. */
const LINE: Record<string, string> = { S: "#c0392b", M: "#475569" };
/** A station's badge by its mode: a white disc with a thin ring and its letter, side by side at a station of both. */
function badge(mode: string): ImageData {
  const d = 26; // 13 px at pixelRatio 2
  const c = document.createElement("canvas");
  c.width = d * mode.length + 2 * (mode.length - 1);
  c.height = d;
  const g = c.getContext("2d")!;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "700 16px Inter, system-ui, sans-serif";
  g.lineWidth = 2.5;
  [...mode].forEach((letter, i) => {
    const x = d / 2 + i * (d + 2);
    g.beginPath(), g.arc(x, d / 2, d / 2 - 1.5, 0, 2 * Math.PI);
    g.fillStyle = "#ffffff";
    g.fill();
    g.strokeStyle = g.fillStyle = LINE[letter]!;
    g.stroke();
    g.fillText(letter, x, d / 2 + 1);
  });
  return g.getImageData(0, 0, c.width, c.height);
}

/** Each area's name, in the middle of its frame. */
const names = { type: "FeatureCollection", features: AREAS.map(({ name, frame: [w, s, e, n] }) => ({ type: "Feature", properties: { name }, geometry: { type: "Point", coordinates: [(w + e) / 2, (s + n) / 2] } })) };
export const SOURCES = { names: { type: "geojson", data: names as any }, areas: { type: "geojson", data: areas as any }, stations: { type: "geojson", data: stations as any }, lines: { type: "geojson", data: lines as any } } as const;
/** The S-train's and the Metro's tracks, thin and under the base map's labels; the Metro's dashed, as it runs underground. */
export const TRACKS = ["S", "M"].map((mode): LayerSpecification => ({
  id: `lines-${mode}`, type: "line", source: "lines", filter: ["==", ["get", "mode"], mode], layout: { "line-join": "round" },
  paint: { "line-color": LINE[mode]!, "line-opacity": 0.4, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1, 16, 2.5], ...(mode === "M" && { "line-dasharray": [3, 2] }) },
}));
/** The one font on the map, which its own glyphs have. */
export const FONT = ["Noto Sans Medium"];
/** Over the base map's labels: the areas and, zoomed out, their names, the chosen one, and the S-train and Metro stations, with their names when zoomed in. */
export const OVER: LayerSpecification[] = [
  { id: "areas", type: "line", source: "areas", paint: { "line-color": "#16142b", "line-opacity": 0.22, "line-width": 1 } },
  {
    id: "names", type: "symbol", source: "names", maxzoom: 12.5,
    layout: { "text-field": ["get", "name"], "text-font": FONT, "text-size": 12, "text-transform": "uppercase", "text-letter-spacing": 0.1, "text-max-width": 8 },
    paint: { "text-color": "#6b7080", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
  },
  { id: "area", type: "line", source: "areas", filter: ["==", ["get", "id"], ""], paint: { "line-color": "#ff5a4e", "line-width": 2.5 } },
  {
    id: "stations", type: "symbol", source: "stations", minzoom: 11,
    layout: {
      "icon-image": ["get", "mode"], "icon-size": ["interpolate", ["linear"], ["zoom"], 11, 0.7, 14, 1], "icon-allow-overlap": true,
      "text-field": ["step", ["zoom"], "", 13, ["get", "name"]], "text-font": FONT, "text-size": 11,
      "text-anchor": "top", "text-offset": [0, 0.8], "text-optional": true,
    },
    paint: { "text-color": "#5b6779", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
  },
];

interface Padding { top: number; right: number; bottom: number; left: number }
interface Pin { place: Place; n: number; on: boolean; color: string; now: boolean }
/** `onLocated`: the visitor's place was looked for; `denied`: they said no, and the map will not get it. `peek`: what a pin under the mouse shows of its place, before it is pressed; null, nothing. */
export interface Options { padding: () => Padding; onPin: (id: string) => void; onEmpty: () => void; onLocated: (denied: boolean) => void; peek: (id: string) => HTMLElement | null }

/** What the map is made with, beside its style. */
export const common = (o: Options) => ({
  bounds: CITY,
  fitBoundsOptions: { padding: o.padding() },
  // a phone's map is a strip over the sheet: the city fits under the buttons only if the map may show more than the tiles
  maxBounds: matchMedia("(max-width: 760px)").matches ? [BOX[0] - 0.2, BOX[1] - 0.08, BOX[2] + 0.2, BOX[3] + 0.08] as Box : BOX,
  attributionControl: false as const, // index.html has ours
  dragRotate: false,
  pitchWithRotate: false,
  touchPitch: false,
  locale: { "Map.Title": t.mapTitle },
});

/** The pins, the card and the moves. `lib` is given, so that this file is not what loads it. */
export function wire(lib: typeof maplibregl, map: maplibregl.Map, container: HTMLElement, o: Options) {
  map.touchZoomRotate.disableRotation();
  map.on("styleimagemissing", ({ id }) => /^(S|M|SM)$/.test(id) && map.addImage(id, badge(id), { pixelRatio: 2 }));
  // where the visitor is: asked for only when the round button over the map is pressed (the control's own is hidden); outside the tiles the map stays where it is
  const geolocate = new lib.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, fitBoundsOptions: { maxZoom: 15 }, showAccuracyCircle: false });
  map.addControl(geolocate, "top-right");
  for (const type of ["geolocate", "outofmaxbounds", "error"]) geolocate.on(type, (e: { code?: number }) => o.onLocated(e.code === 1));
  map.keyboard.disableRotation();
  map.on("click", o.onEmpty);
  let outlined: string[] = [];
  let ready = false;
  const outline = () => ready && map.setFilter("area", ["in", ["get", "id"], ["literal", outlined]]);
  map.once("load", () => ((ready = true), outline()));

  const markers = new Map<string, maplibregl.Marker>();
  let popup: maplibregl.Popup | null = null;
  /** The place under the mouse, and what it shows of it. */
  let peeked: { id: string; popup: maplibregl.Popup } | null = null;
  const unpeek = () => (peeked?.popup.remove(), (peeked = null));
  /** While the map moves to the pressed place the card keeps its full height; it is fitted when the map stops. */
  let flying = false;
  map.on("moveend", () => ((flying = false), fit()));
  map.on("resize", fit);
  // zoomed out the pins are dots, so that many places close together do not crowd the map; zoomed in they are pins
  const scale = () => (container.dataset.zoom = map.getZoom() < 11 ? "far" : map.getZoom() < 13.5 ? "mid" : "near");
  map.on("zoom", scale);
  scale();
  /** Always right over its pin, in the middle, however the map moves, and no higher than the room there. */
  function fit(): void {
    if (!popup) return;
    const { y } = map.project(popup.getLngLat());
    container.style.setProperty("--card", `${flying ? CARD : Math.max(160, Math.min(CARD, y - GAP - 8))}px`);
  }
  return {
    pins(pins: Pin[]): void {
      const ids = new Set(pins.map((p) => p.place.id));
      for (const [id, m] of markers) if (!ids.has(id)) (m.remove(), markers.delete(id));
      if (peeked && !ids.has(peeked.id)) unpeek();
      for (const { place, n, on, color, now } of pins) {
        const { lng, lat } = place.point!;
        let m = markers.get(place.id);
        if (!m) {
          const el = document.createElement("button");
          el.type = "button";
          el.dataset.place = place.id;
          el.addEventListener("click", (e) => (e.stopPropagation(), unpeek(), o.onPin(place.id)));
          el.addEventListener("mouseenter", () => {
            const content = pointer.matches && !el.classList.contains("on") ? o.peek(place.id) : null;
            unpeek();
            if (content) peeked = { id: place.id, popup: new lib.Popup({ closeButton: false, closeOnClick: false, focusAfterOpen: false, className: "peek", maxWidth: "280px", offset: 16, anchor: "bottom" }).setDOMContent(content).setLngLat(markers.get(place.id)!.getLngLat()).addTo(map) };
          });
          el.addEventListener("mouseleave", () => peeked?.id === place.id && unpeek());
          m = new lib.Marker({ element: el }).setLngLat([lng, lat]).addTo(map);
          markers.set(place.id, m);
        }
        const el = m.setLngLat([lng, lat]).getElement();
        el.classList.add("pin");
        el.classList.toggle("on", on);
        el.classList.toggle("now", now);
        el.style.setProperty("--c", color);
        el.setAttribute("aria-label", `${place.name || place.address || t.where}, ${t.pin(n)}`);
        el.style.zIndex = String(on ? 60 : Math.min(n, 40));
      }
    },
    /** The card at a pin, or none. */
    card(content: HTMLElement | null, place?: Place): void {
      popup?.remove();
      popup = null;
      if (!content || !place?.point) return;
      popup = new lib.Popup({ closeButton: false, closeOnClick: false, focusAfterOpen: false, maxWidth: "none", offset: GAP, anchor: "bottom" }).setDOMContent(content).setLngLat(place.point).addTo(map);
      fit();
    },
    /** Moves the place to the middle of what is seen of the map; `down`: so far below it, for the card above the pin. */
    show(place: Place, closer: boolean, down: number): void {
      const p = o.padding();
      const offset: [number, number] = [0, down + (p.top - p.bottom) / 2];
      flying = !still.matches;
      fit();
      map.easeTo({ center: place.point!, zoom: Math.max(map.getZoom(), closer ? 14 : 0), offset, duration: ms(350) });
    },
    /** To its box; `grown`: the box grew down by so much, and what was on the map stays where it was. */
    resize(grown = 0): void {
      map.resize();
      // not while it eases somewhere: a pan would stop it half way
      if (grown && !map.isEasing()) map.panBy([0, grown / 2], { duration: 0 });
      // drawn at once: a map made another size is blank, grey, until it is drawn, which it would do a frame later.
      map.redraw();
    },
    /** Looks for where the visitor is; false: the map is not ready to. */
    locate: (): boolean => geolocate.trigger(),
    areas(ids: string[]): void {
      outlined = ids;
      outline();
      map.fitBounds(frameOf(ids), { padding: o.padding(), duration: ms(400) });
    },
  };
}
export type CityMap = ReturnType<typeof wire>;
