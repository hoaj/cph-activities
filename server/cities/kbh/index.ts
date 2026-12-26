/** Copenhagen: Københavns and Frederiksberg Kommune. */
import { areaOf } from "../../src/places/areas";
import type { City } from "../city";
import facebookPages from "./facebook-pages.json";
import sources from "./sources";

const KBH: City = {
  id: "kbh",
  sources,
  facebookPages,
  // K, V and Frederiksberg, then Ø, Nordhavn, N, S, NV, SV, Valby, Brønshøj, Vanløse
  postcodes: [[1000, 2000], 2100, 2150, 2200, 2300, 2400, 2450, 2500, 2700, 2720],
  contains: (p) => areaOf(p) !== null,
};
export default KBH;
