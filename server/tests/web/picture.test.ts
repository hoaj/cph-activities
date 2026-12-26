import { expect, test } from "bun:test";
import "./page";
import { opening } from "../../web/picture";
import { BOX, boxOf, frameOf, mercator, NEAREST, type Box, type Pin } from "../../web/view";

const wide: Box = [BOX[0] - 0.2, BOX[1] - 0.08, BOX[2] + 0.2, BOX[3] + 0.08];
const CITY = frameOf([]);
const at = (v: ReturnType<typeof opening>, lng: number, lat: number) => ({ x: mercator(lng, lat).x * v.size - v.x, y: mercator(lng, lat).y * v.size - v.y });

test("a phone's picture opens with the whole city inside the padding, touching it one way", () => {
  const p = { top: 72, right: 16, bottom: 48, left: 16 };
  for (const [w, h] of [[360, 480], [412, 545], [430, 620]] as const) {
    const v = opening(w, h, p, wide);
    const a = at(v, CITY[0], CITY[3]), b = at(v, CITY[2], CITY[1]);
    const gaps = [a.x - p.left, a.y - p.top, w - p.right - b.x, h - p.bottom - b.y];
    for (const g of gaps) expect(g).toBeGreaterThan(-0.01);
    expect(Math.min(...gaps)).toBeLessThan(0.01);
  }
});
test("a computer's never shows past the tiles", () => {
  for (const [w, h] of [[840, 800], [1480, 700], [2100, 900]] as const) {
    const v = opening(w, h, { top: 88, right: 32, bottom: 40, left: 32 }, BOX);
    const a = at(v, BOX[0], BOX[3]), b = at(v, BOX[2], BOX[1]);
    expect([a.x < 0.01, a.y < 0.01, b.x > w - 0.01, b.y > h - 0.01]).toEqual([true, true, true, true]);
  }
});

const pin = (lng: number, lat: number) => ({ place: { point: { lng, lat } } }) as Pin;
const PHONE = { top: 72, right: 16, bottom: 48, left: 16 };

test("the box around the pins, and none with no pins", () => {
  expect(boxOf([pin(12.55, 55.7), pin(12.6, 55.66), pin(12.57, 55.68)])).toEqual([12.55, 55.66, 12.6, 55.7]);
  expect(boxOf([])).toBeNull();
});
test("framed on pins, they are all inside the padding, closer than the whole city", () => {
  const box = boxOf([pin(12.55, 55.67), pin(12.59, 55.69)])!;
  const v = opening(412, 545, PHONE, wide, box);
  for (const [lng, lat] of [[12.55, 55.67], [12.59, 55.69]] as const) {
    const { x, y } = at(v, lng, lat);
    expect([x > PHONE.left - 0.01, x < 412 - PHONE.right + 0.01, y > PHONE.top - 0.01, y < 545 - PHONE.bottom + 0.01]).toEqual([true, true, true, true]);
  }
  expect(v.size).toBeGreaterThan(opening(412, 545, PHONE, wide).size);
});
test("one pin alone is in the middle, no closer than zoom 14", () => {
  const v = opening(412, 545, PHONE, wide, boxOf([pin(12.57, 55.68)])!);
  expect(v.size).toBe(512 * 2 ** NEAREST);
  const { x, y } = at(v, 12.57, 55.68);
  expect(x).toBeCloseTo(412 / 2, 3);
  expect(y).toBeCloseTo((PHONE.top + 545 - PHONE.bottom) / 2, 3);
});
