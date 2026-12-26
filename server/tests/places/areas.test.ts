import { expect, test } from "bun:test";
import KBH from "../../cities/kbh";
import { areaOf } from "../../src/places/areas";

const at = (lat: number, lng: number) => areaOf(KBH, { lat, lng });

test("the area a point is in", () => {
  expect(at(55.6759, 12.5694)).toBe("1"); // Rådhuspladsen
  expect(at(55.6995, 12.577)).toBe("2"); // Trianglen
  expect(at(55.6654, 12.5503)).toBe("4"); // Sønder Boulevard
  expect(at(55.6786, 12.5325)).toBe("frederiksberg"); // Frederiksberg Rådhus
  expect(at(55.6925, 12.6196)).toBe("1"); // Refshaleøen
});
test("a point up to 100 metres outside takes the nearest, one further out none", () => {
  expect(at(55.655, 12.6525)).toBe("9"); // off Amager Strand, whose edge is at 12.6496 here and nearer to the north
  expect(at(55.655, 12.6575)).toBeNull();
  expect(at(55.7065, 12.613)).toBeNull(); // the Trekroner breakwater
});
test("outside the two municipalities there is none", () => {
  for (const [lat, lng] of [[55.6294, 12.6508], [55.7704, 12.5037], [55.676, 12.4]] as const) expect(at(lat, lng)).toBeNull(); // the airport, Lyngby, Glostrup
});
