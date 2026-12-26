/**
 * A session with a single ticket at Butchers Heat (Margretheholm Havn), Sidste Mole (Sydhavn), Hitaya Sauna
 * (Sluseholmen), Innercise (Sydhavn and Vanløse), Sauna Yard, Sauna Club Sydhavn or Analog Sauna (Nordhavn), from the studios' schedules in the YOGO booking system: mostly a saunagus led by a gus master, now and
 * then an open sauna, a banya or another event at the studio (a yoga class, a flea market); indoors, with dips in the
 * harbour between the sauna rounds. The price is the single ticket's.
 * Collected: The public saunagus of Butchers Heat, Sidste Mole, Hitaya Sauna, Innercise, Sauna Yard, Sauna Club Sydhavn and Analog Sauna, booked on YOGO.
 */
import { base, describe, hhmm, num } from "../normalise";
import type { Item } from "../types";
import type { Raw, SourceDef } from "./source";

const YOGO_GUS = /gus(?:en)?(?!\p{L})/iu;

const YOGO_SAUNA = /sauna|banya|sweat/iu;

/** Sauna Club Sydhavn names its gus by the mood only ("Relax", "Deep"): say what it is. */
const yogoTitle = (e: Raw): string => (e.venue === "Sauna Club Sydhavn" && !YOGO_GUS.test(e.title) ? `Saunagus: ${e.title}` : e.title);

function items(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    // "Åben sauna" is sauna time, not an event: no other sauna's plain slots are on the map either
    .filter((e: Raw) => e.date === date && !/^åben sauna/i.test(e.title))
    .map((e: Raw) =>
      base({
        id: `yogo:${e.id}`, source: "yogo", title: yogoTitle(e), date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: [], categories: YOGO_GUS.test(yogoTitle(e)) ? ["Saunagus"] : YOGO_SAUNA.test(e.title) ? ["Sauna"] : [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

const source: SourceDef = {
  name: "YOGO",
  items,
};
export default source;
