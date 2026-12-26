// The cities every CLI and the website share (skills/cities.ts).
import { expect, test } from "bun:test";
import { CITIES, CITY_IDS, inCity } from "../skills/cities";
import { AREAS } from "../skills/kultunaut/cli/src/lib/areas";
import { NAMES } from "../skills/loppemarkeder/cli/src/lib/events";

test("a postcode is one city's, and no postcode is nobody's to say", () => {
  for (const p of ["1000", "1440", "1799", "1850", "2000", "2100", "2150", "2200", "2300", "2400", "2450", "2500", "2700", "2720", 2100]) expect([p, inCity("kbh", p)]).toEqual([p, true]);
  for (const p of ["2635", "2770", "2900", "2650", "3050", "5700"]) expect([p, inCity("kbh", p)]).toEqual([p, false]);
  for (const p of ["5700", "5762", "5882", "5884", "5892"]) expect([p, inCity("svendborg", p)]).toEqual([p, true]);
  for (const p of ["5900", "5750", "5000", "2100"]) expect([p, inCity("svendborg", p)]).toEqual([p, false]);
  for (const p of [null, undefined, "", "abc", "0", "999", "DK-2100"]) expect([p, inCity("kbh", p)]).toEqual([p, null]);
});

test("a city's id is a word of an address, and no two cities share a postcode", () => {
  const all = CITY_IDS.flatMap((id) => CITIES[id].postcodes.flatMap((p) => (typeof p === "number" ? [p] : Array.from({ length: p[1] - p[0] + 1 }, (_, i) => p[0] + i))));
  expect(new Set(all).size).toBe(all.length);
  for (const id of CITY_IDS) expect(id).toMatch(/^[a-z]+$/);
});

test("each CLI of the whole country knows what its website calls every city", () => {
  for (const table of [AREAS, NAMES]) expect(Object.keys(table).sort()).toEqual([...CITY_IDS].sort());
});
