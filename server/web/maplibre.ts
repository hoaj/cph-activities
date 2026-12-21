/** The map on our own tiles: no key, nothing from outside. Loaded only when it is used. */
import { layers, namedFlavor, type Flavor } from "@protomaps/basemaps";
import maplibregl, { type FilterSpecification, type StyleSpecification } from "maplibre-gl";
import { Protocol } from "pmtiles";
import { tag } from "../data/map.json";
import { lang } from "./i18n";
import { FONT, OVER, SOURCES, TRACKS, wire, type CityMap } from "./map";
import { common, type Options, type View } from "./view";

const LAND = "#f4f1ef", GREEN = "#b9ebae", WOOD = "#a6e0a0", SAND = "#f7eed3";
const ROAD = "#c5cbe2", MAIN = "#b4bcda", MINOR = "#d6daea", PATH = "#e6e3e6", EDGE = "#f9f8fa";
/** Light, with green parks, blue water and roads in a pale lavender: the pins are the strongest colours on it. */
const FLAVOR: Flavor = {
  ...namedFlavor("light"),
  background: LAND, earth: LAND, pier: LAND, military: LAND, water: "#92dcff", buildings: "#e9e0d6",
  park_a: GREEN, park_b: GREEN, scrub_a: GREEN, scrub_b: GREEN, zoo: GREEN, wood_a: WOOD, wood_b: WOOD, sand: SAND, beach: SAND,
  hospital: "#f7e9e6", school: "#f5eee0", industrial: "#efecec", pedestrian: "#faf7f5", aerodrome: "#e2e3f3", runway: "#d3d5ea",
  highway: MAIN, major: ROAD, link: ROAD, minor_a: ROAD, minor_b: MINOR, minor_service: "#dfe1ec", other: PATH, railway: "#d5d2d8",
  highway_casing_early: EDGE, highway_casing_late: EDGE, major_casing_early: EDGE, major_casing_late: EDGE, link_casing: EDGE, minor_casing: EDGE, minor_service_casing: EDGE,
  bridges_highway: MAIN, bridges_major: ROAD, bridges_link: ROAD, bridges_minor: ROAD, bridges_other: PATH,
  bridges_highway_casing: EDGE, bridges_major_casing: EDGE, bridges_link_casing: EDGE, bridges_minor_casing: EDGE, bridges_other_casing: EDGE,
  tunnel_highway: MINOR, tunnel_major: "#dfe2ee", tunnel_link: "#dfe2ee", tunnel_minor: "#dfe2ee", tunnel_other: "#e8e8ee",
  city_label: "#3f4354", subplace_label: "#6b7080", ocean_label: "#4a9cc4",
  // only seen zoomed out past what the page shows, and it would ask for a credit of its own
  landcover: undefined,
};
/** Shops, house numbers, and the roads' numbers and one-way arrows: the pins and our stations are what the map is for. */
const HIDDEN = /^(pois|address_label|roads_(oneway|shields))$/;
/** The streets' names only zoomed in close, where one looks for a street: the main ones from where a pressed pin takes the map (map.ts), the rest from the tiles' deepest. The whole city opens at about 11. */
const STREETS: Record<string, number> = { roads_labels_major: 14, roads_labels_minor: 15 };
/** Names nobody looks for: the tiles' towns also hold ramparts, farms and other spots (Fyns Ravelin, Quinti Lynette), and a few districts and an island go by names no longer used. */
const SPOTS = ["locality", "farm", "isolated_dwelling"], OLD = ["Nørrevold", "Østervold", "Vestervold", "Sundbyerne", "Bjørnsholm"];
export const known = (filter: unknown) => ["all", filter, ["!in", "kind_detail", ...SPOTS], ["!in", "name", ...OLD]] as FilterSpecification;

/** The map as it is drawn, live and in the pictures of it (scripts/make-pictures.ts). */
export function style(): StyleSpecification {
  maplibregl.addProtocol("pmtiles", new Protocol().tile);
  const root = `${location.origin}/map/${tag}`;
  const base = layers("protomaps", FLAVOR, { lang })
    .filter((l) => !HIDDEN.test(l.id))
    // one font, as each is a file of its own to wait for; zoomed out our areas' names stand for the tiles' many small neighbourhoods
    .map((l) => (l.type !== "symbol" ? l : { ...l, layout: { ...l.layout, "text-font": FONT }, ...(l.id === "places_subplace" && { minzoom: 12.5 }), ...(l.id in STREETS && { minzoom: STREETS[l.id] }), ...(["places", "earth"].includes(l["source-layer"]!) && { filter: known(l.filter) }) }));
  const labels = base.findIndex((l) => l.type === "symbol");
  return {
    version: 8,
    glyphs: `${root}/fonts/{fontstack}/{range}.pbf`,
    sources: { protomaps: { type: "vector", url: `pmtiles://${root}/copenhagen.pmtiles` }, ...SOURCES },
    layers: [...base.slice(0, labels), ...TRACKS, ...base.slice(labels), ...OVER],
  };
}

/** `view`: where the picture is, which the sheet may change while this loads; `drawn`: the whole of it is there, and it can take the picture's place; or most of it, when a part is long in coming. */
export function createMap(container: HTMLElement, o: Options, view: () => View, drawn: (map: CityMap) => void) {
  const map = new maplibregl.Map({ container, style: style(), ...view(), ...common() });
  const wired = wire(maplibregl, map, container, o);
  let done = false;
  const show = () => {
    if (done) return;
    done = true;
    map.resize();
    map.jumpTo(view());
    map.redraw();
    drawn(wired);
  };
  map.once("load", show);
  setTimeout(show, 10_000);
}
