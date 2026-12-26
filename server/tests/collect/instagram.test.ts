/** Events read from Instagram posts by the instagram skill. Values are planted. */
import { describe, expect, test } from "bun:test";
import { itemsOf } from "../../src/collect/sources";
import KBH from "../../cities/kbh";
import SVENDBORG from "../../cities/svendborg";
import { sourcesOf } from "../../src/collect/types";

const DATE = "2030-12-20";
const row = (over: Record<string, unknown> = {}) => ({
  id: `p1-0-${DATE}`, title: "Planted Quiz", date: DATE, time: "19:00", endTime: null, venue: "Planted Bar", address: "Plantevej 1, 2400 København NV", area: "kbh", priceDKK: 0, priceText: null, free: true,
  soldOut: null, cancelled: false, url: "https://www.instagram.com/p/PlAnTeD123/", account: "plantedbar", ticketUrl: null, description: "A planted quiz.", ...over,
});

describe("instagram", () => {
  test("is a source, the last to lead an event", () => expect([KBH, SVENDBORG].map((c) => sourcesOf(c).at(-1))).toEqual(["instagram", "instagram"]));

  test("a quiz at its bar, linking to the post; only the asked day", () => {
    expect(itemsOf("instagram", { events: [row(), row({ date: "2030-12-21" })] }, DATE)).toEqual([
      expect.objectContaining({ id: `instagram:p1-0-${DATE}`, title: "Planted Quiz", time: "19:00", venue: "Planted Bar", address: "Plantevej 1, 2400 København NV", free: true, indoor: null, url: "https://www.instagram.com/p/PlAnTeD123/", extra: { description: "A planted quiz.", onSale: null } }),
    ]);
  });

  test("leaves out places whose own programme is a source", () => expect(itemsOf("instagram", { events: [row({ account: "kayakbar" })] }, DATE)).toEqual([]));
});
