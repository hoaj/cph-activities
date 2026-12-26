/** Which of its city's areas a point is in (hoaj/hvaskerder#67): cities/<city>/areas.geojson, the full boundaries. */
import type { City } from "../../cities/city";
import type { Point } from "../collect/types";

export type AreaId = string;
type Ring = number[][];
interface Area {
  id: AreaId;
  polygons: Ring[][];
}
const read = new Map<City, Area[]>();
const areasOf = (city: City): Area[] => {
  if (!read.has(city)) read.set(city, city.areas.features.map((f) => ({ id: f.properties.id, polygons: f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates })));
  return read.get(city)!;
};

/** How far from every area a point may be and still belong to the nearest: a quay, a jetty, a boat. */
const NEAR_METRES = 100;

const inRing = (p: Point, ring: Ring): boolean => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[i] as [number, number];
    const [x2, y2] = ring[j] as [number, number];
    if (y1 > p.lat !== y2 > p.lat && p.lng < ((x2 - x1) * (p.lat - y1)) / (y2 - y1) + x1) inside = !inside;
  }
  return inside;
};

/** Metres from the point to a segment, on a plane around the point. */
function toSegment(p: Point, a: number[], b: number[]): number {
  const k = 111_195;
  const c = Math.cos((p.lat * Math.PI) / 180);
  const [ax, ay, bx, by] = [(a[0]! - p.lng) * k * c, (a[1]! - p.lat) * k, (b[0]! - p.lng) * k * c, (b[1]! - p.lat) * k];
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Null outside the city. On a shared border, the first. */
export function areaOf(city: City, p: Point): AreaId | null {
  const areas = areasOf(city);
  for (const a of areas) if (a.polygons.some(([outer, ...holes]) => inRing(p, outer!) && !holes.some((h) => inRing(p, h)))) return a.id;
  let nearest: AreaId | null = null;
  let best = NEAR_METRES;
  for (const a of areas) {
    for (const ring of a.polygons.flat()) {
      for (let i = 1; i < ring.length; i++) {
        const d = toSegment(p, ring[i - 1]!, ring[i]!);
        if (d < best || (nearest === null && d === best)) [best, nearest] = [d, a.id];
      }
    }
  }
  return nearest;
}
