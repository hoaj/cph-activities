/** The map on our own tiles: no key, nothing from outside. Loaded only when it is used. */
import { layers, namedFlavor } from "@protomaps/basemaps";
import maplibregl from "maplibre-gl";
import { Protocol } from "pmtiles";
import { tag } from "../data/map.json";
import { lang } from "./i18n";
import { common, over, SOURCES, TRACKS, wire, type Options } from "./map";

export function createMap(container: HTMLElement, o: Options) {
  maplibregl.addProtocol("pmtiles", new Protocol().tile);
  const root = `${location.origin}/map/${tag}`;
  const base = layers("protomaps", namedFlavor("white"), { lang }).filter((l) => l.id !== "pois");
  const labels = base.findIndex((l) => l.type === "symbol");
  const map = new maplibregl.Map({
    container,
    style: {
      version: 8,
      glyphs: `${root}/fonts/{fontstack}/{range}.pbf`,
      sprite: `${root}/sprites/white`,
      sources: { protomaps: { type: "vector", url: `pmtiles://${root}/copenhagen.pmtiles` }, ...SOURCES },
      layers: [...base.slice(0, labels), ...TRACKS, ...base.slice(labels), ...over(["Noto Sans Medium"])],
    },
    ...common(o),
  });
  return wire(maplibregl, map, container, o);
}
