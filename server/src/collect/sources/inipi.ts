/**
 * A public saunagus at Inipi on Amager Strand (Havkajakvej 8), from its own booking page: a single ticket for an hour in its sweat lodges. Private and company events are left out by the CLI.
 * Collected: the public saunagus of Inipi on Amager Strand; private and company events are left out.
 */
import { base, describe, hhmm, num } from "../normalise";
import type { Item } from "../types";
import type { Raw, SourceDef } from "./source";

function items(raw: Raw, date: string): Item[] {
  const day: Raw[] = (raw?.events ?? []).filter((e: Raw) => e.date === date);
  // often two at the same start: the map shows them as one event, sold out only when both are
  const soldOut = (e: Raw) => day.every((o) => o.time !== e.time || o.title !== e.title || o.soldOut);
  return day.map((e: Raw) =>
    base({
      id: `inipi:${e.id}`, source: "inipi", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
      address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
      audience: [], categories: ["Saunagus"], indoor: true, url: e.url ?? null,
      extra: { ...describe(e.description), onSale: soldOut(e) ? false : null },
    }),
  );
}

const source: SourceDef = {
  name: "Inipi",
  // the site shows no cancelled session, so the command has no --include-cancelled
  command: (date) => ["event", "list", "--from", date, "--to", date, "--limit", "300"],
  items,
};
export default source;
