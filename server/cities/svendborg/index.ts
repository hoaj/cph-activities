import type { City } from "../city";
import areasSimple from "./areas-simple.geojson" with { type: "json" };
import areas from "./areas.geojson" with { type: "json" };
import facebookPages from "./facebook-pages.json";
import map from "./map.json";
import places from "./places.json";
import sources from "./sources";

const NOTHING = { type: "FeatureCollection", features: [] };

/** The whole municipality as one area: the page has nothing to choose between. */
const SVENDBORG: City = {
  id: "svendborg",
  sources,
  facebookPages,
  words: {
    da: { short: "svendborg", name: "Svendborg", at: "i Svendborg", around: "i Svendborg og omegn" },
    en: { short: "svendborg", name: "Svendborg", at: "in Svendborg", around: "in and around Svendborg" },
  },
  areas,
  areaOfPostcode: () => "svendborg",
  places,
  drawn: { areas: areasSimple, stations: NOTHING, lines: NOTHING },
  map,
  zooms: { phone: 9.5, desk: 10.1 },
  oldNames: [],
};
export default SVENDBORG;
