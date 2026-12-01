/** Which of the eleven areas a point is in (hoaj/cph-activities#67): data/areas.geojson, the full boundaries. */
import { readFileSync } from "node:fs";
import type { Point } from "../collect/types";

export type AreaId = string;
type Ring = number[][];
interface Area {
  id: AreaId;
  polygons: Ring[][];
}
const AREAS: Area[] = JSON.parse(readFileSync(new URL("../../data/areas.geojson", import.meta.url), "utf8")).features.map((f: any) => ({
  id: f.properties.id,
  polygons: f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates,
}));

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

/** Null outside the two municipalities. On a shared border, the first. */
export function areaOf(p: Point): AreaId | null {
  for (const a of AREAS) if (a.polygons.some(([outer, ...holes]) => inRing(p, outer!) && !holes.some((h) => inRing(p, h)))) return a.id;
  let nearest: AreaId | null = null;
  let best = NEAR_METRES;
  for (const a of AREAS) {
    for (const ring of a.polygons.flat()) {
      for (let i = 1; i < ring.length; i++) {
        const d = toSegment(p, ring[i - 1]!, ring[i]!);
        if (d < best || (nearest === null && d === best)) [best, nearest] = [d, a.id];
      }
    }
  }
  return nearest;
}
