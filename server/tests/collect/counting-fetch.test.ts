import { expect, test } from "bun:test";
import { CapExceeded, createSourceCounter } from "../../src/collect/counting-fetch";

const H = 3600_000;

test("caps are per source and can be overridden per source", async () => {
  const counter = createSourceCounter({ defaultCap: 1, caps: { billetto: 5 } });
  expect(counter.cap("kultunaut")).toBe(1);
  expect(counter.cap("billetto")).toBe(5);
  const f = counter.fetchFor("kultunaut", (async () => new Response("{}")) as any);
  await f("https://x.test");
  await expect(f("https://x.test")).rejects.toThrow(CapExceeded);
  expect(counter.trips("kultunaut")).toBe(1);
  expect(counter.used("billetto")).toBe(0);
});

test("a refused request makes no call, and a counted one leaves after an hour", async () => {
  let now = 1_800_000_000_000;
  const upstream: string[] = [];
  const counter = createSourceCounter({ defaultCap: 2, now: () => now });
  const f = counter.fetchFor("absalon", (async (u: any) => (upstream.push(String(u)), new Response("{}"))) as any);
  expect(counter.resetsAt("absalon")).toBeNull();
  await f("https://x.test/1");
  now += 60_000;
  counter.record("absalon");
  await expect(f("https://x.test/2")).rejects.toThrow("cap");
  expect(counter.resetsAt("absalon")).toBe(1_800_000_000_000 + H);
  now = 1_800_000_000_000 + H;
  await f("https://x.test/3");
  expect(upstream).toEqual(["https://x.test/1", "https://x.test/3"]);
});
