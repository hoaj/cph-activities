/**
 * A market row spans several open days: the item carries the asked day's hours, and no item when it is closed.
 * Collected: Christmas markets.
 */
import { STREET } from "../../places/query";
import { base, describe, hhmm, parsePrice, cleanText } from "../normalise";
import type { Item } from "../types";
import type { Raw, SourceDef } from "./source";

/** What a place's name ends with, when a text names one: "Rådhusplads", "Kongens Nytorv", "Kongens Have". */
const PLACE = /(?:have|park|kajen|bastion|slot|kirke|hallen|huset|centret|center|station|gården)$/iu;
/** "… på Frederiksberg Rådhusplads": the capitalised words after «på» that name a place, of a market whose page names none. */
export function placeInText(text: unknown): string | null {
  for (const m of cleanText(text, Infinity).matchAll(/(?<!\p{L})[Pp]å\s+(\p{Lu}[\p{L}.'-]*(?:\s+\p{Lu}[\p{L}.'-]*){0,3})/gu)) {
    // a sentence ends at a word's period, not an abbreviation's ("Torv." but "Kgs.")
    const words: string[] = [];
    for (const w of m[1]!.split(/\s+/)) {
      const end = /\p{L}{4,}\.$/u.test(w);
      words.push(end ? w.slice(0, -1) : w);
      if (end) break;
    }
    // the longest that ends like a place
    for (let n = words.length; n > 0; n--) {
      const name = words.slice(0, n).join(" ");
      if (STREET.test(name) || PLACE.test(name)) return name;
    }
  }
  return null;
}

function items(raw: Raw, date: string): Item[] {
  return (raw?.markets ?? []).flatMap((e: Raw) => {
    const day = (e.days ?? []).find((d: Raw) => d.date === date);
    if (!day) return [];
    const p = parsePrice(e.price);
    const address = e.address ? (e.postcode ? `${e.address}, ${e.postcode}` : e.address) : null;
    return [
      base({
        id: `visitorservice:${e.id}`, source: "visitorservice", title: e.name, date, time: hhmm(day.time), endTime: hhmm(day.endTime),
        // a page with no place in its contact box often names it in its text: "julemarked på Frederiksberg Rådhusplads"
        venue: e.venue || e.address || placeInText(e.description), address, area: e.area ?? "kbh", priceText: e.price ?? null, free: e.free ?? null,
        priceMin: e.free ? 0 : p.min, priceMax: e.free ? 0 : p.max, categories: ["Julemarked"], indoor: e.indoor ?? null, url: e.url ?? null, extra: { ...describe(e.description), home: e.home ?? null },
      }),
    ];
  });
}

const source: SourceDef = {
  name: "Visitor Service",
  command: (date) => ["market", "list", "--from", date, "--to", date, "--limit", "60"],
  items,
};
export default source;
