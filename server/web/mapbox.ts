/** The map on Mapbox's Standard style, when the server has a Mapbox token (MAPBOX_TOKEN). Loaded only when it is used. */
import mapboxgl from "mapbox-gl";
import type maplibregl from "maplibre-gl";
import { lang } from "./i18n";
import { common, over, SOURCES, TRACKS, wire, type Lib, type Options } from "./map";

/** `fail`: Mapbox's map could not be had (a wrong token, its account stopped, no way to Mapbox); it is gone, and ours is made instead. */
export function createMapbox(container: HTMLElement, o: Options, token: string, fail: () => void) {
  mapboxgl.accessToken = token;
  const map = new mapboxgl.Map({
    container,
    style: "mapbox://styles/mapbox/standard",
    // no shops' and stations' names, nor roads' numbers: the pins and our stations are what the map is for
    config: { basemap: { showPointOfInterestLabels: false, showTransitLabels: false, showRoadLabels: false } },
    language: lang,
    ...common(o),
  });
  // Mapbox's terms: its logo and credit on the map
  map.addControl(new mapboxgl.AttributionControl({ compact: true }), "bottom-left");
  map.on("style.load", () => {
    for (const [id, source] of Object.entries(SOURCES)) map.addSource(id, source);
    // the tracks under the style's labels, the rest over them
    for (const layer of TRACKS) map.addLayer({ ...layer, slot: "middle" } as mapboxgl.LayerSpecification);
    for (const layer of over(["DIN Pro Medium", "Arial Unicode MS Regular"])) map.addLayer({ ...layer, slot: "top" } as mapboxgl.LayerSpecification);
  });
  let loaded = false;
  map.once("load", () => (loaded = true));
  // before the map has loaded, any error but a tile's (which names its source) means there will be none
  map.on("error", (e) => {
    if (loaded || "sourceId" in e) return;
    loaded = true;
    map.remove();
    fail();
  });
  return wire(mapboxgl as unknown as Lib, map as unknown as maplibregl.Map, container, o, true);
}
