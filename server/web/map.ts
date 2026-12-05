/** The map: our own tiles, the areas, the pins and the card at a pin. */
import { layers, namedFlavor } from "@protomaps/basemaps";
import maplibregl from "maplibre-gl";
import { Protocol } from "pmtiles";
import areas from "../data/areas-simple.geojson" with { type: "json" };
import stations from "../data/stations.geojson" with { type: "json" };
import { tag } from "../data/map.json";
import { lang, t } from "./i18n";
import { AREAS, type Place } from "./model";

type Box = [number, number, number, number];
const CITY = AREAS.reduce<Box>((a, { frame: f }) => [Math.min(a[0], f[0]), Math.min(a[1], f[1]), Math.max(a[2], f[2]), Math.max(a[3], f[3])], [180, 90, -180, -90]);
/** What there are tiles for: west, south, east, north. Outside it the map is empty. */
const BOX: Box = [12.42, 55.58, 12.77, 55.75];
const CARD = 520;
/** Between the pin and the card. */
const GAP = 20;
export const still = matchMedia("(prefers-reduced-motion: reduce)");

/** A station's badge by its mode: red S for the S-train, dark M for the Metro, side by side at a station of both. */
const STATION: Record<string, true> = { S: true, M: true, SM: true };
function badge(mode: string): ImageData {
  const d = 36; // 18 px at pixelRatio 2
  const c = document.createElement("canvas");
  c.width = d * mode.length + 2 * (mode.length - 1);
  c.height = d;
  const g = c.getContext("2d")!;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "700 24px Inter, system-ui, sans-serif";
  [...mode].forEach((letter, i) => {
    const x = d / 2 + i * (d + 2);
    g.fillStyle = "#ffffff";
    g.beginPath(), g.arc(x, d / 2, d / 2, 0, 2 * Math.PI), g.fill();
    g.fillStyle = letter === "S" ? "#c81e1e" : "#0f172a";
    g.beginPath(), g.arc(x, d / 2, d / 2 - 3, 0, 2 * Math.PI), g.fill();
    g.fillStyle = "#ffffff";
    g.fillText(letter, x, d / 2 + 1);
  });
  return g.getImageData(0, 0, c.width, c.height);
}

interface Padding { top: number; right: number; bottom: number; left: number }
interface Pin { place: Place; n: number; on: boolean }

export function createMap(container: HTMLElement, o: { padding: () => Padding; onPin: (id: string) => void; onEmpty: () => void }) {
  maplibregl.addProtocol("pmtiles", new Protocol().tile);
  const root = `${location.origin}/map/${tag}`;
  const map = new maplibregl.Map({
    container,
    style: {
      version: 8,
      glyphs: `${root}/fonts/{fontstack}/{range}.pbf`,
      sprite: `${root}/sprites/white`,
      sources: { protomaps: { type: "vector", url: `pmtiles://${root}/copenhagen.pmtiles` }, areas: { type: "geojson", data: areas as any }, stations: { type: "geojson", data: stations as any } },
      layers: [
        ...layers("protomaps", namedFlavor("white"), { lang }).filter((l) => l.id !== "pois"),
        { id: "areas", type: "line", source: "areas", paint: { "line-color": "#1d4ed8", "line-opacity": 0.22, "line-width": 1 } },
        { id: "area", type: "line", source: "areas", filter: ["==", ["get", "id"], ""], paint: { "line-color": "#1d4ed8", "line-width": 2.5 } },
        // S-train and Metro stations, over the base map's labels; their names when zoomed in
        {
          id: "stations", type: "symbol", source: "stations", minzoom: 11,
          layout: {
            "icon-image": ["get", "mode"], "icon-size": ["interpolate", ["linear"], ["zoom"], 11, 0.7, 14, 1], "icon-allow-overlap": true,
            "text-field": ["step", ["zoom"], "", 13, ["get", "name"]], "text-font": ["Noto Sans Medium"], "text-size": 12,
            "text-anchor": "top", "text-offset": [0, 0.9], "text-optional": true,
          },
          paint: { "text-color": "#0f172a", "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
        },
      ],
    },
    bounds: CITY,
    fitBoundsOptions: { padding: o.padding() },
    maxBounds: BOX,
    attributionControl: false, // index.html has it
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    locale: { "Map.Title": t.mapTitle, "GeolocateControl.FindMyLocation": t.findMe, "GeolocateControl.LocationNotAvailable": t.notFound },
  });
  map.touchZoomRotate.disableRotation();
  map.on("styleimagemissing", ({ id }) => STATION[id] && map.addImage(id, badge(id), { pixelRatio: 2 }));
  // where the visitor is: asked for only when the button is pressed; outside the tiles the map stays where it is
  map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, fitBoundsOptions: { maxZoom: 15 }, showAccuracyCircle: false }), "top-right");
  map.keyboard.disableRotation();
  map.on("click", o.onEmpty);
  let outlined = "";
  let ready = false;
  const outline = () => ready && map.setFilter("area", ["==", ["get", "id"], outlined]);
  map.once("load", () => ((ready = true), outline()));

  const markers = new Map<string, maplibregl.Marker>();
  let popup: maplibregl.Popup | null = null;
  map.on("moveend", fit);
  map.on("resize", fit);
  /** On the side of the pin with most room, and no higher than that. */
  function fit(): void {
    if (!popup) return;
    const { x, y } = map.project(popup.getLngLat());
    const { clientWidth: w, clientHeight: h } = container;
    const [above, below] = [y - GAP - 8, h - y - GAP - 32];
    const up = above >= Math.min(CARD, below);
    container.style.setProperty("--card", `${Math.max(160, Math.min(CARD, up ? above : below))}px`);
    popup.options.anchor = `${up ? "bottom" : "top"}${x < 190 ? "-left" : x > w - 190 ? "-right" : ""}`;
    popup.setLngLat(popup.getLngLat());
  }
  return {
    pins(pins: Pin[]): void {
      const ids = new Set(pins.map((p) => p.place.id));
      for (const [id, m] of markers) if (!ids.has(id)) (m.remove(), markers.delete(id));
      for (const { place, n, on } of pins) {
        const { lng, lat } = place.point!;
        let m = markers.get(place.id);
        if (!m) {
          const el = document.createElement("button");
          el.type = "button";
          el.dataset.place = place.id;
          el.addEventListener("click", (e) => (e.stopPropagation(), o.onPin(place.id)));
          m = new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map);
          markers.set(place.id, m);
        }
        const el = m.setLngLat([lng, lat]).getElement();
        el.classList.add("pin");
        el.classList.toggle("many", n > 1);
        el.classList.toggle("on", on);
        el.textContent = n > 1 ? String(n) : "";
        el.setAttribute("aria-label", `${place.name || place.address || t.where}, ${t.pin(n)}`);
        el.style.zIndex = String(on ? 60 : Math.min(n, 40));
      }
    },
    /** The card at a pin, or none. */
    card(content: HTMLElement | null, place?: Place): void {
      popup?.remove();
      popup = null;
      if (!content || !place?.point) return;
      popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, focusAfterOpen: false, maxWidth: "none", offset: GAP, anchor: "bottom" }).setDOMContent(content).setLngLat(place.point).addTo(map);
      fit();
    },
    /** Moves the place to the middle of what is seen of the map; `down`: so far below it, for the card above the pin. */
    show(place: Place, closer: boolean, down: number): void {
      const p = o.padding();
      map.easeTo({ center: place.point!, zoom: Math.max(map.getZoom(), closer ? 14 : 0), offset: [0, down + (p.top - p.bottom) / 2], duration: still.matches ? 0 : 350 });
    },
    resize: (): void => void map.resize(),
    area(id: string): void {
      outlined = id;
      outline();
      map.fitBounds(AREAS.find((a) => a.id === id)?.frame ?? CITY, { padding: o.padding(), duration: still.matches ? 0 : 400 });
    },
  };
}
export type CityMap = ReturnType<typeof createMap>;
