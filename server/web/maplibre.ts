/** The map on our own tiles: no key, nothing from outside. Loaded only when it is used. */
import { layers, namedFlavor, type Flavor } from "@protomaps/basemaps";
import maplibregl, { type FilterSpecification, type StyleSpecification } from "maplibre-gl";
import { Protocol } from "pmtiles";
import { tag } from "../data/map.json";
import { lang } from "./i18n";
import { FONT, over, SOURCES, tracks, wire, type CityMap } from "./map";
import { common, isDark, type Options, type View } from "./view";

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
const N_LAND = "#1f1d2e", N_GREEN = "#27523c", N_WOOD = "#234a35", N_ROAD = "#66628a", N_MAIN = "#76729c", N_MINOR = "#524e72", N_PATH = "#433f5e", N_EDGE = "#1a1827";
/** The same at night: the brand's ink, with green parks, blue water and light roads that stand clearly apart from it, as on other dark maps. */
export const DARK: Flavor = {
  ...namedFlavor("dark"),
  background: N_LAND, earth: N_LAND, pier: N_LAND, military: N_LAND, water: "#1d4f7a", buildings: "#34314a",
  park_a: N_GREEN, park_b: N_GREEN, scrub_a: N_GREEN, scrub_b: N_GREEN, zoo: N_GREEN, wood_a: N_WOOD, wood_b: N_WOOD, sand: "#4a443b", beach: "#4a443b",
  hospital: "#2b2230", school: "#292530", industrial: "#232132", pedestrian: "#262437", aerodrome: "#262539", runway: "#38364f",
  highway: N_MAIN, major: N_ROAD, link: N_ROAD, minor_a: N_ROAD, minor_b: N_MINOR, minor_service: "#48456a", other: N_PATH, railway: "#57536f",
  highway_casing_early: N_EDGE, highway_casing_late: N_EDGE, major_casing_early: N_EDGE, major_casing_late: N_EDGE, link_casing: N_EDGE, minor_casing: N_EDGE, minor_service_casing: N_EDGE,
  bridges_highway: N_MAIN, bridges_major: N_ROAD, bridges_link: N_ROAD, bridges_minor: N_ROAD, bridges_other: N_PATH,
  bridges_highway_casing: N_EDGE, bridges_major_casing: N_EDGE, bridges_link_casing: N_EDGE, bridges_minor_casing: N_EDGE, bridges_other_casing: N_EDGE,
  tunnel_highway: N_MINOR, tunnel_major: "#2e2c42", tunnel_link: "#2e2c42", tunnel_minor: "#2e2c42", tunnel_other: "#292739",
  tunnel_highway_casing: N_EDGE, tunnel_major_casing: N_EDGE, tunnel_link_casing: N_EDGE, tunnel_minor_casing: N_EDGE, tunnel_other_casing: N_EDGE,
  city_label: "#e2dfee", city_label_halo: N_LAND, subplace_label: "#bcb9d0", subplace_label_halo: N_LAND, ocean_label: "#6fa8cf",
  roads_label_major: "#c8c5da", roads_label_major_halo: N_LAND, roads_label_minor: "#b4b1c8", roads_label_minor_halo: N_LAND,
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
export function style(dark: boolean): StyleSpecification {
  maplibregl.addProtocol("pmtiles", new Protocol().tile);
  const root = `${location.origin}/map/${tag}`;
  const base = layers("protomaps", dark ? DARK : FLAVOR, { lang })
    .filter((l) => !HIDDEN.test(l.id))
    // one font, as each is a file of its own to wait for; zoomed out our areas' names stand for the tiles' many small neighbourhoods
    .map((l) => (l.type !== "symbol" ? l : { ...l, layout: { ...l.layout, "text-font": FONT }, ...(l.id === "places_subplace" && { minzoom: 12.5 }), ...(l.id in STREETS && { minzoom: STREETS[l.id] }), ...(["places", "earth"].includes(l["source-layer"]!) && { filter: known(l.filter) }) }));
  const labels = base.findIndex((l) => l.type === "symbol");
  return {
    version: 8,
    // the theme changes at once, as the page's own colours do
    transition: { duration: 0, delay: 0 },
    glyphs: `${root}/fonts/{fontstack}/{range}.pbf`,
    sources: { protomaps: { type: "vector", url: `pmtiles://${root}/copenhagen.pmtiles` }, ...SOURCES },
    layers: [...base.slice(0, labels), ...tracks(dark), ...base.slice(labels), ...over(dark)],
  };
}

/** `view`: where the picture is, which the sheet may change while this loads; `drawn`: the whole of it is there, and it can take the picture's place; or most of it, when a part is long in coming. */
export function createMap(container: HTMLElement, o: Options, view: () => View, drawn: (map: CityMap) => void) {
  let dark = isDark();
  const map = new maplibregl.Map({ container, style: style(dark), ...view(), ...common() });
  const wired = wire(maplibregl, map, container, o, style);
  let done = false;
  const show = () => {
    if (done) return;
    done = true;
    map.resize();
    wired.theme();
    map.jumpTo(view());
    map.redraw();
    drawn(wired);
  };
  /** The theme changed while it loaded, as when the theme's button is the first press: drawn in the new one before it is seen. */
  const loaded = () => {
    if (dark === isDark()) return show();
    dark = isDark();
    wired.theme();
    map.once("idle", loaded);
  };
  map.once("load", loaded);
  setTimeout(show, 10_000);
}
