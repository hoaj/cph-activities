import { expect, test } from "bun:test";
import "./page";
import { opening } from "../../web/picture";
import { BOX, frameOf, mercator, type Box } from "../../web/view";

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
