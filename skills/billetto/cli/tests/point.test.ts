import { expect, test } from "bun:test";
import { pointOf } from "../src/lib/point";

test("the city centre's coordinates are Billetto's placeholder, not a point", () => {
  expect(pointOf({ lat: 55.6761, lng: 12.5683 })).toBeNull();
  expect(pointOf({ lat: 55.6761, lng: 12.57 })).toEqual({ lat: 55.6761, lng: 12.57 });
  expect(pointOf({ lat: 55.69, lng: 12.5683 })).toEqual({ lat: 55.69, lng: 12.5683 });
  expect(pointOf(null)).toBeNull();
});
