import type { City } from "../city";
import areasSimple from "./areas-simple.geojson" with { type: "json" };
import areas from "./areas.geojson" with { type: "json" };
import facebookPages from "./facebook-pages.json";
import map from "./map.json";
import places from "./places.json";
import sources from "./sources";
import stations from "./stations.geojson" with { type: "json" };
import lines from "./transit-lines.geojson" with { type: "json" };

/** Those that are one area. */
const POSTCODES: Record<string, string> = { 2150: "nordhavn", 2500: "5", 2700: "7", 2720: "6" };

const KBH: City = {
  id: "kbh",
  sources,
  facebookPages,
  words: {
    da: { short: "kbh", name: "København", at: "i København", around: "i København og på Frederiksberg", credit: "Bydele: Københavns Kommune (CC BY) · Kommunegrænse: Klimadatastyrelsen, DAGI (CC BY 4.0)" },
    en: { short: "kbh", name: "Copenhagen", at: "in Copenhagen", around: "in Copenhagen and Frederiksberg", credit: "Districts: City of Copenhagen (CC BY) · Municipal border: Klimadatastyrelsen, DAGI (CC BY 4.0)" },
  },
  areas,
  areaOfPostcode: (p) => (p >= "1800" && p <= "2000" ? "frederiksberg" : (POSTCODES[p] ?? null)),
  places,
  drawn: { areas: areasSimple, stations, lines },
  map,
  zooms: { phone: 10.45, desk: 11.3 },
  oldNames: ["Nørrevold", "Østervold", "Vestervold", "Sundbyerne", "Bjørnsholm"],
};
export default KBH;
