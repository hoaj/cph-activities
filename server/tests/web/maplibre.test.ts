import { expect, test } from "bun:test";
import { featureFilter } from "@maplibre/maplibre-gl-style-spec";

test("the map leaves out ramparts, farms and old districts' names, and keeps the city's own", async () => {
  // the page's modules ask it at once, and there is no page here
  globalThis.matchMedia ??= (() => ({ matches: false })) as any;
  const { known } = await import("../../web/maplibre");
  const shown = (kind: string, kind_detail: string, name: string) =>
    featureFilter(known(["in", "kind", kind])).filter({ zoom: 14 } as any, { type: 1, properties: { kind, kind_detail, name } } as any);
  expect([shown("locality", "locality", "Fyns Ravelin"), shown("locality", "locality", "Quinti Lynette"), shown("locality", "farm", "Rågård"), shown("macrohood", "quarter", "Vestervold"), shown("locality", "town", "Sundbyerne"), shown("island", "", "Bjørnsholm")]).toEqual([false, false, false, false, false, false]);
  expect([shown("neighbourhood", "suburb", "Christianshavn"), shown("macrohood", "quarter", "Holmen"), shown("locality", "town", "Frederiksberg"), shown("neighbourhood", "neighbourhood", "Sluseholmen"), shown("island", "", "Amager")]).toEqual([true, true, true, true, true]);
});
