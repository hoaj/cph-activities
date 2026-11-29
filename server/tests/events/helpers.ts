import type { Row } from "../../src/events";

export const DAY = "2026-12-05";
let n = 0;

/** A bare row; override what a test cares about. Values are planted. */
export function row(over: Partial<Row> = {}): Row {
  n++;
  return {
    id: `t:${String(n).padStart(4, "0")}`, source: "kultunaut", kind: "event", title: `Planted title ${n}`, date: DAY, time: "19:00", endTime: null, venue: `Planted venue ${n}`,
    address: null, area: "cph", priceText: null, priceMin: null, priceMax: null, free: null, ageFrom: null, audience: [], categories: [],
    indoor: null, url: `https://example.test/${n}`, extra: {}, ...over,
  };
}
