/** cities/kbh/areas.geojson and areas-simple.geojson: twelve areas that do not overlap, in the right places. */
import { describe, expect, test } from "bun:test";
import { join } from "node:path";

type Point = [number, number];
type Area = { properties: { id: string; name: string; postcode: string; frame: [number, number, number, number] }; geometry: { type: string; coordinates: any } };
const read = async (file: string): Promise<Area[]> => (await Bun.file(join(import.meta.dir, "..", "cities", "kbh", file)).json()).features;
const full = await read("areas.geojson");
const simple = await read("areas-simple.geojson");

const polygons = (a: Area): Point[][][] => (a.geometry.type === "MultiPolygon" ? a.geometry.coordinates : [a.geometry.coordinates]);
const inRing = ([x, y]: Point, ring: Point[]) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const inArea = (p: Point, a: Area) => polygons(a).some((rings) => rings.filter((r) => inRing(p, r)).length % 2 === 1);
const areasOf = (p: Point, areas: Area[]) => areas.filter((a) => inArea(p, a)).map((a) => a.properties.id);

const PLACES: [string, Point, string[]][] = [
  ["Rådhuspladsen", [12.5694, 55.6759], ["1"]],
  ["Christianshavns Torv", [12.5913, 55.6725], ["1"]],
  ["Trianglen", [12.577, 55.6995], ["2"]],
  ["Nordhavn, where Bydele has a hole", [12.6017, 55.7149], ["nordhavn"]],
  ["Nordhavn's Orientkaj", [12.5960, 55.7105], ["nordhavn"]],
  ["Østerbro's Fælledparken, beside Nordhavn's cut", [12.5735, 55.7025], ["2"]],
  ["Nørrebros Runddel", [12.549, 55.694], ["3"]],
  ["Sydhavn Station", [12.5369, 55.6545], ["4"]],
  ["Valby Station", [12.5137, 55.661], ["5"]],
  ["Vanløse Station", [12.4918, 55.6872], ["6"]],
  ["Husum", [12.48, 55.7095], ["7"]],
  ["Bispebjerg Hospital", [12.541, 55.713], ["8"]],
  ["Amager Strand", [12.6465, 55.656], ["9"]],
  ["Field's", [12.577, 55.63], ["10"]],
  ["Frederiksberg Rådhus", [12.5325, 55.6786], ["frederiksberg"]],
  ["Trekroner", [12.6147, 55.7030], ["1"]],
  ["Flakfortet", [12.7316, 55.7034], ["1"]],
  ["Gentofte", [12.55, 55.75], []],
  ["Roskilde", [12.0803, 55.6419], []],
];

describe.each([["areas.geojson", full], ["areas-simple.geojson", simple]] as const)("%s", (_, areas) => {
  test("the ten districts, Nordhavn and Frederiksberg, in the order of their postcodes", () => {
    expect(areas.map((a) => [a.properties.postcode, a.properties.id, a.properties.name])).toEqual([
      ["1000", "1", "Indre By"], ["1500", "4", "Vesterbro/Kongens Enghave"], ["1800", "frederiksberg", "Frederiksberg"], ["2100", "2", "Østerbro"],
      ["2150", "nordhavn", "Nordhavn"], ["2200", "3", "Nørrebro"], ["2300", "10", "Amager Vest"], ["2300", "9", "Amager Øst"], ["2400", "8", "Bispebjerg"],
      ["2500", "5", "Valby"], ["2700", "7", "Brønshøj-Husum"], ["2720", "6", "Vanløse"],
    ]);
  });

  test.each(PLACES)("%s", (_, point, expected) => {
    expect(areasOf(point, areas)).toEqual(expected);
  });

  test("rings are closed and two-dimensional", () => {
    for (const ring of areas.flatMap(polygons).flat()) {
      expect(ring[0]).toEqual(ring.at(-1)!);
      expect(ring.every((p) => p.length === 2)).toBe(true);
    }
  });

  test("each is framed by its largest part", () => {
    for (const a of areas) {
      const boxes = polygons(a).map(([outer]) => {
        const xs = outer!.map((p) => p[0]);
        const ys = outer!.map((p) => p[1]);
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as Area["properties"]["frame"];
      });
      const size = ([w, s, e, n]: number[]) => (e! - w!) * (n! - s!);
      expect(a.properties.frame).toEqual(boxes.sort((x, y) => size(y) - size(x))[0]!);
    }
  });

  test("Indre By is framed without its sea forts", () => {
    const [west, south, east, north] = areas[0]!.properties.frame;
    expect(west).toBeGreaterThan(12.55);
    expect(east).toBeLessThan(12.64);
    expect(north - south).toBeLessThan(0.04);
  });
});

test("the full file has the municipality's detail, the simple one is for the browser", () => {
  const points = (areas: Area[]) => areas.flatMap(polygons).flat(2).length;
  expect(points(full)).toBeGreaterThan(8_000);
  expect(points(simple)).toBeLessThan(2_000);
});

test("on a 100 m grid no point is in two areas, and the simplified areas agree for 99.5 % of the points in one", () => {
  let inOne = 0;
  let agree = 0;
  for (let y = 55.612; y < 55.734; y += 0.0009) {
    for (let x = 12.452; x < 12.736; x += 0.0016) {
      const a = areasOf([x, y], full);
      const b = areasOf([x, y], simple);
      if (a.length > 1 || b.length > 1) throw new Error(`${x}, ${y} is in ${a} and ${b}`);
      if (a.length) inOne++;
      if (a.length && a[0] === b[0]) agree++;
    }
  }
  expect(inOne).toBeGreaterThan(9_000);
  expect(agree / inOne).toBeGreaterThan(0.995);
});
